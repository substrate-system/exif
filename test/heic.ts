import { test } from '@substrate-system/tapzero'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { Orientation } from '../src/tags/image-ifd.js'
import { load } from '../src/index.js'
import { stripExif } from '../src/remove.js'

const testFilesDir = path.join(process.cwd(), 'test', 'files')
const readHeic = () => new Uint8Array(
    fs.readFileSync(path.join(testFilesDir, 'sample.heic'))
)
const heic = readHeic()
const jpeg = new Uint8Array(
    fs.readFileSync(path.join(testFilesDir, 'r_canon.jpg'))
)

test('load() reads the 0th IFD from an iPhone HEIC', t => {
    const exifDict = load(heic)
    const zeroth = exifDict['0th']!

    t.ok(Object.keys(zeroth).length > 0, 'should have a non-empty 0th IFD')
    t.ok(Orientation in zeroth, 'should contain the Orientation tag')
})

test('load() on a HEIC gives the same keys as on a JPEG', t => {
    const heicKeys = Object.keys(load(heic)).sort()
    const jpegKeys = Object.keys(load(jpeg)).sort()

    t.deepEqual(heicKeys, jpegKeys, 'should have the same dictionary keys')
})

test('stripExif() on a HEIC keeps the length and returns a copy', t => {
    const stripped = stripExif(heic)

    t.equal(stripped.length, heic.length, 'should keep the same length')
    t.ok(stripped !== heic, 'should return a different buffer')
})

test('stripExif() does not modify the input HEIC', t => {
    const input = readHeic()
    stripExif(input)

    t.deepEqual(input, readHeic(), 'input should be byte-for-byte unchanged')
})

test('stripExif() does not modify an input Node Buffer', t => {
    const input = fs.readFileSync(path.join(testFilesDir, 'sample.heic'))
    const stripped = stripExif(input)

    t.deepEqual(new Uint8Array(input), readHeic(),
        'input Buffer should be byte-for-byte unchanged')
    t.ok(stripped.buffer !== input.buffer,
        'should not share memory with the input')
})

test('load() on a stripped HEIC returns empty IFDs', t => {
    const exifDict = load(stripExif(heic))

    t.deepEqual(exifDict, {
        '0th': {},
        Exif: {},
        GPS: {},
        Interop: {},
        '1st': {},
        thumbnail: null
    }, 'should have empty IFDs and a null thumbnail')
})

test('stripExif() on a HEIC changes only the Exif payload bytes', t => {
    const stripped = stripExif(heic)
    let first = -1
    let last = -1
    for (let i = 0; i < heic.length; i++) {
        if (heic[i] === stripped[i]) continue
        if (first === -1) first = i
        last = i
    }

    t.ok(first !== -1, 'should change some bytes')
    // The fixture's Exif item payload is 88 bytes long
    t.ok(last - first + 1 <= 88,
        'changed bytes should fit in one span no longer than the payload')
})

test('stripExif() on a stripped HEIC changes nothing', t => {
    const once = stripExif(heic)
    const twice = stripExif(once)

    t.deepEqual(twice, once, 'stripping twice should equal stripping once')
})
