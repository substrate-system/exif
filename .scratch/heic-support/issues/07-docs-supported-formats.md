# 07: Docs: supported formats

**What to build:** A developer reading the README or the API doc
comments can tell which formats each function supports: read and strip
support JPEG, PNG, WebP, HEIC and AVIF; write (`insert`, `dump`) supports JPEG
only.

Spec: `specs/heic-support.md` (sections "Unchanged" and "Docs and
versioning").

**Blocked by:** 04, 05, 06

**Touches:** `README.md`, doc comments in `src/remove.ts`
(`stripExif`), `src/index.ts` (`load`), `src/node.ts`
(`loadFromBuffer`, `removeFromBuffer`), `src/browser.ts`
(`loadFromBlob`, `removeFromBlob`), `src/cli.ts` help text, `package.json`
`keywords` (add `heic` and `avif`)

**Status:** ready-for-agent

Notes:

- Docs only. Do not add tests for docs.
- No em dashes and no arrow characters in docs or comments.
- Do not claim animated AVIF (`avis`) or HEIF sequence support; both
  are out of scope.

- [ ] The README has a short supported-formats statement covering read,
      strip and write
- [ ] No doc comment on the read or strip functions and helpers
      describes them as JPEG-only
- [ ] The `stripExif` doc comment describes the HEIC and AVIF
      behavior: same
      length, EXIF payload overwritten in place, throws on HEIF it
      cannot safely handle
- [ ] `npm run lint` and `npm test` pass
