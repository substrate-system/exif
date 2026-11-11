# 01: `load()` reads EXIF from a real iPhone HEIC

**What to build:** A developer passes the bytes of an iPhone HEIC to
`load()` and gets back the same EXIF dictionary shape they get for a
JPEG, instead of the `'load' gots invalid file data.` error. This is the
tracer bullet: a new internal HEIF container reader that handles only
what the real fixture uses, wired into `load()` end to end.

Spec: `specs/heic-support.md` (sections "New internal HEIF container
reader", "Format detection", "EXIF payload layout", "Which item `load()`
reads").

**Blocked by:** None (can start immediately)

**Touches:** `src/index.ts` (`load`), new internal module
`src/heif.ts` (not re-exported from `src/index.ts` or added to the
named `exports` in `package.json`), `src/util.ts` (brand constants if
useful), `test/sample.heic` -> `test/files/sample.heic`,
`test/index.ts` or a new node test file imported from it,
`test/browser.ts`, `package.json` (`test:browser` script gets
`--loader:.heic=binary`), `test/types.d.ts` (module declaration for
`*.heic`)

**Status:** ready-for-agent

Notes:

- Prefactor first, with no behavior change: split `load()` into "find
  the TIFF bytes" and "TIFF bytes -> `Exif` dictionary", so the HEIF
  path can hand its TIFF bytes to the second half. Existing tests must
  stay green after the prefactor alone.
- HEIF detection: buffer starts with an `ftyp` box whose major or
  compatible brands include `mif1`, `heic`, `heix`, `heim` or `heis`.
  Sits alongside the JPEG and raw `Exif` checks. The `avif` brand is
  added in ticket 04, which has the test that proves it. Nothing after
  detection may branch on the brand: HEIC and AVIF share one path.
- Scope the reader to what the fixture needs: 32-bit top-level box
  sizes, a top-level `meta` FullBox, `iinf` + `infe` (the versions the
  fixture uses), `iloc` (the version and field widths the fixture
  declares, read from the header, not assumed), construction method 0,
  one extent, `pitm` and the `cdsc` reference in `iref`. Later tickets
  widen this.
- Even at this stage, never read past the buffer: check every size and
  offset against bounds before use. Systematic fail-closed tests come in
  ticket 05.
- The fixture's EXIF has only Orientation, XResolution, YResolution and
  ResolutionUnit, so committing it exposes no personal data.

- [ ] `load()` on the HEIC fixture returns a non-empty `0th` IFD that
      contains the Orientation tag
- [ ] `load()` on the HEIC fixture returns the same dictionary keys
      (`0th`, `Exif`, `GPS`, `Interop`, `1st`, `thumbnail`) as for a JPEG
- [ ] `loadFromBlob()` on a Blob of the HEIC fixture returns EXIF in the
      browser test run (proves the `.heic` loader is wired up)
- [ ] All existing JPEG, PNG, WebP and pass-through tests still pass in
      both the Node and browser runs
