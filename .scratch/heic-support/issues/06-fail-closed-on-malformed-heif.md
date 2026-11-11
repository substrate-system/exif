# 06: Fail closed on malformed or unsupported HEIF

**What to build:** When a file is recognized as HEIF but its EXIF cannot
be safely located or removed, `load()` and `stripExif()` throw instead
of returning bytes that only look clean. They throw promptly, without
hanging or allocating memory based on unchecked counts (upstream
piexifjs has a heap out-of-memory report on a huge declared IFD count).

Spec: `specs/heic-support.md` (section "Fail closed").

**Blocked by:** 03

**Touches:** `src/heif.ts`, `src/remove.ts`, `src/index.ts`, the
test-only HEIF builder, the node HEIF test file

**Status:** ready-for-agent

Notes:

- Can run in parallel with 04 and 05. 05 also edits `src/heif.ts`, so
  expect to rebase.
- Every size, offset, count and extent is checked against buffer bounds
  and against the bytes remaining before use. No loop or allocation is
  driven by an unchecked count.

- [ ] A HEIF buffer truncated mid-box makes both functions throw
- [ ] A box whose declared size runs past its parent or the file makes
      both functions throw
- [ ] A HEIF with no `meta` box makes both functions throw
- [ ] An `iinf` or `iloc` entry count far larger than the remaining
      bytes (for example 0xFFFFFFFF) makes both functions throw promptly,
      without hanging or allocating a large amount of memory
- [ ] An Exif extent that lies past the end of the file makes both
      functions throw
- [ ] An Exif extent in `idat` that lies outside the `idat` data makes
      both functions throw
- [ ] An Exif item using construction method 2 makes `stripExif()` throw
- [ ] In every throwing case, the input buffer is not modified
