# 05: Exif item layouts: `idat`, multiple extents, multiple items

**What to build:** `load()` and `stripExif()` handle the ways an Exif
item's payload can be stored: inline in the `meta` box's `idat`, split
across several extents, or as one of several Exif items in the file.
Every Exif item gets neutralized, and `load()` reads the right one.

Spec: `specs/heic-support.md` (sections "New internal HEIF container
reader", "Which item `load()` reads", "What the neutralized payload
contains").

**Blocked by:** 03

**Touches:** `src/heif.ts`, `src/remove.ts`, the test-only HEIF builder,
the node HEIF test file

**Status:** ready-for-agent

- [ ] An Exif item stored in `idat` (construction method 1) loads the
      expected tags and is neutralized, with every byte outside its
      payload unchanged
- [ ] An Exif payload split across two extents loads the expected tags
      (extents concatenated) and is neutralized across both extents
- [ ] With two Exif items, `load()` returns the tags of the item linked
      by `cdsc` to the `pitm` primary item, regardless of item order
- [ ] With two Exif items and no `cdsc` link to the primary item,
      `load()` returns the first Exif item's tags
- [ ] With two Exif items, `stripExif()` neutralizes both, and `load()`
      on the result returns empty IFDs
- [ ] An Exif payload shorter than 18 bytes is zero-filled entirely,
      with the file length unchanged
