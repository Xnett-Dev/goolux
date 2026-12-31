# Installation

## What is built

| System | Packages | Parts |
|---|---|---|
| Fedora 45, x86-64 | `goolux`, `goolux-desktop` (RPM) | command line, terminal interface, local server, desktop app |
| AlmaLinux / RHEL 10, x86-64 | `goolux` (RPM) | command line, terminal interface, local server |
| Debian 13, Ubuntu 24.04 and 26.04, amd64 | `goolux`, `goolux-desktop` (.deb, one pair for each release) | command line, terminal interface, local server, desktop app |
| [Apple Silicon Mac](macos.md) | arm64 DMG | desktop app with bundled Core |
| [Windows x64](windows.md) | x64 EXE | desktop app with bundled Core |
| anything with Python 3.12 or newer | from source | command line and server; see [Development](development.md) |

Download [0.1.0a10 and read the release notes](https://github.com/Xnett-Dev/goolux/releases/tag/v0.1.0a10). The native installer version is
`0.1.21`. These are the first public Mac and Windows previews. AppImage and Flatpak are unavailable.

**Before installing**, back up your profile and [verify your download](#verify-the-download).
The Windows installer has no Authenticode signature. Apple has not notarized the Mac app and
it lacks Developer ID signing. Keep SmartScreen and Gatekeeper enabled. If blocked, wait for a
platform-signed release.

### Linux dependencies

The Linux packages carry their own Python libraries and need no development tools. `goolux` needs `bubblewrap` for the sandbox and
recommends `ripgrep` (fast search) and `git-core` (the Git tools); `goolux-desktop` needs `webkit2gtk4.1`. The .deb packages
need the same from Debian and Ubuntu (`bubblewrap`, `libwebkit2gtk-4.1-0`; `ripgrep` and `git` recommended), and the Python of
the release they were built for: a package for Ubuntu 24.04 does not install on Debian 13, and the other way round.

## Install

Upgrading an existing installation? Follow [the migration steps](#upgrading-from-xnloom) before installing.

For [macOS](macos.md) or [Windows](windows.md), follow the platform guide for the installer and verification steps.

On Linux, use a fresh download folder. Choose the two files for your distribution from the same
release, or only the core package on EL10. For a terminal-only installation, omit the desktop package.
Check the files against SHA256SUMS before installation. The download names use dots where the package
manager displays a tilde. A historical development package may sort above an alpha. Check the proposed
transaction before continuing and back up your data. Avoid forcing a downgrade.

### Verify the download

Get `goolux-release-key.asc`, `SHA256SUMS` and `SHA256SUMS.asc` from the same release as your packages.
Use a fresh directory. Confirm the release fingerprint independently before trusting the key.
Check that the key file contains a single primary key with this fingerprint.

```text
AA97 8CE8 6CF1 B58B E83E  955C BA90 F1D4 4254 4BEC
```

```sh
gpg --show-keys --fingerprint goolux-release-key.asc
```

Stop if the fingerprint differs. The Mac and Windows guides include platform-specific commands.
On Linux, use GnuPG and the following commands to check the signed list and your downloads.

```sh
gpg --dearmor --output goolux-release.gpg goolux-release-key.asc
gpgv --keyring "$PWD/goolux-release.gpg" SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```

Require a good signature and an `OK` line for **every** package you intend to install. Missing files are skipped.
Each RPM carries an embedded signature. The DEB files have separate signatures. To check one directly,
download its matching `.asc` file. For example, verify the Debian 13 core package in a folder containing only one version.

```sh
(
  set -- ./goolux_*.debian13_amd64.deb
  test "$#" -eq 1 && gpgv --keyring "$PWD/goolux-release.gpg" "$1.asc" "$1"
)
```

### Install the packages

Run the command for your system in that folder.

| System | Command |
|---|---|
| Fedora 45 | `sudo dnf install ./goolux-*.fc45.x86_64.rpm` |
| EL10 | `sudo dnf install ./goolux-*.el10.x86_64.rpm` |
| Debian 13 | `sudo apt install ./goolux*.debian13_amd64.deb` |
| Ubuntu 24.04 | `sudo apt install ./goolux*.ubuntu24.04_amd64.deb` |
| Ubuntu 26.04 | `sudo apt install ./goolux*.ubuntu26.04_amd64.deb` |

Some minimal Ubuntu images exclude documentation during installation. The original DEB includes
`THIRD-PARTY.txt`. Use `dpkg-deb -x` with the package file and an empty destination to inspect its
`usr/share/doc` folder.

Then run these commands as your own user.

```sh
goolux setup                                            # finds model servers on this computer and adds them
goolux doctor                                           # checks the installation, each provider and the sandbox
```

On a system whose root is read-only (Silverblue, Kinoite, Bazzite) install it in a toolbox or distrobox with Fedora 45, and
export the desktop app from there (`distrobox-export --app goolux`). In such a container bubblewrap often cannot start; commands
are then asked about every time instead of running in the sandbox.

## Start

| | |
|---|---|
| `goolux` | the terminal interface, in the folder you start it in |
| `goolux chat "question"` | one answer on the command line; `--json` prints every event |
| the desktop app | from the application menu; it starts the local server when it is not running |
| `goolux serve` | the local server in the foreground, to see what it says |

The server keeps running when the window or terminal closes, so long work goes on; `goolux stop` ends it.

On a desktop with a tray (KDE, COSMIC, Xfce, or GNOME with the AppIndicator extension) the desktop app puts its icon there,
with Open goolux and Quit goolux. A desktop without a tray shows nothing, and the app works the same.

## Connect to a model or a harness

- A model server on this computer or the network: `goolux provider add <name> --kind ollama --url http://host:11434`. See the
  [guide](guide.md#providers) for every kind.
- A service: `goolux provider add anthropic` (or `openai`, `gemini`, `mistral`, `openrouter`); it asks for the key and keeps it
  in the system's keyring.
- Another harness, such as one run by your organisation: `goolux connect <name> https://harness.example.org --user you`. The
  desktop app has the same under Settings > Connections. See [Standalone and connected](guide.md#standalone-and-connected).

## Your phone and other devices

Your phone reaches goolux through Tailscale, or through a TLS proxy of your own on a private network or a VPN; the guide's
[On your phone](guide.md#on-your-phone) says how to use it. Never make it reachable from the internet.

### With Tailscale

Turn on MagicDNS and HTTPS Certificates in the [Tailscale admin console](https://login.tailscale.com/admin/dns), let your user
change what Tailscale serves (`sudo tailscale set --operator=$USER` on Linux), then `goolux device tailscale on` or Settings >
Devices > Use Tailscale. goolux checks that Tailscale is signed in and can give this computer an https name, runs

```
tailscale serve --bg --https=443 http://127.0.0.1:<port>
```

and writes to `config.yaml`:

```yaml
network:
  tailscale: true
  tailscale_url: https://build-box.tailnet-name.ts.net/   # what the phone opens
  tailscale_port: 8791                                   # goolux's listener for Tailscale, on 127.0.0.1 only
```

A running server starts that listener at once; `goolux serve` starts it with the server. Nothing is opened in the firewall:
tailscaled passes the requests on over 127.0.0.1. Every request on that listener is treated as another device's, whatever it
says, so the server's own token is never good there, and a device may only what a phone may. The headers tailscaled adds
(`X-Forwarded-For`, `Tailscale-User-Login` and the like) are only shown and used to count wrong attempts, never trusted; a
request without the two that tailscaled always sets (`X-Forwarded-Host`, `X-Forwarded-Proto: https`) is refused. goolux
opens its listener before it points Tailscale at it, and turning Tailscale off ends the requests through it that are open.

goolux never uses Funnel, which would put the address on the public internet: it refuses to set itself up or to start when
Funnel is on for its address, and refuses every request marked as one from Funnel. When port 443 of the computer serves
something else, `--https-port 8443` takes another; goolux's entry at the port it had before goes, so there is one way in.
`goolux device tailscale off` removes goolux's entries only.

Tailscale and your own proxy can be on at the same time; each keeps its own address, and a page from one cannot use the other.

### Through your own proxy

goolux needs to know three things, in `config.yaml`:

```yaml
network:
  host: 127.0.0.1                          # where goolux listens; the proxy runs on this computer
  port: 8790                               # a fixed port, for the proxy
  public_url: https://harness.example.org/goolux/   # what the phone opens; https
  trusted_proxies: ["127.0.0.1", "::1"]    # whose X-Forwarded-For is believed (the default)
```

or the same once on the command line: `goolux serve --port 8790 --public-url https://harness.example.org/goolux/`. Then
`goolux stop` and start it again. When the proxy runs on another machine, goolux listens on an address that machine reaches
(`host: 192.0.2.5`) and `trusted_proxies` names the proxy (`[192.0.2.1]`): goolux refuses requests from anywhere else, and
does not start on a network address without `public_url` and `trusted_proxies`. `X-Forwarded-For` is believed only from the
addresses in `trusted_proxies`. Let the firewall open the port to the proxy only.

It stays one server, with your sessions and project folders: this computer's own clients (the desktop app, also when it reaches
this computer through an SSH tunnel, `goolux serve --background` and the command line) keep using it on 127.0.0.1 with the
server's token, and keep their terminals. When `host` is an address of the network, goolux also listens on a port of 127.0.0.1
for them, and `server.json` in the data folder names that one. Through the proxy, only paired devices get in. With the proxy
on another machine:

```yaml
network:
  host: 192.0.2.5                          # this computer's address that the proxy reaches (not 0.0.0.0)
  port: 8790
  public_url: https://goolux.example.org/  # a host name of its own; path /
  trusted_proxies: ["192.0.2.1/32"]        # the proxy's address, and nothing else
```

and on the proxy `proxy_pass http://192.0.2.5:8790;` in `location / { ... }`, with the headers of the example below.

goolux can be served at its own host name (`https://goolux.example.org/`, the better choice) or under a path of another one
(`https://harness.example.org/goolux/`); every address in the app is relative. On a shared host name, every other page under
that name can read what the browser keeps for goolux, so use a path only when you trust the rest of that host.

An nginx example, with the proxy on the same computer:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name harness.example.org;
    ssl_certificate     /etc/ssl/harness.example.org/fullchain.pem;
    ssl_certificate_key /etc/ssl/harness.example.org/privkey.pem;

    location = /goolux { return 301 /goolux/; }
    location /goolux/ {
        proxy_pass http://127.0.0.1:8790/;            # the slash at the end takes /goolux away
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;  # needed: it tells goolux the request is from another device
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_buffering off;                          # answers stream as server-sent events
        proxy_read_timeout 1h;
        client_max_body_size 40m;                     # pictures in a message
    }
}
```

For a host name of its own, use `location / { proxy_pass http://127.0.0.1:8790; ... }` and `public_url:
https://goolux.example.org/`. The proxy must set `X-Forwarded-For` (above): goolux takes a request without it, from
127.0.0.1, for one of this computer's own clients. Check with `goolux doctor`; its `network` line says what is set.

### Nginx Proxy Manager and WireGuard, step by step

The proxy on another machine of your network (here 198.51.100.5), goolux on the computer at 192.0.2.10, and WireGuard (for
example wg-easy) to reach your network from outside.

1. **A name.** Give goolux a host name that points at the proxy, such as `goolux.home.example`: in your local DNS (Pi-hole,
   your router) or as a private record. It needs no record on the internet.
2. **goolux.** In `config.yaml`, then `goolux stop` and start it again:

   ```yaml
   network:
     host: 192.0.2.10                       # the computer's address on your network
     port: 8790
     public_url: https://goolux.home.example/
     trusted_proxies: ["198.51.100.5/32"]   # the proxy, and nothing else
   ```

3. **Firewall.** Open port 8790 on the computer for the proxy's address only.
4. **Certificate.** In Nginx Proxy Manager, a Let's Encrypt certificate for the name with a DNS challenge: it works for a
   name that is only on your network.
5. **Proxy host.** Domain `goolux.home.example`, scheme `http`, forward to `192.0.2.10` port `8790`, Websockets Support off
   (goolux uses none), the certificate above with Force SSL. Under Advanced:

   ```nginx
   location / {
       proxy_pass http://192.0.2.10:8790;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $realip_remote_addr;
       proxy_set_header X-Real-IP $realip_remote_addr;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-Host $host;
   }
   ```

   Why: Nginx Proxy Manager's own settings believe an `X-Real-IP` that a client on your network sends, so a device could
   give itself any address. `$realip_remote_addr` is the address the connection really came from. Answers stream as
   server-sent events with `X-Accel-Buffering: no` and a sign of life every 15 seconds, so the rest of Nginx Proxy Manager's
   settings do as they are.
6. **Only your own networks.** Give the proxy host an access list that allows your network and the VPN's addresses and denies
   everything else, or keep the proxy unreachable from the internet. Never forward a port of your router to it.
7. **The phone.** WireGuard on the phone, with your local DNS server as its DNS, opens `https://goolux.home.example/`. Pair it with
   Make a code (Settings > Devices on the computer).

## Upgrading from xnloom

1. Close the window and terminal clients and run `xnloom stop`. Keep the previous packages.
   Run `xnloom backup` if your version supports it.
   Save private copies of both profile folders while the server is stopped. A backup archive excludes secrets,
   installed model profiles and some local state. Protect the copies as carefully as the originals.
2. [Verify the downloads](#verify-the-download), then [install the matching goolux packages](#install-the-packages) together.
   Use a directory containing only your target builds. Omit desktop on EL10 and on systems without the window.
3. Check `goolux config path`, `goolux version`, `goolux sessions` and `goolux doctor` before resuming work.
   The old command is an alias for the same program. Existing devices keep their origin, path and browser identity.
   Do not change proxy addresses, bookmarks or pairing settings for the rename.

### Choosing a profile

`GOOLUX_HOME` takes precedence over `XNLOOM_HOME`. A portable home contains configuration and data together and
uses a private secrets file. Other variables also prefer the new prefix, including `GOOLUX_<NAME>_KEY`,
`GOOLUX_LOOMI`, `GOOLUX_TUI_PREFIX`, `GOOLUX_REDUCE_MOTION` and `GOOLUX_SSH`. Unset the new variable to use its old value.

Without a portable home the program checks both XDG roots as a pair. If either contains an `xnloom` directory,
both original paths are used, including `~/.config/xnloom` and `~/.local/share/xnloom` with default XDG settings.
This also applies when both generations exist. Nothing is moved, imported or merged. A fresh installation
uses `goolux/xnett` under each root, leaving unrelated files directly under `goolux` alone.
The database file `xnloom.db`, backup manifest, keyring service `xnloom`, app ID `org.xnett.xnloom` and browser
storage keys remain stable. Python applications continue to import `xnloom`. Install the new distribution in
a clean environment to avoid overlapping package files.

### Returning to the previous product packages

Stop goolux and keep a separate copy of the current profile. Remove the new packages, reinstall the saved
matching pair of previous packages and use the pre-upgrade profile copies if the database schema advanced.
Do this with all clients stopped. Never open a newer schema with an older server. For data written after the
upgrade, retain the newer copy until you can reopen it with the newer version.

## Version, upgrade and rollback

`goolux version` shows the version; the desktop app shows it in the Context panel, and also that of a remote harness.

Upgrade with `sudo dnf upgrade ./goolux-<new>.rpm` (Debian and Ubuntu: `sudo apt install ./goolux_<new>.deb`). The database is migrated when the server starts: first it is copied next to
itself (`xnloom.v<old>.backup.db`), then each step runs once, in one transaction. A program refuses a database written by a
newer version, so it never damages one it does not understand.

Before an upgrade:

```
goolux stop
goolux backup                       # sessions, memory, settings and skills in one file; never keys
```

After it the next command starts the new server. A desktop window that was open finds it by itself, with a new address and key.

To go back, install the older package (`sudo dnf downgrade ./goolux-<old>.rpm`, or `sudo apt install --allow-downgrades
./goolux_<old>.deb`) and put the backup back with
`goolux restore <file>`, which saves what is there first.

## Update channels

A harness can offer more than one version of itself, such as `stable` and `development`. A connection chooses one
(`goolux connect <name> --channel development`, or Settings > Connections), and the app shows the channel in use. A
standalone installation has the one version that is installed.

## Remove

`sudo dnf remove goolux goolux-desktop` or `sudo apt purge goolux goolux-desktop` removes the installed
programs and compatibility commands. Omit the desktop package if absent. Your profiles and keyring entries remain.
