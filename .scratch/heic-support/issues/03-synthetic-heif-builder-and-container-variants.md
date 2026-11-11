# 03: Synthetic HEIF builder and container layout variants

**What to build:** HEIC files from other devices and encoders use
different box versions and field widths than the one iPhone fixture.
`load()` and `stripExif()` handle all the container layout variants the
spec lists. Each is proven with a small HEIF buffer built in memory by a
test-only builder.

Spec: `specs/heic-support.md` (sections "New internal HEIF container
reader" and "Synthetic HEIF buffers").

**Blocked by:** 02

**Touches:** `src/heif.ts`, new test-only builder (for example
`test/heif-builder.ts`), new or existing node test file for HEIF cases.
Prior art for hand-built buffers: `test/remove.ts`.

**Status:** ready-for-agent

Notes:

- The builder assembles `ftyp`, then `meta` (`hdlr`, `pitm`, `iinf`,
  `iloc`, and optionally `idat` and `iref`), then `mdat`, with options
  for box versions, field widths, box order and size encoding. Ticket 04
  through 06 reuse it, so make `ftyp` brands, construction method,
  extents, extra items and deliberate corruption easy to set.
- Tests go through the public `load()` and `stripExif()` only. Do not
  test the reader module directly or assert on box offsets.

- [ ] `iloc` versions 0, 1 and 2, each with several offset, length,
      base-offset and index field widths: `load()` returns the expected
      tags and `stripExif()` neutralizes them
- [ ] `iinf` versions 0 and 1, and `infe` versions 2 and 3: the Exif
      item is found, loaded and neutralized
- [ ] A top-level box using 64-bit `largesize` (size 1) and a final box
      with size 0 are parsed correctly
- [ ] A file with `meta` placed after `mdat` loads and strips correctly
- [ ] Payloads with `exif_tiff_header_offset` 6 (`Exif\0\0` prefix) and
      0 both load the expected tags
- [ ] A payload whose bytes after the offset do not start with a TIFF
      byte-order mark loads as the empty dictionary
- [ ] A buffer that starts with an `ftyp` box listing no HEIF brand
      (for example only `isom` and `mp41`) is not treated as HEIF:
      `stripExif()` returns the input unchanged and `load()` throws the
      existing invalid-data error
- [ ] A HEIF with no Exif item: `load()` returns the empty dictionary
      and `stripExif()` returns a byte-identical copy that is a
      different reference
