# goolux, by Xnett

The product, command and wordmark use lower case, including **goolux desktop**, **goolux core**, **goolux CLI**
and **goolux TUI**. The [brand record](../src/xnloom/brand.json) supplies the names, publisher, existing Xnett-Dev
repository addresses, colours and artwork paths to Python, Vite and both Rust clients.

## Artwork

- [Banner](goolux-banner.svg) is the black master. Keep its six outlined letters and the chin at y=299. The g descends
  below that line. The hand-drawn wordmark has no font dependency. Interface text uses Inter and code uses JetBrains Mono.
- [Dark](goolux-logo-on-dark.svg) and [light](goolux-logo-on-light.svg) horizontal marks have transparent backgrounds.
  Use the corresponding wordmark alone when the face is already present.
- [Mascot](goolux-mascot-transparent.svg) is the application mark. Leave space around the hair, nose and chin.
  [Micro](goolux-micro.svg), the supplied small PNGs and multi-size ICO are tuned for small icons.
- [Motion](loomi/README.md) follows the current session. Only the interactive thinking and working states have a cursor.
  Use the static banner for documents and [social preview](goolux-social.png) for sharing.

Black is #000000, lettering is #F2F1EE on black or #0B0D12 on light surfaces. The blue gradient goes from #1150F0
through #19A9FF at 55% to #1CC4FF, with #0530C8 at the edge and #35B7F3 for interface accents.

## Rebuild

The approved SVG masters, ICO, micro icons and terminal JSON are source files. Keep them under version control.
Run the following at the project root. Append `--check` to each generator to compare without writing.

```sh
(cd ui && npm ci && npx playwright install chromium)
python brand/make.py
python brand/loomi/make.py
node brand/render.mjs
```

The first script extracts the wordmark paths and copies browser assets. The second checks the seven sets of drawings
and every terminal frame, then builds the CLI resource. The renderer generates desktop, web, social and still PNGs with
the project's pinned Chromium. The original preview page and video are excluded from releases.

## Review changes

Review every new or changed drawing, screenshot and set of frames before updating its SHA-256 in
`brand/artwork.json`. Check changes to previous names against `tests/brand-references.tsv`. Each row covers one
file and records its purpose and the digest of only the matching lines and path. To inspect current digests without
writing any exceptions, run `PYTHONPATH=src python tests/test_brand.py`. Remove obsolete rows and review the
remaining differences individually. Run `python -m pytest -q tests/test_brand.py tests/test_loomi.py` afterwards.
