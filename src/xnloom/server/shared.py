"""A desktop can use another host's profile with the same revocable pairing as a phone.

Only the local owner reaches this bridge. A device credential is bound to its original
HTTPS address. Neither the local owner's token nor cookies are used for outbound calls.
"""
import asyncio
import json
import re
import time
from functools import wraps
from urllib.parse import quote, urlsplit

import httpx
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse, StreamingResponse

from xnloom import config
from xnloom.server.devices import CODE_LENGTH, CODE_LETTERS, FORWARDED, SECRET_PREFIX, _loopback, normal_code
from xnloom.server.runtime import Refused

BASE = "/harness/v1"
PRIVATE = {"cache-control": "private, no-store"}
EMPTY = {"url": None, "device": None}
PUBLIC_FIELDS = ("id", "name", "created_at", "last_used_at", "last_address")


def _address(value):
    if isinstance(value, str) and re.fullmatch(r"https://[A-Za-z0-9.\[\]:-]+(?:/[A-Za-z0-9._~-]+)*/?", value):
        try:
            parsed = urlsplit(value)
            if parsed.hostname and parsed.port != 0 and all(part not in (".", "..") for part in parsed.path.split("/")):
                return str(httpx.URL(value)).rstrip("/")
        except (ValueError, httpx.InvalidURL):
            pass
    raise Refused("bad_field", "Enter the HTTPS address of the shared profile without a code or password.")


def _file():
    # The device file policy also covers this exact name in portable profiles.
    return config.data_dir() / "shared" / "credentials.json"


def _load(device_id=None):
    path = _file()
    row = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    if device_id is not None and (not row or row["device"]["id"] != device_id):
        raise Refused("profile_changed", "This pairing has changed. Open the shared profile again.", 409)
    return row


def _public(row):
    if not row:
        return EMPTY
    return {"url": row["url"], "device": {k: row["device"].get(k) for k in PUBLIC_FIELDS},
            **({"revoked": True} if row.get("revoked") else {})}


def _key(row):
    return "shared-desktop:" + row["device"]["id"]


def _save(row, secret):
    value = json.dumps({"url": row["url"], "secret": secret})
    ring = config._keyring()
    if ring:
        try:
            ring.set_password("goolux", _key(row), value)
            if ring.get_password("goolux", _key(row)) != value:
                ring = None
        except Exception:  # use the private profile if the keyring is unavailable
            ring = None
    if not ring:
        row["credential"] = value
    config.write_private(_file(), json.dumps(row))


def _secret(row):
    try:
        saved = json.loads(row.get("credential") or config._keyring().get_password("goolux", _key(row)))
        if saved["url"] == _address(row["url"]) == row["url"]:
            return saved["secret"]
    except Exception:
        pass
    raise Refused("locked", "Unlock the desktop keyring or pair this desktop again.", 409)


def _forget(row, *, revoked=False):
    if not row.get("credential") and not row.get("revoked"):
        try:
            config._keyring().delete_password("goolux", _key(row))
        except Exception:
            pass  # only the profile reference can be removed while a keyring is locked
    if revoked:
        config.write_private(_file(), json.dumps({**_public(row), "revoked": True}))
    else:
        _file().unlink()


def _owner(handler):
    """The harness guard has already authenticated the bearer and classified its connection."""
    @wraps(handler)
    async def guarded(self, request):
        try:
            scope = request.scope
            if (scope.get("goolux.device") or scope.get("goolux.restricted") or not request.client
                    or not _loopback(request.client.host) or not _loopback(scope.get("goolux.address"))
                    or any(k in FORWARDED for k, _ in scope["headers"])):
                raise Refused("not_allowed", "Manage this pairing on the desktop.", 403)
            return await handler(self, request)
        except Refused as exc:
            return JSONResponse({"error": {"code": exc.code, "message": str(exc)}}, exc.status, headers=PRIVATE)
        except (OSError, ValueError, KeyError, TypeError):
            return JSONResponse({"error": {"code": "profile_error", "message": "Check the desktop pairing."}}, 500, headers=PRIVATE)
    return guarded


class Shared:
    def __init__(self, device_may, *, transport=None):
        self.device_may = device_may
        self.lock = asyncio.Lock()
        self.client = httpx.AsyncClient(transport=transport, follow_redirects=False, trust_env=False, timeout=httpx.Timeout(60, connect=8))
        self.access = None   # (address, device ID, short-lived token, deadline) in this process only

    async def aclose(self):
        await self.client.aclose()

    async def _send(self, method, url, **kwargs):
        # Construct a new request, without httpx's cookie jar or any incoming proxy headers.
        try:
            answer = await self.client.send(httpx.Request(method, url, **kwargs), stream=True)
            if not 300 <= answer.status_code < 400:
                return answer
            await answer.aclose()
        except (httpx.HTTPError, httpx.InvalidURL):
            pass
        raise Refused("unreachable", "The shared profile did not answer at its HTTPS address.", 502)

    async def _json(self, method, url, **kwargs):
        answer = await self._send(method, url, **kwargs)
        try:
            if answer.status_code == 401:
                raise Refused("signed_out", "This pairing is no longer active. Pair the desktop again.", 403)
            if answer.status_code == 429:
                raise Refused("too_many", "Wait before trying to pair again.", 429)
            if answer.is_success:
                data = bytearray()
                async for chunk in answer.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > 256_000:
                        break
                else:
                    result = json.loads(data)
                    if isinstance(result, dict):
                        return result
        except (httpx.HTTPError, json.JSONDecodeError, UnicodeError):
            pass
        finally:
            await answer.aclose()
        raise Refused("unreachable", "Check the address of the shared profile.", 502)

    async def _exchange(self, row, secret):
        result = await self._json("POST", row["url"] + BASE + "/devices/token", json={"secret": secret})
        token, expires = result.get("token"), result.get("expires_in")
        if (not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", token) or type(expires) is not int
                or not isinstance(result.get("device"), dict) or result["device"].get("id") != row["device"]["id"]):
            raise Refused("profile_changed", "The shared server returned a different device.", 409)
        self.access = row["url"], row["device"]["id"], token, time.monotonic() + min(expires, 900) - 10
        return token

    async def _register(self, url, code, name):
        if _load():
            raise Refused("already_paired", "Disconnect the existing shared profile before pairing another one.", 409)
        url = _address(url)
        if (not isinstance(name, str) or not name.strip() or not isinstance(code, str)
                or not re.fullmatch(f"[{CODE_LETTERS}]{{{CODE_LENGTH}}}", normal_code(code))):
            raise Refused("bad_field", "Enter a device name and the eight-character pairing code.")
        try:
            data = await self._json("POST", url + BASE + "/devices/pair", json={"code": normal_code(code), "name": name.strip()[:60]})
        except Refused as exc:
            if exc.code == "signed_out":
                raise Refused("bad_code", "Make a new pairing code on the shared server.", 400) from None
            raise
        device, secret = data.get("device"), data.get("secret")
        if (not isinstance(device, dict) or not isinstance(device.get("id"), str) or not re.fullmatch(r"[\w-]{1,128}", device["id"])
                or not isinstance(device.get("name"), str) or not isinstance(secret, str) or not secret.startswith(SECRET_PREFIX)):
            raise Refused("bad_device", "The server did not return a device pairing.", 502)
        row = _public({"url": url, "device": device})
        token = await self._exchange(row, secret)
        headers = {"authorization": f"Bearer {token}"}
        try:
            info = await self._json("GET", url + BASE + "/info", headers=headers)
            if not isinstance(info.get("device"), dict) or info["device"].get("id") != device["id"]:
                raise Refused("profile_changed", "The shared server did not confirm this device.", 409)
            await run_in_threadpool(_save, row, secret)
        except Exception:
            self.access = None
            try:
                await self._sign_out(url, token)
            except Refused:
                pass
            raise
        return _public(row)

    @_owner
    async def status(self, request):
        return JSONResponse(_public(_load()), headers=PRIVATE)

    @_owner
    async def join(self, request):
        try:
            data = await request.json()
        except ValueError:
            data = None
        if not isinstance(data, dict) or set(data) != {"url", "code", "name"}:
            raise Refused("bad_field", "Enter the server address, pairing code and device name.")
        async with self.lock:
            return JSONResponse(await self._register(**data), 201, headers=PRIVATE)

    async def _token(self, row, failed=None):
        if row.get("revoked"):
            raise Refused("signed_out", "This pairing was removed. Pair the desktop again.", 403)
        if self.access:
            url, key, token, expiry = self.access
            if url == row["url"] and key == row["device"]["id"] and failed != token and time.monotonic() < expiry:
                return token
        try:
            return await self._exchange(row, await run_in_threadpool(_secret, row))
        except Refused as exc:
            if exc.code == "signed_out":
                self.access = None
                await run_in_threadpool(_forget, row, revoked=True)
            raise

    async def _sign_out(self, url, token):
        answer = await self._send("POST", url + BASE + "/devices/sign-out", headers={"authorization": f"Bearer {token}"}, json={})
        await answer.aclose()
        return answer.status_code

    @_owner
    async def leave(self, request):
        async with self.lock:
            row = _load(request.query_params.get("device_id", ""))
            confirmed = bool(row.get("revoked"))
            if not confirmed:
                try:
                    token = await self._token(row)
                    status = await self._sign_out(row["url"], token)
                    if status == 401:   # the server can restart between its last request and sign-out
                        status = await self._sign_out(row["url"], await self._token(row, failed=token))
                    confirmed = 200 <= status < 300
                except Refused as exc:
                    confirmed = exc.code == "signed_out"
            self.access = None
            await run_in_threadpool(_forget, row)
            return JSONResponse({**EMPTY, "revoked": confirmed}, headers=PRIVATE)

    @_owner
    async def forward(self, request):
        parts = request.path_params["path"].split("/")
        path = "/" + "/".join(parts)
        if (path == BASE + "/devices/sign-out" or not self.device_may(request.method, path)
                or any(p in ("", ".", "..") or re.search(r"[%\\\x00-\x1f]", p) for p in parts)):
            raise Refused("not_allowed", "This action is unavailable on a paired device.", 403)
        path = "/" + "/".join(quote(part, safe="") for part in parts)
        headers = {k: v for k, v in request.headers.items() if k in ("content-type", "accept", "last-event-id", "idempotency-key")}
        body = await request.body()
        token = None
        for retry in (False, True):
            async with self.lock:
                row = _load(request.path_params["device_id"])
                token = await self._token(row, failed=token)
            headers["authorization"] = f"Bearer {token}"
            answer = await self._send(request.method, row["url"] + path, headers=headers, params=request.query_params.multi_items(), content=body)
            if answer.status_code != 401 or retry:
                break
            await answer.aclose()   # a restarted server forgets short-lived tokens

        async def stream():
            try:
                async for chunk in answer.aiter_bytes():
                    yield chunk
            except httpx.HTTPError:
                pass  # a broken event stream can resume from the last event
            finally:
                await answer.aclose()

        kept = {**PRIVATE, "x-content-type-options": "nosniff"}
        if content_type := answer.headers.get("content-type"):
            kept["content-type"] = content_type
        return StreamingResponse(stream(), answer.status_code, headers=kept)


async def pair_desktop(url: str, code: str, name: str):
    """Pair the desktop before first startup. Return only the public profile reference."""
    bridge = Shared(lambda *_: False)
    try:
        return await bridge._register(url, code, name)
    finally:
        await bridge.aclose()
