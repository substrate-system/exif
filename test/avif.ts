import { test } from '@substrate-system/tapzero'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { load } from '../src/index.js'
import { stripExif } from '../src/remove.js'

const testFilesDir = path.join(process.cwd(), 'test', 'files')
const readAvif = () => new Uint8Array(
    fs.readFileSync(path.join(testFilesDir, 'r_canon.avif'))
)
const avif = readAvif()

test('load() reads the 0th IFD from an AVIF', t => {
    const zeroth = load(avif)['0th']!

    t.ok(Object.keys(zeroth).length > 0, 'should have a non-empty 0th IFD')
})

test('stripExif() on an AVIF keeps the length and returns a copy', t => {
    const stripped = stripExif(avif)

    t.equal(stripped.length, avif.length, 'should keep the same length')
    t.ok(stripped !== avif, 'should return a different buffer')
})

test('stripExif() does not modify the input AVIF', t => {
    const input = readAvif()
    stripExif(input)

    t.deepEqual(input, readAvif(), 'input should be byte-for-byte unchanged')
})

test('load() on a stripped AVIF returns empty IFDs', t => {
    t.deepEqual(load(stripExif(avif)), {
        '0th': {},
        Exif: {},
        GPS: {},
        Interop: {},
        '1st': {},
        thumbnail: null
    }, 'should have empty IFDs and a null thumbnail')
})

test('stripExif() on an AVIF changes only the Exif payload bytes', t => {
    const stripped = stripExif(avif)
    let first = -1
    let last = -1
    for (let i = 0; i < avif.length; i++) {
        if (avif[i] === stripped[i]) continue
        if (first === -1) first = i
        last = i
    }

    t.ok(first !== -1, 'should change some bytes')
    // The fixture's Exif item payload is 742 bytes long
    t.ok(last - first + 1 <= 742,
        'changed bytes should fit in one span no longer than the payload')
})

test('stripExif() on a stripped AVIF changes nothing', t => {
    const once = stripExif(avif)
    const twice = stripExif(once)

    t.deepEqual(twice, once, 'stripping twice should equal stripping once')
})
