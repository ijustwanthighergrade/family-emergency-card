/**
 * 把官方檔案讀成「列 × 欄」的文字表格。只供更新腳本使用，不會進到網站。
 *
 * ODS 與 XLSX 都是 ZIP 裡的 XML；這裡只讀出儲存格文字，所以用 Node 內建的 zlib 就夠，不加依賴。
 * 檔案是不可信的外部資料：只在記憶體裡解壓縮、限制大小，不寫出任何檔案。
 */
import { inflateRawSync } from 'node:zlib'

const MAX_UNZIPPED = 200 * 1024 * 1024
const MAX_COLUMNS = 100

/** @param {string} text @returns {string[][]} */
export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const s = text.replace(/^\uFEFF+/, '')
  const endRow = () => {
    row.push(cell)
    if (row.length > 1 || cell.trim()) rows.push(row)
    row = []
    cell = ''
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') cell += s[++i]
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n') endRow()
    else if (c !== '\r') cell += c
  }
  if (quoted) throw new Error('CSV 不完整：引號沒有結束，可能下載中斷。')
  if (cell || row.length) endRow()
  return rows
}

/** 從 ZIP 取出一個檔案的文字；沒有這個檔案時回傳 null。 @param {Uint8Array} bytes @param {string} name */
export function unzipText(bytes, name) {
  const [out] = Object.values(unzip(bytes, (n) => n === name))
  return out ? new TextDecoder('utf-8', { fatal: true }).decode(out) : null
}

/** 只解開需要的檔案 @param {Uint8Array} bytes @param {(name: string) => boolean} wanted @returns {Record<string, Buffer>} */
export function unzip(bytes, wanted) {
  /** @type {Record<string, Buffer>} */
  const files = {}
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0 || end + 22 > b.length) throw new Error('不是完整的 ODS／XLSX／ZIP 檔案，可能下載中斷。')
  let at = b.readUInt32LE(end + 16)
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    if (b.readUInt32LE(at) !== 0x02014b50) throw new Error('ODS／XLSX 的目錄損壞。')
    const [method, size] = [b.readUInt16LE(at + 10), b.readUInt32LE(at + 20)]
    const [nameLength, extra, comment] = [b.readUInt16LE(at + 28), b.readUInt16LE(at + 30), b.readUInt16LE(at + 32)]
    const name = b.toString('utf8', at + 46, at + 46 + nameLength)
    if (wanted(name)) {
      const local = b.readUInt32LE(at + 42)
      const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28)
      const raw = b.subarray(start, start + size)
      if (method !== 0 && method !== 8) throw new Error(`ODS／XLSX 用了不支援的壓縮方式 ${method}。`)
      files[name] = method === 8 ? inflateRawSync(raw, { maxOutputLength: MAX_UNZIPPED }) : raw
    }
    at += 46 + nameLength + extra + comment
  }
  return files
}

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
const decode = (s) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? all),
  )
const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
/** 去掉列尾的空白欄，整列空白就略過 */
const finish = (rows) =>
  rows.map((r) => r.slice(0, r.findLastIndex((c) => c.trim()) + 1)).filter((r) => r.length)

/** 第一張工作表 @param {Uint8Array} bytes @returns {string[][]} */
export function parseOds(bytes) {
  const xml = unzipText(bytes, 'content.xml')
  const table = xml && /<table:table\s[\s\S]*?<\/table:table>/.exec(xml)?.[0]
  if (!table) throw new Error('ODS 裡沒有工作表。')
  const rows = []
  for (const [, body] of table.matchAll(/<table:table-row\b(?:[^>]*[^/>])?>([\s\S]*?)<\/table:table-row>/g)) {
    const row = []
    for (const [, tag, inner = ''] of body.matchAll(
      /<table:(?:covered-)?table-cell\b((?:[^>]*[^/>])?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g,
    )) {
      const text = [...inner.replace(/<office:annotation\b[\s\S]*?<\/office:annotation>/g, '').matchAll(/<text:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:p>)/g)]
        .map((m) => decode((m[1] ?? '').replace(/<text:(?:s|tab|line-break)\b[^>]*>/g, ' ').replace(/<[^>]*>/g, '')))
        .join(' ')
      const repeat = Math.min(Number(attribute(tag, 'table:number-columns-repeated') ?? 1), MAX_COLUMNS - row.length)
      for (let i = 0; i < repeat; i++) row.push(text)
    }
    rows.push(row)
  }
  return finish(rows)
}

/** 第一張工作表 @param {Uint8Array} bytes @returns {string[][]} */
export function parseXlsx(bytes) {
  const texts = (xml) =>
    [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('')
  const shared = [...(unzipText(bytes, 'xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => texts(m[1] ?? ''))
  const sheet = unzipText(bytes, 'xl/worksheets/sheet1.xml')
  if (!sheet) throw new Error('XLSX 裡沒有工作表。')
  const rows = []
  for (const [, body] of sheet.matchAll(/<row\b(?:[^>]*[^/>])?>([\s\S]*?)<\/row>/g)) {
    const row = []
    for (const [, tag, inner = ''] of body.matchAll(/<c\b((?:[^>]*[^/>])?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const letters = /^[A-Z]+/.exec(attribute(tag, 'r') ?? '')?.[0]
      const column = letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : row.length
      if (column >= MAX_COLUMNS) continue
      const value = decode(/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '')
      const type = attribute(tag, 't')
      while (row.length < column) row.push('')
      row[column] = type === 's' ? (shared[Number(value)] ?? '') : type === 'inlineStr' ? texts(inner) : value
    }
    rows.push(row)
  }
  return finish(rows)
}
