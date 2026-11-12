<!-- redeye:review from=2c5404bfcaa00d256bba0e432b85a60e9e5f9d81 to=e15635abeea88bba58f061231fd5dca1dfbce2b0 status=fixed -->
## 2026-11-11 15:54 -- review 2c5404b..e15635a -- 1 of 3 fixed
- [ ] stripExif() mutates the caller's input when given a Node Buffer, because `buffer.slice()` on a Buffer returns a view, not a copy
    src/remove.ts:92 -- `stripExif(fs.readFileSync('test/files/sample.heic'))` overwrites the Exif payload in the caller's Buffer and returns the same memory (`out.buffer === buf.buffer`, input bytes changed). That breaks the spec's "the input buffer is never mutated" and the doc comment's "always a new copy". Buffer is a Uint8Array, so the public signature accepts it. The tests only pass plain Uint8Arrays, and removeFromBuffer wraps its input in a Uint8Array view, so nothing catches this. Fix with `new Uint8Array(buffer)` or `Uint8Array.prototype.slice.call(buffer)`, and add a test that passes a Buffer.
- [ ] Fails open when an Exif extent has `extent_length` 0, or when the iloc `length_size` is 0. ISO BMFF reads that as "the rest of the file or idat". stripExif() overwrites nothing and returns the EXIF intact
    src/heif.ts:263 / src/remove.ts:96 -- if the Exif item's iloc extent length is 0 (verified by patching a buildHeif() file holding Make='SecretCam'), stripExif() returns a copy that still contains 'SecretCam' and does not throw, while load() on the same file throws 'truncated box'. Per the spec's fail-closed rule, the reader should throw on a zero-length extent (or one with length_size 0) for an Exif item, or resolve it to the end of the source.
- [x] The iloc `data_reference_index` is read and then ignored. An Exif item stored in an external data reference (index != 0) gets its offsets applied to this file
    src/heif.ts:252 -- for an Exif item with data_reference_index 1 whose extent fits inside the file, stripExif() overwrites unrelated bytes in this file (corrupting image data) and reports success. Throw when the index is nonzero for an Exif item.

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

# Review-fix notes

## Finding 1: stripExif() mutates a Node Buffer input -- done
- src/remove.ts stripHeifExif: `buffer.slice()` -> `new Uint8Array(buffer)`
  (copies for both Uint8Array and Buffer).
- Test: test/heic.ts "stripExif() does not modify an input Node Buffer"
  (reads a fresh Buffer via fs, checks input unchanged and no shared memory).

## Finding 2: zero-length Exif extent fails open -- done
- Chose "throw" over "resolve to end of source": resolving to the end of
  the file would make stripExif() blank image data in method 0.
- src/heif.ts toAbsolute(): throws when an Exif extent length is 0 (covers
  both extent_length 0 and length_size 0). Only Exif items are checked.
- test/heif-builder.ts: new HeifItem.writtenLengths (lengths written to
  iloc in place of real ones).
- Test: test/heif-variants.ts "an Exif extent of length 0 (to the end)
  makes both throw" (method 0, method 1, length_size 0).

## Finding 3: data_reference_index ignored -- done
- src/heif.ts readLocations(): keeps the data ref index and throws for a
  wanted (Exif) item when it is nonzero. Non-Exif items are not checked.
- test/heif-builder.ts: new HeifItem.dataReferenceIndex.
- Test: test/heif-variants.ts "an Exif item in an external data reference
  makes both throw".

Full `npm test` passes (node 2558, browser 56); lint is clean. AGENTS.md
updated with Buffer-copy and fail-closed extent rules.
---
