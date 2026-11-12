<!-- redeye:entry ticket=heic-support:1 attempt=1 outcome=done -->
## 2026-11-11 15:32 -- heic-support/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.22. Checked items: none.

### Agent notes
# Ticket 01 notes: load() reads EXIF from real HEIC

## Done
- Prefactor (no behavior change): `load()` -> `findTiff(data)` +
  `exifFromTiff(tiff|null)` in src/index.ts. Tests green after it alone.
- `git mv test/sample.heic test/files/sample.heic`.
- New internal `src/heif.ts`: bounds-checked `Cursor`, `readBoxes`
  (32-bit, size 1 largesize, size 0), `isHeif`, `findExifItems`
  (returns all Exif items + primary-linked one), `readHeifExif` (TIFF
  bytes of primary item). Not re-exported.
- `HEIF_BRANDS` in src/util.ts (no `avif` yet: ticket 04).
- `findTiff` returns null (-> empty dict) if HEIF TIFF bytes lack II/MM.
- Node tests in test/heic.ts, imported from test/index.ts.

## Fixture facts (sample.heic)
- ftyp major heic, compat mif1+heic. meta at 24 (before mdat).
- mdat uses size==1 largesize, so the top-level walker needs 64-bit
  sizes even for this tracer ticket.
- iinf v0, infe v2, iloc v1 (offset/length 4, base/index 0), pitm v0,
  iref v0. Exif item id 0x32, primary 0x31. EXIF: 274, 282, 283, 296.

## Scope decisions
- Unsupported versions (iinf != 0, infe != 2, iloc != 1) and
  construction method != 0 throw (fail closed). Later tickets widen.
- Multiple extents are concatenated (the iloc loop must walk every
  extent of every item anyway).
- iinf entry count is ignored; infe children are walked as boxes, so
  no loop depends on an unchecked count. iloc/iref counts are checked
  against remaining bytes before looping.
- Browser: `--loader:.heic=binary` in `test:browser`, `*.heic` module
  in test/types.d.ts, `loadFromBlob` HEIC test in test/browser.ts.
- AGENTS.md: added Testing and HEIF sections (reusable conventions).

## Final gate
- `npm test`: node 372/372, browser 45/45. `npm run lint` exit 0.
- All four checklist items done. Commits: 5d5e6bd (prefactor + fixture
  move), 4061054 (heif reader + node tests), a512050 (browser loader).

---
<!-- redeye:entry ticket=heic-support:8 attempt=1 outcome=done -->
## 2026-11-11 15:32 -- heic-support/08 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.62. Checked items: "After `npm run build`, importing `dist/index.js`, `dist/remove.js` and `dist/summary.js` from plain Node succeeds", "After `npm run build`, `require()` of the matching `.cjs` entry points still succeeds", "No relative import in `src/` lacks a file extension", "`npm test` passes".

### Agent notes
# Ticket 08: extensionless imports in ESM build

Implemented:
- src/exif-reader.ts, src/util.ts: `./binary-utils` and `./util` now
  end in `.js`. No src/heif.ts exists in this worktree yet; tickets
  01-06 must use `.js` suffixes too (test:dist will catch it).
- test/dist.mjs: plain-Node smoke check. Imports dist/{index,remove,
  summary}.js, requires the matching .cjs each in a fresh node process,
  and scans src/**/*.ts for relative imports without an extension.
  Named .mjs because .gitignore ignores test/*.js.
- package.json: new `test:dist` (= build + node test/dist.mjs), appended
  to `test`. So `npm test` now runs a full build (a few seconds).

Red verified first: before the fix, all 3 ESM imports failed with
ERR_MODULE_NOT_FOUND on dist/binary-utils, and the source scan listed
the 3 imports.

TDD decision: the seam here is the built package loaded by plain Node,
not load()/stripExif(), so the test is a separate script rather than a
tapzero test in test/index.ts (which is bundled and cannot see it).

Known, out of scope: the CJS build is not bundled and its .cjs files
`require("./util.js")` etc., i.e. they load the ESM siblings. That only
works on Node versions with require(esm) (Node 22.12+/20.19+; tested on
v26). On older Node, require() of the .cjs entries would fail. Fix would
be bundling the CJS build or rewriting extensions to .cjs.

Lint: clean. npm test: 44/44 browser, node suite, and 7/7 dist checks.

---
<!-- redeye:entry ticket=heic-support:8 attempt=0 outcome=merge -->
## 2026-11-11 15:32 -- heic-support/08 -- merge failed

Merge failed.
```
Rebasing (1/1)error: could not apply ec405ee... Fix extensionless imports in ESM build, add plain-Node dist check
hint: Resolve all conflicts manually, mark them as resolved with
hint: "git add/rm <conflicted_files>", then run "git rebase --continue".
hint: You can instead skip this commit: run "git rebase --skip".
hint: To abort and get back to the state before "git rebase", run "git rebase --abort".
hint: Disable this message with "git config set advice.mergeConflict false"
Could not apply ec405ee... Fix extensionless imports in ESM build, add plain-Node dist check

```

---
<!-- redeye:entry ticket=heic-support:2 attempt=1 outcome=done -->
## 2026-11-11 15:36 -- heic-support/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.91. Checked items: none.

### Agent notes
# Ticket 02 notes: stripExif() neutralizes real HEIC

Seams: public `stripExif()` and `load()` (node, test/heic.ts) and
`removeFromBlob()` (browser, test/browser.ts), per spec Testing Decisions.

## Done (all six checklist items)
- src/remove.ts: `isHeif()` branch before the unknown-format fallthrough
  -> `stripHeifExif()`: `findExifItems()` (from ticket 01's reader), then
  `buffer.slice()` and, for every Exif item, zero each extent and write
  the 18-byte empty EXIF block across the extents in order. No box or
  iloc changes. Reader errors propagate (fail closed).
- Payloads shorter than 18 bytes currently get a truncated prefix of the
  block, not all zeros. Ticket 04 owns that case.
- test/heic.ts: same length + new reference, input unchanged, load()
  empty, diff span <= 88 bytes, idempotent. test/browser.ts:
  removeFromBlob keeps `image/heic` and loads empty.
- Each test that passed on first run was mutation-checked (copy removed,
  overwrite widened by 100 bytes, HEIF branch disabled) and failed.
- Gotcha: shared module-scope `heic` gets mutated when stripExif mutates
  input, which masked the "input unchanged" test; it now reads its own
  fresh fixture from disk.
- stripExif doc comment updated; AGENTS.md got HEIF strip notes.
- Final gate: node 379/379, browser 49/49, lint clean, tsc clean.

---
<!-- redeye:entry ticket=heic-support:3 attempt=1 outcome=done -->
## 2026-11-11 15:40 -- heic-support/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.50. Checked items: "A buffer that starts with an `ftyp` box listing no HEIF brand (for example only `isom` and `mp41`) is not treated as HEIF: `stripExif()` returns the input unchanged and `load()` throws the existing invalid-data error", "A HEIF with no Exif item: `load()` returns the empty dictionary and `stripExif()` returns a byte-identical copy that is a different reference".

### Agent notes
# Ticket 03 notes: synthetic HEIF builder and container variants

Seams: public `load()` and `stripExif()` only (test/heif-variants.ts,
imported from test/index.ts). Builder: test/heif-builder.ts.

## Builder
- `buildHeif(opts)`: ftyp, meta (hdlr, pitm, iinf, iloc, idat, iref),
  mdat. Two-pass layout: meta size does not depend on offset values, so
  it is built once with placeholder offsets to place mdat, then again.
- Options: brands, pitm/iref/iinf/infe/iloc versions, iloc field widths
  (offset/length/base/index), metaAfterMdat, largesize (box types),
  lastBoxSizeZero, per-item constructionMethod (1 -> idat),
  extentLengths, offsetShift, iinfEntryCount/ilocItemCount overrides,
  omit (box types). `exifPayload(dict, prefix)` builds the Exif item
  payload via `dump()`; `simpleItems(exif)` gives hvc1 id 1 + Exif id 2.
- With a base offset field, base = item start and extents are relative.

## Item 1: iloc v0/v1/v2 x widths -- done
- v1 passed with every width before any src change (builder validated
  against the existing reader); v0 and v2 were red.
- src/heif.ts readLocations: v0 has no construction-method field and no
  index nibble; v2 has 32-bit item IDs and item count.

## Item 2: iinf v0/v1, infe v2/v3 -- done
- Red: iinf v1 and infe v3 threw "unsupported version".
- src/heif.ts readExifIds: iinf v1 has a 32-bit entry count (still
  ignored; infe children are walked as boxes), infe v3 a 32-bit item ID.
- Extra case: infe v3 + iloc v2 + pitm/iref v1 with IDs > 0xFFFF, so a
  16-bit ID read would miss the item.

## Item 3: largesize and size 0 -- done (test only)
- Passed on first run (ticket 01's readBoxes already handled both).
  Mutation-checked: disabling the size-1 branch, then the size-0 branch,
  each failed the test.

## Item 4: meta after mdat -- done (test only)
- Passed on first run. Mutation-checked: restricting the meta search to
  the first two top-level boxes failed the test.

## Item 5: exif_tiff_header_offset 6 and 0 -- done (test only)
- Passed on first run. Mutation-checked: hard-coding offset 6 failed
  the offset-0 case.

## Item 6: no TIFF byte-order mark -> empty dictionary -- done (test only)
- Passed on first run (ticket 01's findTiff guard). Mutation-checked:
  removing the II/MM guard made load() throw.

## Item 7: ftyp with no HEIF brand -- done (test only)
- isom/mp41 buffer: stripExif() returns the same reference, load()
  throws the invalid-data error. Mutation-checked by adding 'isom' to
  HEIF_BRANDS.

## Item 8: HEIF with no Exif item -- done (test only)
- load() empty; stripExif() identical copy, new reference.
  Mutation-checked by returning the input when there are no items.
- Items 7 and 8 share one commit.

## Final gate
- npm test: node 610/610, browser 49/49. lint and tsc clean.
- AGENTS.md: builder pointer and iloc/iinf/infe version layout notes.
- Not touched: src/heif.ts imports './binary-utils' and './util'
  without '.js' (ticket 08 wants suffixes); out of scope here.

---
<!-- redeye:entry ticket=heic-support:4 attempt=1 outcome=done -->
## 2026-11-11 15:43 -- heic-support/04 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.93. Checked items: "A synthetic HEIF whose `ftyp` has major brand `avif` and no `mif1` compatible brand is recognized: `load()` returns its tags and `stripExif()` neutralizes them", "`removeFromBlob()` on an `image/avif` Blob of the fixture returns a Blob with type `image/avif` whose EXIF loads as empty", "In the browser run, `createImageBitmap` decodes both the original and the stripped AVIF to the same width and height".

### Agent notes
# Ticket 04 notes: load() and stripExif() handle a real AVIF

Seams: public `load()`/`stripExif()` (node), `removeFromBlob()` and
`createImageBitmap` (browser).

## Fixture
- `sips -s format avif test/files/r_canon.jpg --out test/files/r_canon.avif`
  -> 2579 bytes, major `avif`, compatible `avif mif1`, iloc v0 (offset 4,
  length 4, base 0), Exif item id 2, 742 bytes, construction method 0,
  `cdsc` to item 1, plus an XMP `mime` item (left alone). Matches the
  spec trial; no Comments section needed.

## Synthetic avif-only brand -- done (red -> green)
- Test in test/heif-variants.ts: major `avif`, compatible `avif` only.
  Red: load() threw invalid-data. Fix: 'avif' added to HEIF_BRANDS in
  src/util.ts. No other src change; nothing branches on the brand.

## Real AVIF node items (5 checklist items) -- done
- test/avif.ts (imported from test/index.ts), mirrors test/heic.ts.
- Passed on first run because the fixture lists `mif1`. Mutation-checked:
  removing `mif1` and `avif` from HEIF_BRANDS failed 4 of 8 assertions.
- All five items share one commit (written together as one fixture file).

## Browser items -- done
- package.json test:browser gets `--loader:.avif=binary`; types.d.ts
  declares `*.avif`. Red was the bundle failing to load `.avif`.
- removeFromBlob on image/avif: type kept, EXIF empty.
- createImageBitmap decode test passed first run; mutation-checked by
  decoding a copy with mdat zeroed -> "could not be decoded".

## Final gate
- npm test: node 622/622, browser 56/56. lint and tsc clean.
- AGENTS.md: brand detection note and AVIF fixture/decoding note.
- Not done here (not in ticket checklist): README supported-formats line.

---
<!-- redeye:entry ticket=heic-support:5 attempt=1 outcome=done -->
## 2026-11-11 15:44 -- heic-support/05 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.12. Checked items: none.

### Agent notes
# Ticket 05 notes: Exif item layouts

Seams: public `load()` / `stripExif()` only; tests in test/heif-variants.ts.

## Item 1: idat (construction method 1) -- done
- Red: readLocations threw "unsupported construction method 1".
- src/heif.ts: new `toAbsolute()` maps extents to absolute ranges; method
  1 offsets are relative to the `idat` payload and bounds-checked
  against idat, method 0 against the file, anything else throws.
- Test helper `diffSpan()` checks changed bytes form one span shorter
  than the payload ("every byte outside its payload unchanged").

## Item 2: two extents -- done (test only)
- Passed on first run (ticket 01 already concatenated extents on read
  and wrote the empty block across extents on strip).
- Cases: method 0 and 1, split at 10 (empty block straddles extents) and
  at length-10. Also asserts the 'heif-builder' tag text is gone.
- Mutation-checked: reading only the first extent fails load; stripping
  only the first extent makes load() of the result throw.

## Items 3-5: two Exif items -- done (test only)
- Passed on first run (ticket 01's findExifItems picks the cdsc-linked
  item, else items[0] in iinf order; stripHeifExif loops all items).
- Item 3: both item orders x both items linked. Item 4: no iref, and
  cdsc links to a non-primary item 4. Item 5: both orders; checks the
  'Exif A'/'Exif B' Make text is gone and load() is empty.
- Mutation-checked each: ignoring the cdsc link, falling back to the
  last item, and stripping only the first item each fail.
- Items 3, 4 and 5 share one commit (one test block each).

## Item 6: payload < 18 bytes -- done
- Red: stripHeifExif wrote a truncated prefix of the empty block.
- src/remove.ts: if the item's total extent length is under 18, write
  no block (zeros only). Test locates the 12-byte payload by searching
  the input for its known bytes, then expects exactly those bytes zeroed
  (single extent and 5+7 split).

## Final gate
- npm test: node 658/658, browser 49/49. lint clean, tsc 0 errors.
- AGENTS.md: idat resolution note and byte-search testing tip.

---
<!-- redeye:entry ticket=heic-support:6 attempt=1 outcome=done -->
## 2026-11-11 15:45 -- heic-support/06 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.56. Checked items: "A box whose declared size runs past its parent or the file makes both functions throw", "A HEIF with no `meta` box makes both functions throw", "An Exif extent in `idat` that lies outside the `idat` data makes both functions throw", "An Exif item using construction method 2 makes `stripExif()` throw", "In every throwing case, the input buffer is not modified".

### Agent notes
# Ticket 06 notes: fail closed on malformed HEIF

Seams: public `load()` and `stripExif()` only, in test/heif-variants.ts.
Helper `failsClosed()` asserts each function throws an Error that is
not a RangeError (a RangeError would suggest an allocation driven by an
unchecked count) and that the input bytes are unchanged.

## Item 1: truncated mid-box -- done (test only)
- Cuts every length from end-of-ftyp to full-1, in two layouts (image
  data before / after the Exif payload). Cutting inside ftyp makes the
  file unrecognized (isHeif requires the full ftyp), so it is not HEIF
  and is out of scope for this item.
- First version (Exif last in mdat) did not catch removal of the
  `boxEnd > end` guard because the extent check fired anyway; added the
  Exif-first layout. Mutation-checked: removing the guard -> 64 fails.

## Item 2: box size past parent or file -- done (test only)
- Test helpers `boxAt()/boxSize()/withBoxSize()` patch the 32-bit size of
  the first box with a given fourcc in a built buffer.
- Cases: top-level meta/mdat +1 past file, meta 0xFFFFFFFF, iinf/iloc/
  iref/infe/cdsc +1000 past parent, iloc size 4 (< header).
- Mutation-checked: removing `boxEnd > end` -> 8 fails. Removing the
  `size < header` check alone fails nothing because the Cursor bounds
  check still throws (defense in depth), so that is acceptable.

## Item 3: no meta box -- done (test only)
- Mutation-checked: returning no items instead of failing -> 4 fails.

## Item 4: huge iinf / iloc counts -- done
- Red: iinf count was read and ignored (entries walked as boxes), so
  iinf v0 0xFFFF and v1 0xFFFFFFFF did not throw.
- src/heif.ts readExifIds: fail if entryCount * 12 (FullBox header) >
  bytes remaining in iinf.
- iloc cases (v1 0xFFFF, v2 0xFFFFFFFF) already threw. Removing the
  iloc precheck does not fail them because the per-item Cursor reads
  throw on the first missing entry; the precheck is defense in depth.
- "Promptly" checked with a < 1000 ms wall-clock bound per case;
  "no large allocation" by asserting the error is not a RangeError.

## Item 5: Exif extent past end of file -- done (test only)
- Uses the builder's `offsetShift` on the Exif item: +1, +1e6, and 2^40
  with 64-bit offsets.
- Mutation-checked: disabling the extent-in-file check -> fails.

## Item 6: idat extent outside idat -- done
- Before this, construction method 1 was rejected outright, so an
  "outside idat" test would have passed for the wrong reason. The test
  first asserts an in-bounds idat Exif item loads, then checks shifts of
  +1, +40 (inside the file, in the following mdat) and 2^40.
- src/heif.ts readLocations: method 0 extents are bounded by the file;
  method 1 extents are relative to idat's payload, bounded by it, and
  converted to absolute offsets. No idat box -> throw. Other methods
  still throw.
- OVERLAP: ticket 05 (parallel) also adds idat support in readLocations;
  expect a rebase conflict there. Keep the per-region bounds check.
- Mutation-checked: bounding idat extents by the file -> 4 fails.

## Item 7: construction method 2 -- done (test only)
- Throws from both load() and stripExif() (the spec lists it under "both
  functions throw"; the ticket only requires stripExif()). iloc v1 and v2.
- Mutation-checked: treating method 2 like method 0 -> 4 fails.

## Item 8: input not modified when throwing -- done (test only)
- Every failsClosed() call compares the input with a copy taken first.
- Mutation-checked: flipping the input's last byte in stripHeifExif
  before parsing -> 624 "input should be unchanged" fails. No new code,
  so no separate commit for this item.

---
<!-- redeye:entry ticket=heic-support:7 attempt=1 outcome=done -->
## 2026-11-11 15:49 -- heic-support/07 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.70. Checked items: "The README has a short supported-formats statement covering read, strip and write", "No doc comment on the read or strip functions and helpers describes them as JPEG-only", "The `stripExif` doc comment describes the HEIC and AVIF behavior: same length, EXIF payload overwritten in place, throws on HEIF it cannot safely handle", "`npm run lint` and `npm test` pass".

### Agent notes
# Ticket 07 notes: docs supported formats

Docs only: skipped test-first per ticket ("Do not add tests for docs").

## Deviation from ticket wording
The ticket/spec says "read and strip support JPEG, PNG, WebP, HEIC and
AVIF". That is false for read: `load()` (src/index.ts findTiff) only
accepts JPEG, raw Exif block, and HEIF; PNG/WebP throw "invalid file
data". Docs state the accurate split: read = JPEG, HEIC, AVIF; strip =
JPEG, PNG, WebP, HEIC, AVIF; write = JPEG only. If PNG/WebP reading is
wanted, that is a code change for another ticket.

## Changes
- README: "Supported formats" table + paragraph (same length, in place,
  throws on unsafe HEIF, unrecognized formats pass through, no sequences
  or animated AVIF); TOC entry; load/remove/CLI/helper lines updated.
- src/remove.ts stripExif comment: HEIC and AVIF behavior.
- src/index.ts: new doc comment on load().
- src/node.ts, src/browser.ts: loadFromBuffer/loadFromFile/loadFromBlob/
  removeFromBuffer/removeFromBlob comments name formats.
  insertIntoBuffer/insertIntoBlob stay "JPEG" (correct).
- src/cli.ts: strip/print command descriptions name formats.
- package.json keywords: heic, avif.
- AGENTS.md: format-support section listing where format lists live.

## Gate
npm run lint clean; npm test exit 0 (node 2544/2544, browser 56/56).

---
