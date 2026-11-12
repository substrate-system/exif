/**
 * Internal reader for HEIF-family containers (HEIC, AVIF). Walks the ISO
 * base media file format box structure to find `Exif` items. Not part of
 * the public API.
 *
 * Every size, offset and count read from the file is checked against the
 * bytes available before use. Malformed input throws.
 */
import { concat } from './binary-utils'
import { HEIF_BRANDS } from './util'

interface Box {
    type:string;
    version:number;
    /** First byte after the box header (and after version/flags) */
    start:number;
    end:number;
}

export interface Extent {
    offset:number;
    length:number;
}

export interface ExifItem {
    id:number;
    extents:Extent[];
}

function fail (msg:string):never {
    throw new Error('Invalid HEIF data: ' + msg)
}

/**
 * Bounded big-endian reader over `data[pos, end)`.
 */
class Cursor {
    data:Uint8Array
    pos:number
    end:number

    constructor (data:Uint8Array, pos:number, end:number) {
        this.data = data
        this.pos = pos
        this.end = end
    }

    remaining ():number {
        return this.end - this.pos
    }

    need (n:number):void {
        if (n > this.remaining()) fail('truncated box')
    }

    uint (size:number):number {
        if (size !== 0 && size !== 2 && size !== 4 && size !== 8) {
            fail('unsupported field size ' + size)
        }
        this.need(size)
        let value = 0
        for (let i = 0; i < size; i++) {
            value = value * 256 + this.data[this.pos + i]
        }
        this.pos += size
        if (!Number.isSafeInteger(value)) fail('value too large')
        return value
    }

    u8 ():number {
        this.need(1)
        return this.data[this.pos++]
    }

    u16 ():number { return this.uint(2) }
    u32 ():number { return this.uint(4) }

    fourcc ():string {
        this.need(4)
        const d = this.data
        const p = this.pos
        this.pos += 4
        return String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3])
    }
}

const FULL_BOXES = ['meta', 'pitm', 'iinf', 'infe', 'iloc', 'iref']

/**
 * Read the sibling boxes in `data[start, end)`.
 */
function readBoxes (data:Uint8Array, start:number, end:number):Box[] {
    const boxes:Box[] = []
    let pos = start
    while (pos < end) {
        const c = new Cursor(data, pos, end)
        let size = c.u32()
        const type = c.fourcc()
        if (size === 1) {
            size = c.uint(8)
        } else if (size === 0) {
            size = end - pos
        }
        const boxEnd = pos + size
        if (size < c.pos - pos || boxEnd > end) {
            fail(`bad size for '${type}' box`)
        }
        c.end = boxEnd
        let version = 0
        if (FULL_BOXES.includes(type)) {
            version = c.u8()
            c.need(3)  // flags
            c.pos += 3
        }
        boxes.push({ type, version, start: c.pos, end: boxEnd })
        pos = boxEnd
    }
    return boxes
}

function find (boxes:Box[], type:string):Box|undefined {
    return boxes.find(b => b.type === type)
}

/**
 * Does the buffer begin with an `ftyp` box naming a HEIF still-image brand?
 */
export function isHeif (data:Uint8Array):boolean {
    if (data.length < 16) return false
    const c = new Cursor(data, 0, data.length)
    const size = c.u32()
    if (c.fourcc() !== 'ftyp') return false
    if (size < 16 || size > data.length) return false
    c.end = size
    const major = c.fourcc()
    c.u32()  // minor version
    const brands = [major]
    while (c.remaining() >= 4) brands.push(c.fourcc())
    return brands.some(b => HEIF_BRANDS.includes(b))
}

/**
 * Find every `Exif` item and its absolute byte extents. `primary` is the
 * Exif item linked to the primary image by a `cdsc` reference, or the
 * first Exif item when none is linked that way.
 */
export function findExifItems (data:Uint8Array):{
    items:ExifItem[];
    primary:ExifItem|null;
} {
    const meta = find(readBoxes(data, 0, data.length), 'meta')
    if (!meta) fail("no 'meta' box")
    const children = readBoxes(data, meta.start, meta.end)

    const exifIds = readExifIds(data, children)
    const locations = readLocations(data, children, exifIds)
    const items:ExifItem[] = exifIds.map(id => {
        const extents = locations.get(id)
        if (!extents) fail(`no location for Exif item ${id}`)
        return { id, extents }
    })

    const linked = readPrimaryLinked(data, children)
    const primary = items.find(item => linked.includes(item.id)) ??
        items[0] ??
        null

    return { items, primary }
}

/**
 * Return the TIFF bytes of the primary Exif item, or null if the file has
 * no Exif item. The TIFF bytes may not start with a byte-order mark if
 * the payload is not a valid EXIF block.
 */
export function readHeifExif (data:Uint8Array):Uint8Array|null {
    const { primary } = findExifItems(data)
    if (!primary) return null

    const payload = concat(...primary.extents.map(e => {
        return data.subarray(e.offset, e.offset + e.length)
    }))
    const c = new Cursor(payload, 0, payload.length)
    const tiffStart = 4 + c.u32()  // exif_tiff_header_offset
    if (tiffStart > payload.length) return null
    return payload.subarray(tiffStart)
}

/**
 * IDs of items whose type is `Exif`, from `iinf`.
 */
function readExifIds (data:Uint8Array, metaChildren:Box[]):number[] {
    const iinf = find(metaChildren, 'iinf')
    if (!iinf) fail("no 'iinf' box")
    if (iinf.version > 1) fail('unsupported iinf version ' + iinf.version)
    const c = new Cursor(data, iinf.start, iinf.end)
    // Entries are read as boxes, but a count that implies more bytes
    // than remain means the box is corrupt. Each entry is at least a
    // FullBox header (12 bytes).
    const entryCount = c.uint(iinf.version === 0 ? 2 : 4)
    if (entryCount * 12 > c.remaining()) fail('iinf entry count too big')

    const ids:number[] = []
    for (const infe of readBoxes(data, c.pos, iinf.end)) {
        if (infe.type !== 'infe') continue
        if (infe.version !== 2 && infe.version !== 3) {
            fail('unsupported infe version ' + infe.version)
        }
        const e = new Cursor(data, infe.start, infe.end)
        const id = e.uint(infe.version === 2 ? 2 : 4)
        e.u16()  // protection index
        if (e.fourcc() === 'Exif') ids.push(id)
    }
    return ids
}

/**
 * Absolute extents, from `iloc`, for each of the wanted items.
 */
function readLocations (
    data:Uint8Array,
    metaChildren:Box[],
    wanted:number[]
):Map<number, Extent[]> {
    const found = new Map<number, Extent[]>()
    if (wanted.length === 0) return found

    const iloc = find(metaChildren, 'iloc')
    if (!iloc) fail("no 'iloc' box")
    const version = iloc.version
    if (version > 2) fail('unsupported iloc version ' + version)
    const c = new Cursor(data, iloc.start, iloc.end)

    const sizes = c.u16()
    const offsetSize = (sizes >> 12) & 0xf
    const lengthSize = (sizes >> 8) & 0xf
    const baseOffsetSize = (sizes >> 4) & 0xf
    // In version 0 the low nibble is reserved
    const indexSize = version === 0 ? 0 : sizes & 0xf
    const idSize = version === 2 ? 4 : 2
    const methodSize = version === 0 ? 0 : 2
    const itemCount = c.uint(idSize)

    // Smallest possible item: id, method, data ref, base, extent count
    const minItem = idSize + methodSize + 2 + baseOffsetSize + 2
    if (itemCount * minItem > c.remaining()) fail('iloc item count too big')
    const extentSize = indexSize + offsetSize + lengthSize

    for (let i = 0; i < itemCount; i++) {
        const id = c.uint(idSize)
        const method = c.uint(methodSize) & 0xf
        const dataRef = c.u16()
        const base = c.uint(baseOffsetSize)
        const extentCount = c.u16()
        if (extentCount * extentSize > c.remaining()) {
            fail('iloc extent count too big')
        }

        const extents:Extent[] = []
        for (let j = 0; j < extentCount; j++) {
            c.uint(indexSize)
            const offset = base + c.uint(offsetSize)
            const length = c.uint(lengthSize)
            extents.push({ offset, length })
        }

        if (!wanted.includes(id)) continue
        // Nonzero means the data is in another file, so these offsets
        // do not apply to this one
        if (dataRef !== 0) {
            fail(`Exif item ${id} is in an external data reference`)
        }
        found.set(id, toAbsolute(id, method, extents, data, metaChildren))
    }
    return found
}

/**
 * Turn an item's extents into absolute file ranges, checking that each
 * lies inside the file (construction method 0) or inside `idat`
 * (construction method 1).
 */
function toAbsolute (
    id:number,
    method:number,
    extents:Extent[],
    data:Uint8Array,
    metaChildren:Box[]
):Extent[] {
    let start = 0
    let end = data.length
    let where = 'the file'
    if (method === 1) {
        const idat = find(metaChildren, 'idat')
        if (!idat) fail("no 'idat' box")
        start = idat.start
        end = idat.end
        where = 'idat'
    } else if (method !== 0) {
        fail('unsupported construction method ' + method)
    }

    return extents.map(e => {
        // A zero length (or a length field of size 0) means "to the end
        // of the source"; that could span image data, so refuse it
        if (e.length === 0) {
            fail(`Exif item ${id} has an extent of unspecified length`)
        }
        const offset = start + e.offset
        if (offset + e.length > end) {
            fail(`Exif item ${id} extent is outside ${where}`)
        }
        return { offset, length: e.length }
    })
}

/**
 * IDs of items that a `cdsc` reference links to the primary item.
 */
function readPrimaryLinked (data:Uint8Array, metaChildren:Box[]):number[] {
    const pitm = find(metaChildren, 'pitm')
    const iref = find(metaChildren, 'iref')
    if (!pitm || !iref) return []

    const idSize = pitm.version === 0 ? 2 : 4
    const primaryId = new Cursor(data, pitm.start, pitm.end).uint(idSize)

    const refIdSize = iref.version === 0 ? 2 : 4
    const linked:number[] = []
    for (const ref of readBoxes(data, iref.start, iref.end)) {
        if (ref.type !== 'cdsc') continue
        const c = new Cursor(data, ref.start, ref.end)
        const from = c.uint(refIdSize)
        const count = c.u16()
        if (count * refIdSize > c.remaining()) fail('iref count too big')
        for (let i = 0; i < count; i++) {
            if (c.uint(refIdSize) === primaryId) linked.push(from)
        }
    }
    return linked
}
