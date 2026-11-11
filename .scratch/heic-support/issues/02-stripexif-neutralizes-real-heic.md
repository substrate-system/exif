# 02: `stripExif()` neutralizes EXIF in a real iPhone HEIC

**What to build:** A developer passes iPhone HEIC bytes to `stripExif()`
and gets back a file of the same size that displays the same and has no
readable EXIF. Today it silently returns the input unchanged, which is
the leak that made rmexif save an untouched HEIC as "clean". This ticket
closes that leak for the real fixture.

Spec: `specs/heic-support.md` (sections "Strip strategy", "What the
neutralized payload contains", "Orientation is safe to drop").

**Blocked by:** 01

**Touches:** `src/remove.ts` (`stripExif`, plus a HEIF branch beside the
JPEG, PNG and WebP checks), `src/heif.ts`, node test file that holds the
HEIC fixture tests

**Status:** ready-for-agent

Notes:

- Copy the input, then overwrite the payload of every Exif item in
  place. Do not remove the item or change any box size or `iloc` entry.
- Neutralized payload: `exif_tiff_header_offset` = 0, big-endian TIFF
  header (`MM`, 42, IFD0 at offset 8), IFD0 with zero entries and a
  next-IFD pointer of 0 (18 bytes total), then zeros to the original
  length. The under-18-byte case is ticket 04.
- For a HEIF file, never return the input reference and never mutate
  the input.
- Unrecognized non-HEIF formats keep returning the input unchanged.

- [ ] `stripExif()` on the HEIC fixture returns a buffer with the same
      length as the input and a different reference
- [ ] The input buffer is byte-for-byte unchanged after the call
- [ ] `load()` on the stripped buffer returns empty IFDs and a null
      thumbnail
- [ ] Every byte that differs between input and output falls within one
      contiguous span no longer than the original Exif payload (88
      bytes for the fixture)
- [ ] Stripping the stripped buffer again yields identical bytes
- [ ] `removeFromBlob()` on an `image/heic` Blob of the fixture returns
      a Blob with type `image/heic` whose EXIF loads as empty
