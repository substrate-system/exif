# 04: `load()` and `stripExif()` handle a real AVIF

**What to build:** A developer passes AVIF bytes to `load()` and
`stripExif()` and gets the same behavior as for HEIC: the EXIF
dictionary from `load()`, and from `stripExif()` a same-size file that
still decodes and has no readable EXIF. AVIF is a HEIF container that
stores EXIF the same way, so this ticket adds the `avif` brand to
detection and proves the shared path with a real fixture.

Spec: `specs/heic-support.md` (sections "Format detection", "Real
fixtures", "Synthetic HEIF buffers").

**Blocked by:** 03

**Touches:** `src/heif.ts` or wherever HEIF brand detection lives, new
fixture `test/files/r_canon.avif` (generated from
`test/files/r_canon.jpg`), the node HEIF test file, the test-only HEIF
builder, `test/browser.ts`, `test/types.d.ts` (module declaration for
`*.avif`), `package.json` (`test:browser` script gets
`--loader:.avif=binary`)

**Status:** ready-for-agent

Notes:

- Generate the fixture with macOS `sips -s format avif` from the Canon
  JPEG fixture. The spec's trial run gave about 2.5 KB, major brand
  `avif` with `mif1` compatible, one `av01` image item, one 742-byte
  Exif item (construction method 0) linked by `cdsc`, and an XMP `mime`
  item. If the generated file differs in a way that matters (no Exif
  item, a different construction method), stop and record it in a
  `## Comments` section on this ticket rather than adapting the reader.
- The fixture carries only camera metadata already committed in the
  JPEG fixture, so it exposes no new data.
- Leave the XMP `mime` item alone; XMP is out of scope.
- Match `avif` explicitly in detection. Do not branch on the brand
  anywhere after detection.

- [ ] `load()` on the AVIF fixture returns a non-empty `0th` IFD
- [ ] `stripExif()` on the AVIF fixture returns a buffer of the same
      length, a different reference, and leaves the input unmodified
- [ ] `load()` on the stripped AVIF returns empty IFDs and a null
      thumbnail
- [ ] Every byte that differs between the AVIF input and output falls
      within one contiguous span no longer than the original Exif
      payload
- [ ] Stripping the stripped AVIF again yields identical bytes
- [ ] In the browser run, `createImageBitmap` decodes both the original
      and the stripped AVIF to the same width and height
- [ ] `removeFromBlob()` on an `image/avif` Blob of the fixture returns
      a Blob with type `image/avif` whose EXIF loads as empty
- [ ] A synthetic HEIF whose `ftyp` has major brand `avif` and no `mif1`
      compatible brand is recognized: `load()` returns its tags and
      `stripExif()` neutralizes them
