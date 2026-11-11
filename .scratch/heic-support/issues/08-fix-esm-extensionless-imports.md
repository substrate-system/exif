# 08: Fix extensionless imports in the published ESM build

**What to build:** A developer can `import` the published package from
plain Node, without a bundler. Today the ESM build keeps relative
imports without a file extension (for example `./binary-utils`), so
Node fails with `ERR_MODULE_NOT_FOUND`. This repo's own tests miss it
because they bundle first.

Spec: `specs/heic-support.md` (section "Further Notes"). Separate from
HEIC support, but it ships in the same release.

**Blocked by:** None (can start immediately)

**Touches:** `src/exif-reader.ts` (imports of `./binary-utils` and
`./util`), `src/util.ts` (import of `./binary-utils`), any import added
by tickets 01-06 (for example in `src/heif.ts`), `package.json` scripts
if a check is added

**Status:** ready-for-agent

Notes:

- Every other relative import in `src/` already uses a `.js` suffix;
  match that.
- Do not change ESLint settings.

- [ ] After `npm run build`, importing `dist/index.js`, `dist/remove.js`
      and `dist/summary.js` from plain Node succeeds
- [ ] After `npm run build`, `require()` of the matching `.cjs` entry
      points still succeeds
- [ ] No relative import in `src/` lacks a file extension
- [ ] `npm test` passes
