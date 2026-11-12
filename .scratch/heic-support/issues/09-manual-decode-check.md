# 09: Manual decode check

**What to build:** Confirm a stripped HEIC still decodes and looks the
same as the original. Chrome and Firefox cannot decode HEIC, so this
check cannot run in the automated browser tests. The AVIF fixture
already has an automated decode check (ticket 04).

Spec: `.scratch/heic-support/spec.md` (section "Manual check").

**Blocked by:** 07, 08

**Touches:** `test/files/sample.heic` and the AVIF fixture (input
only)

**Status:** done

- [x] The fixture, stripped with `stripExif()`, opens in macOS Preview
      (or `sips -g all` succeeds on it) and looks identical to the
      original, including rotation
- [x] `exif strip` from the built CLI, run on the HEIC fixture and on
      the AVIF fixture, produces files that `load()` reports as having
      no EXIF

Results (2026-11-12):

- `sips -g all` on the stripped HEIC succeeds and reports the same
  size (3992x2992), format and color profile as the original.
- Decoded to BMP with `sips`, the original and stripped HEIC have
  identical pixel data. The only difference is the BMP header's
  pixels-per-meter (2835 vs 0), which ImageIO takes from the stripped
  EXIF resolution tags.
- Rotation: `sample.heic` has no `irot`/`imir` box and no EXIF
  Orientation tag, so this fixture does not exercise rotation. The
  strip never touches boxes, so an `irot` would survive unchanged.
- `load()` tag counts before -> after CLI strip: HEIC 4 -> 0, AVIF
  40 -> 0. The stripped AVIF still decodes with `sips` (the fixture is
  1x1).
- The `load()` check ran against `src/` bundled with esbuild, because
  `dist/index.js` on this branch still has the extensionless-import bug
  (ticket 08 is done on its branch but not merged here yet).
