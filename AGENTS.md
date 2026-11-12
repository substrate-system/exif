<!-- redeye:start -->
## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout. See `docs/agents/domain.md`.
<!-- redeye:end -->

## Testing

- `npm test` runs Node tests (`test/index.ts`, which imports the other
  node test files such as `test/remove.ts` and `test/heic.ts`) and then
  browser tests (`test/browser.ts`, run through tapout).
- Fixtures live in `test/files/`. Node tests read them with `fs`; the
  browser bundle imports them through esbuild binary loaders. A new
  fixture extension needs both a `--loader:.<ext>=binary` flag in the
  `test:browser` script and a `declare module '*.<ext>'` in
  `test/types.d.ts`.
- The node roundtrip/remove tests pick up every `*.jpg` in
  `test/files/`, so only add JPEGs there that carry valid EXIF (or are
  `noexif.jpg`).

## HEIF (HEIC/AVIF)

- `src/heif.ts` is internal (not re-exported from `src/index.ts`). All
  reads go through its bounds-checked `Cursor`; malformed input must
  throw, never read past the buffer or loop on an unchecked count.
- `load()` is split into `findTiff()` (locate TIFF bytes per format) and
  `exifFromTiff()`; a new container format only needs a `findTiff`
  branch.
- Real iPhone HEICs use a 64-bit `largesize` for `mdat`, so the
  top-level box walker must handle size 1.
- `stripExif()` neutralizes HEIF EXIF in place on a copy (same length,
  no box or `iloc` changes); it relies on `findExifItems()` from
  `src/heif.ts`, so reader errors surface as throws from `stripExif()`.
- Node tests share fixture buffers at module scope; a test that checks
  the input is not mutated must read its own fresh copy from disk, or
  an earlier test's mutation (and idempotent stripping) can mask it.
- Synthetic HEIF buffers come from `test/heif-builder.ts`
  (`buildHeif()`, `exifPayload()`, `simpleItems()`); its options cover
  box versions, `iloc` field widths, box order, `largesize`/size 0,
  `idat` items, extents and count/omit corruption. HEIF variant tests
  live in `test/heif-variants.ts` and use only `load()`/`stripExif()`.
- `iloc` v0 has no construction-method field and no index nibble; v2
  has 32-bit item IDs and item count. `iinf` v1 has a 32-bit entry
  count; `infe` v3 a 32-bit item ID. Any test of 32-bit IDs should use
  IDs above 0xFFFF, or a 16-bit read still passes.
- Fail-closed tests in `test/heif-variants.ts` use `failsClosed()`: both
  functions must throw a non-`RangeError` (a `RangeError` hints at an
  allocation sized by an unchecked count) and leave the input intact.
  `withBoxSize()` patches a box size in a built buffer.
- `simpleItems()` puts the Exif payload last in `mdat`, so a truncated
  file trips the extent check before the box-size check. To test box
  bounds on their own, put the image item after the Exif item.
- `stripExif()` must copy with `new Uint8Array(buffer)`, never
  `buffer.slice()`: on a Node `Buffer` input, `slice()` returns a view
  and the strip would mutate the caller's bytes. Tests of non-mutation
  should also pass a real `Buffer` from `fs.readFileSync`.
- Exif extents with length 0 (or `iloc` length_size 0, which ISO BMFF
  reads as "to the end of the source") and Exif items with a nonzero
  `data_reference_index` (data in another file) both throw. The builder
  covers these with the `writtenLengths` and `dataReferenceIndex` item
  options.
- `iloc` extents are bounded per construction method: method 0 by the
  file, method 1 by the `idat` payload (offsets relative to it, then
  made absolute). Method 2 throws.
- `findExifItems()` returns absolute file ranges for every extent, so
  `idat` (construction method 1) offsets are resolved against the `idat`
  payload in the reader; callers never see construction methods.
- To check which bytes `stripExif()` changed without knowing offsets,
  locate a distinctive payload in the input by byte search (e.g.
  `Buffer.from(heif).indexOf(payload)`) or assert a known tag string is
  gone from the output.
- HEIF detection is brand-only (`HEIF_BRANDS` in `src/util.ts`); AVIF
  uses the same path as HEIC with no branching after detection. A real
  AVIF usually also lists `mif1`, so a test that `avif` alone is
  detected must use a synthetic `ftyp` without `mif1`.
- `test/files/r_canon.avif` was made with macOS
  `sips -s format avif test/files/r_canon.jpg`. Chromium decodes AVIF
  (not HEIC), so browser tests can use `createImageBitmap` on it as a
  "still displays" check.

## Format support (keep docs in sync)

- Read (`load`) handles JPEG, raw `Exif\0\0` blocks, HEIC and AVIF;
  PNG and WebP throw. Strip (`stripExif`) handles JPEG, PNG, WebP, HEIC
  and AVIF. Write (`insert`, `dump`) is JPEG only. Do not describe read
  and strip as having the same format list.
- The format list appears in the README "Supported formats" table, the
  doc comments on `load`/`stripExif` and their node/browser helpers, the
  CLI command descriptions in `src/cli.ts`, and `package.json` keywords.
  Update all of them together when a format is added.
