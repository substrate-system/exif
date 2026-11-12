import { test, type Test } from '@substrate-system/tapzero'
import { Make, Software } from '../src/tags/image-ifd.js'
import { load } from '../src/index.js'
import { stripExif } from '../src/remove.js'
import {
    buildHeif,
    exifPayload,
    simpleItems,
    type FieldSize,
    type HeifOptions
} from './heif-builder.js'

const EXIF = { '0th': { [Make]: 'Synthetic', [Software]: 'heif-builder' } }

const EMPTY = {
    '0th': {},
    Exif: {},
    GPS: {},
    Interop: {},
    '1st': {},
    thumbnail: null
}

function build (opts:Partial<HeifOptions> = {}):Uint8Array {
    return buildHeif({
        items: simpleItems(exifPayload(EXIF)),
        primaryId: 1,
        cdsc: [{ from: 2, to: [1] }],
        ...opts
    })
}

/**
 * `load()` reads the expected tags, and `stripExif()` returns a same-size
 * buffer from which `load()` reads nothing.
 */
function checkLoadAndStrip (t:Test, heif:Uint8Array, label:string) {
    const zeroth = load(heif)['0th']!
    t.equal(zeroth[Make], 'Synthetic', label + ': should load Make')
    t.equal(zeroth[Software], 'heif-builder',
        label + ': should load Software')

    const stripped = stripExif(heif)
    t.equal(stripped.length, heif.length, label + ': should keep length')
    t.deepEqual(load(stripped), EMPTY, label + ': stripped should be empty')
}

const WIDTHS:{ offset:FieldSize, length:FieldSize, base:FieldSize }[] = [
    { offset: 4, length: 4, base: 0 },
    { offset: 8, length: 4, base: 0 },
    { offset: 4, length: 8, base: 0 },
    { offset: 8, length: 8, base: 8 },
    { offset: 4, length: 4, base: 4 },
    { offset: 0, length: 4, base: 4 }
]

test('HEIF with iloc version 0 and several field widths', t => {
    for (const w of WIDTHS) {
        const heif = build({
            ilocVersion: 0,
            offsetSize: w.offset,
            lengthSize: w.length,
            baseOffsetSize: w.base
        })
        checkLoadAndStrip(t, heif, `iloc v0 ${JSON.stringify(w)}`)
    }
})

for (const version of [1, 2] as const) {
    test(`HEIF with iloc version ${version} and several field widths`, t => {
        for (const w of WIDTHS) {
            for (const index of [0, 4, 8] as const) {
                const heif = build({
                    ilocVersion: version,
                    offsetSize: w.offset,
                    lengthSize: w.length,
                    baseOffsetSize: w.base,
                    indexSize: index
                })
                checkLoadAndStrip(t, heif,
                    `iloc v${version} ${JSON.stringify(w)} index ${index}`)
            }
        }
    })
}

test('HEIF with iinf versions 0 and 1 and infe versions 2 and 3', t => {
    for (const iinfVersion of [0, 1] as const) {
        for (const infeVersion of [2, 3] as const) {
            const heif = build({ iinfVersion, infeVersion })
            checkLoadAndStrip(t, heif,
                `iinf v${iinfVersion} infe v${infeVersion}`)
        }
    }
})

test('HEIF with infe version 3 and 32-bit item IDs', t => {
    const exif = exifPayload(EXIF)
    const heif = buildHeif({
        items: [
            { id: 0x10001, type: 'hvc1', data: new Uint8Array(32) },
            { id: 0x10002, type: 'Exif', data: exif }
        ],
        primaryId: 0x10001,
        cdsc: [{ from: 0x10002, to: [0x10001] }],
        pitmVersion: 1,
        irefVersion: 1,
        iinfVersion: 1,
        infeVersion: 3,
        ilocVersion: 2
    })
    checkLoadAndStrip(t, heif, 'infe v3 with large IDs')
})

test('HEIF with 64-bit largesize boxes and a final box of size 0', t => {
    checkLoadAndStrip(t, build({ largesize: ['meta'] }), 'largesize meta')
    checkLoadAndStrip(t, build({ largesize: ['mdat'] }), 'largesize mdat')
    checkLoadAndStrip(t, build({ lastBoxSizeZero: true }),
        'size 0 mdat last')
    checkLoadAndStrip(t, build({
        metaAfterMdat: true,
        lastBoxSizeZero: true
    }), 'size 0 meta last')
    checkLoadAndStrip(t, build({
        largesize: ['mdat'],
        metaAfterMdat: true,
        lastBoxSizeZero: true
    }), 'largesize mdat then size 0 meta')
})

test('HEIF with meta placed after mdat', t => {
    checkLoadAndStrip(t, build({ metaAfterMdat: true }), 'meta after mdat')
    checkLoadAndStrip(t, build({
        metaAfterMdat: true,
        ilocVersion: 2,
        offsetSize: 8,
        baseOffsetSize: 4
    }), 'meta after mdat, iloc v2')
})

test('HEIF Exif payloads with exif_tiff_header_offset 6 and 0', t => {
    const withPrefix = exifPayload(EXIF)
    const noPrefix = exifPayload(EXIF, new Uint8Array(0))
    t.equal(withPrefix.length, noPrefix.length + 6,
        'payloads should differ by the 6-byte prefix')

    checkLoadAndStrip(t, build({ items: simpleItems(withPrefix) }),
        'offset 6')
    checkLoadAndStrip(t, build({ items: simpleItems(noPrefix) }),
        'offset 0')
})

test('HEIF Exif payload without a TIFF byte-order mark loads empty', t => {
    // Offset 6 and a prefix, then bytes that are not 'II' or 'MM'
    const payload = new Uint8Array([
        0, 0, 0, 6,
        ...new TextEncoder().encode('Exif\0\0'),
        0x58, 0x58, 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0
    ])
    const heif = build({ items: simpleItems(payload) })

    t.deepEqual(load(heif), EMPTY, 'should return the empty dictionary')
})

test('an ftyp box with no HEIF brand is not treated as HEIF', t => {
    const mp4 = build({ majorBrand: 'isom', compatibleBrands: ['mp41'] })

    t.ok(stripExif(mp4) === mp4, 'stripExif() should return the input')
    t.throws(() => load(mp4), /'load' gots invalid file data/,
        'load() should throw the invalid-data error')
})

test('HEIF with no Exif item', t => {
    const heif = buildHeif({
        items: [{ id: 1, type: 'hvc1', data: new Uint8Array(32) }],
        primaryId: 1
    })

    t.deepEqual(load(heif), EMPTY, 'load() should return empty IFDs')
    const stripped = stripExif(heif)
    t.ok(stripped !== heif, 'stripExif() should return a new buffer')
    t.deepEqual(stripped, heif, 'stripExif() copy should be identical')
})

/**
 * Both `load()` and `stripExif()` throw a HEIF error (not a RangeError
 * from an oversized allocation), and neither modifies the input.
 */
function failsClosed (
    t:Test,
    heif:Uint8Array,
    label:string,
    fns:('load'|'strip')[] = ['load', 'strip']
) {
    const before = heif.slice()
    const calls = { load: () => load(heif), strip: () => stripExif(heif) }
    for (const name of fns) {
        let err:unknown = null
        try {
            calls[name]()
        } catch (e) {
            err = e
        }
        t.ok(err instanceof Error && !(err instanceof RangeError),
            `${label}: ${name} should throw`)
    }
    t.deepEqual(heif, before, label + ': input should be unchanged')
}

test('a HEIF truncated mid-box makes both functions throw', t => {
    // Image data after the Exif payload too, so some cuts leave the Exif
    // extent intact and only the box structure shows the truncation
    const [image, exif] = simpleItems(exifPayload(EXIF))
    const layouts = {
        'image first': build(),
        'Exif first': build({ items: [exif, image] })
    }
    for (const [name, heif] of Object.entries(layouts)) {
        // Keep the whole ftyp box so the file is still recognized as HEIF
        const view = new DataView(heif.buffer, heif.byteOffset)
        for (let n = view.getUint32(0); n < heif.length; n++) {
            failsClosed(t, heif.slice(0, n), `${name}, cut to ${n} bytes`)
        }
    }
})

/**
 * Offset of the size field of the first box of `type`, found by its
 * four-character type in the bytes.
 */
function boxAt (heif:Uint8Array, type:string):number {
    const tag = new TextEncoder().encode(type)
    for (let i = 4; i + 4 <= heif.length; i++) {
        if (tag.every((b, j) => heif[i + j] === b)) return i - 4
    }
    throw new Error('no box ' + type)
}

function boxSize (heif:Uint8Array, type:string):number {
    const view = new DataView(heif.buffer, heif.byteOffset)
    return view.getUint32(boxAt(heif, type))
}

/** Copy of `heif` with the size of the first box of `type` changed */
function withBoxSize (heif:Uint8Array, type:string, size:number) {
    const out = heif.slice()
    new DataView(out.buffer).setUint32(boxAt(out, type), size)
    return out
}

test('a box whose size runs past its parent or the file throws', t => {
    const heif = build()
    for (const type of ['meta', 'mdat']) {
        failsClosed(t, withBoxSize(heif, type, boxSize(heif, type) + 1),
            `top-level '${type}' past the file`)
    }
    failsClosed(t, withBoxSize(heif, 'meta', 0xffffffff),
        "top-level 'meta' with a huge size")
    for (const type of ['iinf', 'iloc', 'iref', 'infe', 'cdsc']) {
        failsClosed(t,
            withBoxSize(heif, type, boxSize(heif, type) + 1000),
            `'${type}' past its parent`)
    }
    // A size smaller than the box header
    failsClosed(t, withBoxSize(heif, 'iloc', 4), "'iloc' smaller than header")
})

test('a HEIF with no meta box makes both functions throw', t => {
    failsClosed(t, build({ omit: ['meta'] }), 'no meta')
    failsClosed(t, build({ omit: ['meta'], lastBoxSizeZero: true }),
        'no meta, size-0 mdat')
})

test('an iinf or iloc count far beyond the remaining bytes throws', t => {
    const cases:[string, Partial<HeifOptions>][] = [
        ['iinf v0 count 0xFFFF', { iinfEntryCount: 0xffff }],
        ['iinf v1 count 0xFFFFFFFF', {
            iinfVersion: 1,
            iinfEntryCount: 0xffffffff
        }],
        ['iloc v1 count 0xFFFF', { ilocItemCount: 0xffff }],
        ['iloc v2 count 0xFFFFFFFF', {
            ilocVersion: 2,
            ilocItemCount: 0xffffffff
        }]
    ]
    for (const [label, opts] of cases) {
        const started = Date.now()
        failsClosed(t, build(opts), label)
        t.ok(Date.now() - started < 1000, label + ': should throw promptly')
    }
})

test('an Exif extent past the end of the file throws', t => {
    const exif = exifPayload(EXIF)
    const shifted = (offsetShift:number, opts:Partial<HeifOptions> = {}) => {
        const [image, item] = simpleItems(exif)
        return build({ items: [image, { ...item, offsetShift }], ...opts })
    }
    failsClosed(t, shifted(1), 'one byte past the end')
    failsClosed(t, shifted(1_000_000), 'far past the end')
    failsClosed(t, shifted(2 ** 40, { offsetSize: 8 }), '64-bit offset')
})

test('an Exif extent of length 0 (to the end) makes both throw', t => {
    // ISO BMFF reads a zero extent length, or a length field of size 0,
    // as "the rest of the source"; that would cover image data, so the
    // reader refuses it rather than leaving the Exif payload in place
    const [image, exif] = simpleItems(exifPayload(EXIF))
    failsClosed(t, build({
        items: [{ ...exif, writtenLengths: [0] }, image]
    }), 'extent_length 0')
    failsClosed(t, build({
        items: [{ ...exif, constructionMethod: 1, writtenLengths: [0] }, image]
    }), 'extent_length 0 in idat')
    failsClosed(t, build({ items: [exif, image], lengthSize: 0 }),
        'length_size 0')
})

test('an Exif item in an external data reference makes both throw',
    t => {
        // Its offsets point into another file, so applying them to this
        // one would overwrite unrelated bytes
        const [image, exif] = simpleItems(exifPayload(EXIF))
        failsClosed(t, build({
            items: [image, { ...exif, dataReferenceIndex: 1 }]
        }), 'data_reference_index 1')
    })

test('an Exif extent in idat outside the idat data throws', t => {
    const [image, exif] = simpleItems(exifPayload(EXIF))
    const inIdat = (offsetShift:number, opts:Partial<HeifOptions> = {}) => {
        return build({
            items: [image, { ...exif, constructionMethod: 1, offsetShift }],
            ...opts
        })
    }
    // In bounds, so the throws below come from the idat bounds check
    t.equal(load(inIdat(0))['0th']![Make], 'Synthetic',
        'an in-bounds idat item should load')

    // mdat follows meta, so these offsets are inside the file but
    // outside idat
    failsClosed(t, inIdat(1), 'one byte past the end of idat')
    failsClosed(t, inIdat(40), 'into the next box')
    failsClosed(t, inIdat(2 ** 40, { offsetSize: 8 }), 'far past idat')
})

test('an Exif item using construction method 2 makes stripExif() throw',
    t => {
        const [image, exif] = simpleItems(exifPayload(EXIF))
        const heif = build({
            items: [image, { ...exif, constructionMethod: 2 }]
        })
        failsClosed(t, heif, 'construction method 2')
        failsClosed(t, build({
            ilocVersion: 2,
            items: [image, { ...exif, constructionMethod: 2 }]
        }), 'construction method 2, iloc v2')
    })

/**
 * Indices of the bytes that differ between two same-length buffers, as
 * one span `[first, last]`, or null if they are identical.
 */
function diffSpan (a:Uint8Array, b:Uint8Array):[number, number]|null {
    let first = -1
    let last = -1
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
            if (first < 0) first = i
            last = i
        }
    }
    return first < 0 ? null : [first, last]
}

test('HEIF with the Exif item stored in idat', t => {
    const payload = exifPayload(EXIF)
    const heif = build({
        items: [
            { id: 1, type: 'hvc1', data: new Uint8Array(32).fill(0xab) },
            { id: 2, type: 'Exif', data: payload, constructionMethod: 1 }
        ]
    })
    checkLoadAndStrip(t, heif, 'idat')

    const span = diffSpan(heif, stripExif(heif))
    t.ok(span, 'stripExif() should change some bytes')
    t.ok(span && span[1] - span[0] < payload.length,
        'changed bytes should fit within the Exif payload')
})

/** Does `text` appear anywhere in `data`? */
function contains (data:Uint8Array, text:string):boolean {
    return Buffer.from(data).includes(text)
}

test('HEIF with the Exif payload split across two extents', t => {
    const payload = exifPayload(EXIF)
    for (const method of [0, 1] as const) {
        for (const first of [10, payload.length - 10]) {
            const heif = build({
                items: [
                    { id: 1, type: 'hvc1', data: new Uint8Array(32) },
                    {
                        id: 2,
                        type: 'Exif',
                        data: payload,
                        constructionMethod: method,
                        extentLengths: [first, payload.length - first]
                    }
                ]
            })
            const label = `method ${method}, extents ${first}+` +
                (payload.length - first)
            checkLoadAndStrip(t, heif, label)

            const stripped = stripExif(heif)
            const gone = contains(heif, 'heif-builder') &&
                !contains(stripped, 'heif-builder')
            t.ok(gone, label + ': old tag bytes should be gone')
        }
    }
})

const IMAGE = { id: 1, type: 'hvc1', data: new Uint8Array(32).fill(0xab) }

/** Two Exif items with different Make values: 'Exif A' and 'Exif B' */
function twoExifItems (order:'AB'|'BA') {
    const a = {
        id: 2,
        type: 'Exif',
        data: exifPayload({ '0th': { [Make]: 'Exif A' } })
    }
    const b = {
        id: 3,
        type: 'Exif',
        data: exifPayload({ '0th': { [Make]: 'Exif B' } })
    }
    return order === 'AB' ? [IMAGE, a, b] : [IMAGE, b, a]
}

test('HEIF with two Exif items loads the one linked to the primary', t => {
    for (const order of ['AB', 'BA'] as const) {
        for (const [linked, make] of [[2, 'Exif A'], [3, 'Exif B']] as const) {
            const heif = buildHeif({
                items: twoExifItems(order),
                primaryId: 1,
                cdsc: [{ from: linked, to: [1] }]
            })
            t.equal(load(heif)['0th']![Make], make,
                `order ${order}, item ${linked} linked: should load ${make}`)
        }
    }
})

test('HEIF with two Exif items and none linked loads the first', t => {
    for (const order of ['AB', 'BA'] as const) {
        const first = order === 'AB' ? 'Exif A' : 'Exif B'
        const unlinked = buildHeif({
            items: twoExifItems(order),
            primaryId: 1
        })
        t.equal(load(unlinked)['0th']![Make], first,
            `order ${order}, no iref: should load ${first}`)

        // Both items describe a non-primary item
        const elsewhere = buildHeif({
            items: [...twoExifItems(order), { ...IMAGE, id: 4 }],
            primaryId: 1,
            cdsc: [{ from: 2, to: [4] }, { from: 3, to: [4] }]
        })
        t.equal(load(elsewhere)['0th']![Make], first,
            `order ${order}, linked to another item: should load ${first}`)
    }
})

test('HEIF with two Exif items: stripExif() neutralizes both', t => {
    for (const order of ['AB', 'BA'] as const) {
        const heif = buildHeif({
            items: twoExifItems(order),
            primaryId: 1,
            cdsc: [{ from: 2, to: [1] }]
        })
        const stripped = stripExif(heif)
        t.equal(stripped.length, heif.length, 'should keep the length')
        t.deepEqual(load(stripped), EMPTY, 'load() should return empty IFDs')
        t.ok(contains(heif, 'Exif A') && contains(heif, 'Exif B'),
            'input should hold both Make values')
        t.ok(!contains(stripped, 'Exif A') && !contains(stripped, 'Exif B'),
            `order ${order}: both Exif items should be neutralized`)
    }
})

test('HEIF Exif payload shorter than 18 bytes is zero-filled', t => {
    // Too short to hold the empty EXIF block, and easy to find
    const payload = new Uint8Array([0, 0, 0, 0, 0x4d, 0x4d, 0, 42,
        0xee, 0xee, 0xee, 0xee])
    for (const lengths of [[12], [5, 7]]) {
        const heif = buildHeif({
            items: [
                IMAGE,
                {
                    id: 2,
                    type: 'Exif',
                    data: payload,
                    extentLengths: lengths
                }
            ],
            primaryId: 1,
            cdsc: [{ from: 2, to: [1] }]
        })
        const at = Buffer.from(heif).indexOf(payload)
        t.ok(at > 0, 'the payload should be in the input')

        const stripped = stripExif(heif)
        const expected = heif.slice()
        expected.fill(0, at, at + payload.length)
        t.equal(stripped.length, heif.length, 'should keep the length')
        t.deepEqual(stripped, expected,
            `extents ${lengths}: only the payload should change, to zeros`)
    }
})

test('HEIF with major brand avif and no mif1 brand is recognized', t => {
    const avif = build({ majorBrand: 'avif', compatibleBrands: ['avif'] })

    checkLoadAndStrip(t, avif, 'avif only')
})
