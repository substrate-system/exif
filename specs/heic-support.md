# HEIC and AVIF support: read and strip EXIF

Status: ready-for-agent

## Problem Statement

iPhones save photos as HEIC by default, so a large share of the images
people want to inspect or clean are HEIC files. AVIF is increasingly
common too, as an export format and on the web. Both are HEIF container
files, and this library cannot handle either. `load()` throws
`'load' gots invalid file data.` because it only recognizes a JPEG
marker or a raw `Exif` header, and `stripExif()` silently returns the
input buffer unchanged because neither format is one of the three it
detects.

The silent pass-through is the worse half. A consumer that treats "could
not parse" as "no EXIF" ends up telling its users a HEIC file is clean
and then saving or sharing the original bytes with the EXIF still in
them. That is exactly what happened in the rmexif app: dropping an
iPhone HEIC showed "No EXIF data found", enabled Save, and saved the
untouched file. An AVIF with EXIF takes the same path today.

## Solution

`load()` and `stripExif()` recognize HEIF-family image files: HEIC and
AVIF. Both formats store EXIF the same way, as an `Exif` item inside the
container, so one reader serves both. The library finds that item, reads
it, or neutralizes it in place. A developer can pass the bytes of an
iPhone photo or an AVIF to `load()` and get the same EXIF dictionary
shape they get for a JPEG. They can pass the same bytes to `stripExif()`
and get back a file that is the same size, displays the same, and has no
readable EXIF. When the library recognizes a file as HEIF but cannot
safely locate or remove its EXIF, `stripExif()` throws instead of
returning bytes that only look clean.

The Node helpers, the browser Blob helpers and the CLI all get this
support automatically, because they delegate to `load()` and
`stripExif()`.

## User Stories

1. As a developer, I want `load()` to return the EXIF dictionary for a
   HEIC file, so that I can show metadata from iPhone photos the same way
   I do for JPEGs.
2. As a developer, I want `stripExif()` to remove the EXIF from a HEIC
   file, so that I can publish iPhone photos without leaking device or
   location metadata.
3. As a developer, I want `load()` and `stripExif()` to handle AVIF files
   the same way they handle HEIC, so that I don't need a second library
   for the other HEIF-based format.
4. As a person using an app built on this library, I want the stripped
   HEIC or AVIF to open and look exactly like the original, so that
   removing metadata never costs me my photo.
5. As a developer, I want `load()` on a stripped HEIC or AVIF to report
   no EXIF data, so that my UI can confirm the strip worked.
6. As a developer, I want `stripExif()` to throw when it recognizes a
   file as HEIF but cannot safely locate or remove the EXIF, so that I
   never hand a user a file I believe is clean but is not.
7. As a developer, I want a HEIC or AVIF that has no EXIF to load as an
   empty dictionary and strip to an identical copy, so that EXIF-free
   files need no special casing.
8. As a CLI user, I want `exif strip photo.heic` and
   `exif strip photo.avif` to work, so that I can clean these files from
   the terminal.
9. As a developer using the Blob helpers, I want `removeFromBlob()` on a
   HEIC or AVIF Blob to return a Blob with the same `image/heic` or
   `image/avif` type, so that downloads and shares keep the right file
   type.

## Implementation Decisions

**New internal HEIF container reader.** A new module, not exported from
the package, walks the ISO base media file format box structure and
returns the absolute byte ranges of every `Exif` item's payload. It
handles:

- top-level boxes with 32-bit size, 64-bit `largesize` (size 1), and
  size 0 ("extends to end of file")
- a top-level `meta` box (a FullBox) wherever it appears in the file, not
  only before `mdat`
- `iinf` versions 0 and 1 (16-bit and 32-bit entry counts), and `infe`
  versions 2 and 3 (16-bit and 32-bit item IDs), to find items whose
  type is `Exif`
- `iloc` versions 0, 1 and 2, with each field width (offset, length,
  base offset, index) read from the box header rather than assumed
- construction method 0 (offsets into the file) and construction method
  1 (offsets into the `meta` box's `idat`)
- items whose payload is split across more than one extent

**Format detection.** `stripExif()` and `load()` treat a buffer as HEIF
when it begins with an `ftyp` box whose major or compatible brands
include `mif1`, `heic`, `heix`, `heim`, `heis` or `avif`. AVIF files
normally list `mif1` as a compatible brand as well, but `avif` is matched
explicitly so detection does not depend on every encoder including
`mif1`. Detection sits alongside the existing JPEG, PNG and WebP
magic-byte checks in `stripExif()`, and alongside the JPEG and raw
`Exif` checks in `load()`. HEIC and AVIF share one code path after
detection; nothing else in the reader branches on the brand.

**EXIF payload layout.** Per HEIF (ISO/IEC 23008-12, Annex A), an Exif
item's payload is a 4-byte big-endian `exif_tiff_header_offset`, then
that many bytes of prefix (Apple writes `Exif\0\0`, so the offset is 6),
then the TIFF header. `load()` concatenates the item's extents, skips
`4 + exif_tiff_header_offset` bytes, and hands the TIFF bytes to the
existing reader, which already accepts raw TIFF. The returned dictionary
has the same shape as for JPEG, including the `1st` IFD and `thumbnail`,
whose offsets are relative to the TIFF header and need no change. If the
bytes at that position do not start with a TIFF byte-order mark, `load()`
returns the empty dictionary, the same way it does for a JPEG with no
EXIF segment.

**Which item `load()` reads.** When there are several Exif items,
`load()` reads the one linked by a `cdsc` reference in `iref` to the
primary item named in `pitm`. If none is linked that way, it reads the
first Exif item. If there are no Exif items, it returns the empty
dictionary.

**Strip strategy: length-preserving, in place, on a copy.**
`stripExif()` copies the input and overwrites the payload of every Exif
item, primary or not. It does not remove the item from the container.

Rationale: in HEIC, `meta` usually comes before `mdat`, and `iloc` stores
an absolute file offset for every coded tile. The sample iPhone file has
48 `hvc1` tiles plus a `grid` item. Deleting bytes would mean rewriting
every `iloc` entry and every enclosing box size, which carries a high
risk of corrupting the image. Overwriting in place leaves every other
byte of the file identical. The item stays declared (its `infe`, `iloc`
and `iref` entries are untouched), but its payload carries no metadata.

**What the neutralized payload contains.** The payload becomes a minimal
valid empty EXIF block, then zeros to the original length:

- `exif_tiff_header_offset` set to 0
- a big-endian TIFF header (`MM`, 42, IFD0 at offset 8)
- an IFD0 with zero entries and a next-IFD pointer of 0

That is 18 bytes. If an extent set is shorter than 18 bytes, the whole
payload is zero-filled instead. A valid empty block means other readers
(exiftool, OS photo apps) see "no tags" rather than a corrupt block, and
`load()` on the result returns empty IFDs.

**Orientation is safe to drop.** In HEIF, including AVIF, display
rotation and mirroring come from the `irot` and `imir` item properties,
not from the EXIF Orientation tag. Neutralizing the EXIF does not change
how the image displays, unlike stripping Orientation from a JPEG.

**Fail closed.** Every size, offset, count and extent read from the file
is checked against the buffer bounds and against the bytes remaining
before it is used, including entry counts that would imply more data
than exists. Upstream piexifjs has an open report of a heap
out-of-memory crash on a huge declared IFD count, so the box reader must
not allocate or loop based on unchecked counts. On a HEIF file, both
functions throw when:

- the box structure is malformed or truncated
- there is no `meta` box
- an Exif extent lies outside the file or outside `idat`
- an Exif item uses construction method 2 (item offset)

`stripExif()` never returns the input reference for a HEIF file. A HEIF
file with no Exif items returns a byte-identical copy. The input buffer
is never mutated.

**Unchanged.**

- `insert()` and `dump()` stay JPEG-only, so inserting into a HEIC
  throws as it does today.
- `stripExif()` keeps returning unrecognized, non-HEIF formats unchanged
  (see Further Notes).
- The Node helpers (`loadFromBuffer`, `removeFromBuffer`), the browser
  helpers (`loadFromBlob`, `removeFromBlob`) and the CLI's `strip` and
  summary commands need no code changes. `removeFromBlob` already keeps
  the input Blob's MIME type. Doc comments that say "JPEG" on these
  helpers are updated to name the supported formats.

**Docs and versioning.** The README gains a short supported-formats
statement: read and strip support JPEG, PNG, WebP, HEIC and AVIF; write
(`insert`) supports JPEG only. Release as a minor version, since this
adds a capability and breaks nothing.

## Testing Decisions

**One seam: the public `load()` and `stripExif()`.** Tests pass bytes in
and assert on what comes back: the dictionary from `load()`, and the
bytes from `stripExif()` (checked by feeding them back through `load()`
and by comparing them with the input). The HEIF reader stays internal
and has no tests of its own. Tests never assert on box offsets or on
helper function names, so the reader can be restructured freely. The
Node, browser and CLI wrappers are not retested for HEIC, since they
only delegate.

**Real fixtures.** Two real files go into the fixtures folder next to the
JPEG fixtures. The browser test bundle needs esbuild binary loaders for
`.heic` and `.avif`, the same way `.jpg` fixtures load today.

- `test/sample.heic`, currently untracked in this repo. It is a real
  iPhone-style grid HEIC: about 2.9 MB, 48 `hvc1` tiles plus a `grid`
  item, and one 88-byte Exif item (construction method 0) with a `cdsc`
  link. Its EXIF holds only Orientation, XResolution, YResolution and
  ResolutionUnit, so committing it exposes no personal data.
- An AVIF made from the existing Canon JPEG fixture with macOS
  `sips -s format avif`. A trial conversion gave a file of about 2.5 KB
  with `avif` as the major brand and `mif1` compatible, one `av01`
  image item, a 742-byte Exif item (construction method 0) linked by
  `cdsc`, and an XMP `mime` item. Its EXIF payload uses the same layout
  as the HEIC's (offset 6, `Exif\0\0`, big-endian TIFF). It carries only
  the camera metadata already committed in the JPEG fixture.

Against each fixture:

- `load()` returns a non-empty `0th` IFD (for the HEIC, one that
  contains the Orientation tag)
- `stripExif()` returns a buffer of the same length as the input, a
  different reference, and leaves the input unmodified
- `load()` on the stripped buffer returns empty IFDs and a null
  thumbnail
- every byte that differs between the input and the output falls within
  one contiguous span no longer than the original Exif payload, which
  shows the image data is untouched without the test knowing internal
  offsets
- stripping twice gives the same bytes as stripping once

The browser run also decodes the original and stripped AVIF with
`createImageBitmap` and checks that both decode to the same width and
height. Chromium can decode AVIF but not HEIC, so this automated
"still displays" check is possible only for the AVIF.

**Synthetic HEIF buffers.** For edge cases, tests build small HEIF
buffers in memory. The prior art is the remove tests, which already
construct mock JPEG, PNG and WebP byte arrays by hand. A small test-only
builder assembles `ftyp`, then `meta` (`hdlr`, `pitm`, `iinf`, `iloc`,
and optionally `idat` and `iref`), then `mdat`. Cases:

- `iloc` versions 0, 1 and 2, with different field widths
- `infe` versions 2 and 3
- an Exif item stored in `idat` (construction method 1)
- an Exif payload split across two extents
- payloads with `exif_tiff_header_offset` 6 (`Exif\0\0` prefix) and 0
- two Exif items: both are neutralized, and `load()` reads the one
  linked to the primary item
- no Exif item: `load()` is empty, and `stripExif()` returns an
  identical copy
- a box using 64-bit `largesize`
- `meta` placed after `mdat`
- truncated buffers, a count larger than the remaining bytes, and an
  extent past the end of the file: both functions throw promptly,
  without hanging or allocating large amounts of memory
- an Exif item using construction method 2: `stripExif()` throws
- an `ftyp` with major brand `avif` and no `mif1` compatible brand: the
  file is still recognized and stripped
- an `ftyp` with no HEIF brand: the file is not treated as HEIF

**Regression.** The existing JPEG, PNG, WebP and pass-through tests keep
passing unchanged, in both the Node and browser runs.

**Manual check.** Chrome and Firefox cannot decode HEIC, so the HEIC
fixture has no automated "still displays" test. Before release, open the
stripped HEIC in macOS Preview, or run `sips` on it, to confirm it
decodes and matches the original.

## Out of Scope

- Writing or inserting EXIF into HEIC; `insert()` and `dump()` stay
  JPEG-only.
- Removing the Exif item from the container structurally, or shrinking
  the file.
- XMP stored in HEIC or AVIF as a `mime` item (`application/rdf+xml`).
  This matches the JPEG path, which also leaves XMP alone. XMP can carry
  GPS, so it is a sensible follow-up. The AVIF trial conversion showed
  that `sips` adds an XMP item next to the EXIF.
- Image sequences and files with a `moov` box: HEIF sequences (`msf1`,
  `hevs`), animated AVIF (`avis`), and Live Photo video companions.
- Changing `stripExif()` so it throws on unrecognized formats.
- Decoding, previewing, or converting HEIC or AVIF (for example to
  JPEG).
- Changes to the rmexif app itself, such as making its EXIF check fail
  closed on unparseable files. That is tracked separately in rmexif.

## Further Notes

- Origin: debugging rmexif, where loading this exact sample file showed
  "No EXIF data found" and enabled Save. The panel's check treated a
  `load()` exception as "no EXIF", and `stripExif()` returned the
  original bytes, EXIF block included.
- Returning unrecognized formats unchanged is fail-open, and it is the
  root of that leak for any format this library does not know (TIFF,
  for example). Making `stripExif()` throw on unrecognized input would
  be safer, but it is a breaking change (a current test asserts the
  pass-through), so it belongs in a future major version.
- AVIF costs little on top of HEIC: one more brand in detection, one
  small fixture, a few test cases, and a docs line. The box reader, the
  payload handling and the fail-closed rules are shared. rmexif benefits
  in the same way: AVIF passes its `image/` check and leaks EXIF today,
  and unlike HEIC it already previews in Chrome.
- A separate packaging bug: the published ESM build imports
  `./binary-utils` without a file extension, so plain Node cannot import
  the package (`ERR_MODULE_NOT_FOUND`). Bundlers and this repo's tests
  are unaffected because they bundle first. Worth fixing on its own.
- References: ISO/IEC 23008-12 (HEIF), Annex A, for the Exif item
  payload; ISO/IEC 14496-12 (ISO base media file format) for `ftyp`,
  `meta`, `iinf`/`infe`, `iloc`, `iref` and `idat`.
