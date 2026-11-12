/**
 * Test-only builder for small HEIF buffers. Assembles `ftyp`, then `meta`
 * (`hdlr`, `pitm`, `iinf`, `iloc`, and optionally `idat` and `iref`),
 * then `mdat`, with options for box versions, iloc field widths, box
 * order, size encoding and deliberate corruption.
 */
import { dump, type Exif } from '../src/index.js'

export interface HeifItem {
    id:number;
    /** Four-character item type, for example 'Exif' or 'hvc1' */
    type:string;
    data:Uint8Array;
    /**
     * 0 stores the data in `mdat`, 1 in `idat`. 2 is written to `iloc`
     * as is, with the data stored in `mdat`.
     */
    constructionMethod?:0|1|2;
    /** Split the data into extents of these lengths (default: one) */
    extentLengths?:number[];
    /** Added to every extent offset written to `iloc` */
    offsetShift?:number;
    /** Extent lengths written to `iloc` in place of the real ones */
    writtenLengths?:number[];
    /** `iloc` data reference index (default 0, this file) */
    dataReferenceIndex?:number;
}

export type FieldSize = 0|4|8

export interface HeifOptions {
    items:HeifItem[];
    majorBrand?:string;
    compatibleBrands?:string[];
    /** Primary item ID for `pitm`; no `pitm` box if null */
    primaryId?:number|null;
    /** `cdsc` references: from item -> to items */
    cdsc?:{ from:number, to:number[] }[];

    pitmVersion?:0|1;
    irefVersion?:0|1;
    iinfVersion?:0|1;
    infeVersion?:2|3;
    ilocVersion?:0|1|2;
    offsetSize?:FieldSize;
    lengthSize?:FieldSize;
    baseOffsetSize?:FieldSize;
    /** Only written for iloc versions 1 and 2 */
    indexSize?:FieldSize;

    /** Put `meta` after `mdat` */
    metaAfterMdat?:boolean;
    /** Top-level box types to write with a 64-bit `largesize` */
    largesize?:string[];
    /** Write the last top-level box with size 0 (to end of file) */
    lastBoxSizeZero?:boolean;

    /** Override the entry count written to `iinf` */
    iinfEntryCount?:number;
    /** Override the item count written to `iloc` */
    ilocItemCount?:number;
    /** Leave out top-level or `meta` child boxes, by type */
    omit?:string[];
}

const enc = new TextEncoder()

function bytes (...parts:(Uint8Array|number[])[]):Uint8Array {
    const total = parts.reduce((n, p) => n + p.length, 0)
    const out = new Uint8Array(total)
    let pos = 0
    for (const p of parts) {
        out.set(p, pos)
        pos += p.length
    }
    return out
}

/** Big-endian unsigned integer of `size` bytes */
export function uint (value:number, size:number):number[] {
    const out:number[] = []
    let v = value
    for (let i = 0; i < size; i++) {
        out.unshift(v % 256)
        v = Math.floor(v / 256)
    }
    return out
}

function fourcc (s:string):number[] {
    if (s.length !== 4) throw new Error('fourcc must be 4 chars: ' + s)
    return Array.from(enc.encode(s))
}

export function box (
    type:string,
    payload:Uint8Array,
    opts:{ largesize?:boolean, sizeZero?:boolean } = {}
):Uint8Array {
    if (opts.sizeZero) {
        return bytes(uint(0, 4), fourcc(type), payload)
    }
    if (opts.largesize) {
        return bytes(
            uint(1, 4),
            fourcc(type),
            uint(16 + payload.length, 8),
            payload
        )
    }
    return bytes(uint(8 + payload.length, 4), fourcc(type), payload)
}

export function fullBox (
    type:string,
    version:number,
    payload:Uint8Array,
    flags = 0
):Uint8Array {
    return box(type, bytes([version], uint(flags, 3), payload))
}

/**
 * An Exif item payload: `exif_tiff_header_offset`, the prefix, then the
 * TIFF bytes for `exifDict`.
 */
export function exifPayload (
    exifDict:Partial<Exif>,
    prefix:Uint8Array = enc.encode('Exif\0\0')
):Uint8Array {
    // dump() returns 'Exif\0\0' followed by the TIFF bytes
    const tiff = dump(exifDict as Exif).subarray(6)
    return bytes(uint(prefix.length, 4), prefix, tiff)
}

/**
 * A minimal HEIF: one `hvc1` image item (ID 1, primary) and one Exif
 * item (ID 2) linked to it by `cdsc`.
 */
export function simpleItems (exif:Uint8Array):HeifItem[] {
    return [
        { id: 1, type: 'hvc1', data: new Uint8Array(32).fill(0xab) },
        { id: 2, type: 'Exif', data: exif }
    ]
}

export function buildHeif (opts:HeifOptions):Uint8Array {
    const items = opts.items
    const omit = opts.omit ?? []
    const offsetSize = opts.offsetSize ?? 4
    const lengthSize = opts.lengthSize ?? 4
    const baseOffsetSize = opts.baseOffsetSize ?? 0
    const ilocVersion = opts.ilocVersion ?? 1
    const indexSize = ilocVersion === 0 ? 0 : (opts.indexSize ?? 0)

    const inIdat = (item:HeifItem) => item.constructionMethod === 1
    const mdatItems = items.filter(i => !inIdat(i))
    const idatItems = items.filter(inIdat)
    const mdatData = bytes(...mdatItems.map(i => i.data))
    const idatData = bytes(...idatItems.map(i => i.data))

    const ftyp = box('ftyp', bytes(
        fourcc(opts.majorBrand ?? 'heic'),
        uint(0, 4),
        ...(opts.compatibleBrands ?? ['mif1', 'heic']).map(fourcc)
    ))

    // Offsets of each item's data within mdat's or idat's payload
    const relOffsets = new Map<number, number>()
    let pos = 0
    for (const item of mdatItems) {
        relOffsets.set(item.id, pos)
        pos += item.data.length
    }
    pos = 0
    for (const item of idatItems) {
        relOffsets.set(item.id, pos)
        pos += item.data.length
    }

    const largesize = opts.largesize ?? []
    const mdatHeader = largesize.includes('mdat') ? 16 : 8

    const buildMeta = (mdatDataStart:number):Uint8Array => {
        const children:Uint8Array[] = []

        children.push(fullBox('hdlr', 0, bytes(
            uint(0, 4),
            fourcc('pict'),
            uint(0, 12),
            [0]
        )))

        if (opts.primaryId !== null) {
            const v = opts.pitmVersion ?? 0
            const id = opts.primaryId ?? items[0].id
            children.push(fullBox('pitm', v, bytes(uint(id, v === 0 ? 2 : 4))))
        }

        const iinfVersion = opts.iinfVersion ?? 0
        const infeVersion = opts.infeVersion ?? 2
        const infes = items.map(item => fullBox('infe', infeVersion, bytes(
            uint(item.id, infeVersion === 2 ? 2 : 4),
            uint(0, 2),  // protection index
            fourcc(item.type),
            [0]  // empty item name
        )))
        children.push(fullBox('iinf', iinfVersion, bytes(
            uint(
                opts.iinfEntryCount ?? items.length,
                iinfVersion === 0 ? 2 : 4
            ),
            ...infes
        )))

        const ilocEntries = items.map(item => {
            const lengths = item.extentLengths ?? [item.data.length]
            const total = lengths.reduce((n, l) => n + l, 0)
            if (total !== item.data.length) {
                throw new Error('extent lengths must add up to data length')
            }
            const dataStart = inIdat(item) ? 0 : mdatDataStart
            const absolute = dataStart + relOffsets.get(item.id)! +
                (item.offsetShift ?? 0)
            // With a base offset field, store the item start there and
            // make extent offsets relative to it
            const base = baseOffsetSize > 0 ? absolute : 0
            let extentOffset = absolute - base
            const extents = lengths.map((length, i) => {
                const written = item.writtenLengths?.[i] ?? length
                const e = bytes(
                    uint(1, indexSize),
                    uint(extentOffset, offsetSize),
                    uint(written, lengthSize)
                )
                extentOffset += length
                return e
            })
            return bytes(
                uint(item.id, ilocVersion === 2 ? 4 : 2),
                ilocVersion === 0 ?
                    [] :
                    uint(item.constructionMethod ?? 0, 2),
                uint(item.dataReferenceIndex ?? 0, 2),
                uint(base, baseOffsetSize),
                uint(lengths.length, 2),
                ...extents
            )
        })
        children.push(fullBox('iloc', ilocVersion, bytes(
            [(offsetSize << 4) | lengthSize, (baseOffsetSize << 4) | indexSize],
            uint(
                opts.ilocItemCount ?? items.length,
                ilocVersion === 2 ? 4 : 2
            ),
            ...ilocEntries
        )))

        if (idatItems.length > 0) children.push(box('idat', idatData))

        if (opts.cdsc && opts.cdsc.length > 0) {
            const v = opts.irefVersion ?? 0
            const idSize = v === 0 ? 2 : 4
            children.push(fullBox('iref', v, bytes(...opts.cdsc.map(ref => {
                return box('cdsc', bytes(
                    uint(ref.from, idSize),
                    uint(ref.to.length, 2),
                    ...ref.to.map(id => uint(id, idSize))
                ))
            }))))
        }

        const kept = children.filter(c => {
            const type = String.fromCharCode(c[4], c[5], c[6], c[7])
            return !omit.includes(type)
        })
        return bytes([0], uint(0, 3), ...kept)
    }

    const order = opts.metaAfterMdat ? ['mdat', 'meta'] : ['meta', 'mdat']
    const lastType = order[order.length - 1]
    const wrap = (type:string, payload:Uint8Array) => box(type, payload, {
        largesize: largesize.includes(type),
        sizeZero: opts.lastBoxSizeZero && type === lastType
    })

    // The meta size does not depend on the offset values, so lay it out
    // once to find where mdat's data starts, then build it for real.
    const metaSize = wrap('meta', buildMeta(0)).length
    let mdatDataStart = ftyp.length + mdatHeader
    if (!opts.metaAfterMdat) mdatDataStart += metaSize

    const top:Record<string, Uint8Array> = {
        meta: wrap('meta', buildMeta(mdatDataStart)),
        mdat: wrap('mdat', mdatData)
    }
    return bytes(
        ftyp,
        ...order.filter(t => !omit.includes(t)).map(t => top[t])
    )
}
