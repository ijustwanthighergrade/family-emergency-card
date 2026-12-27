/**
 * 產生村里界線（tools/villages.json），供兩支更新腳本檢查官方座標；同時產生鄉鎮市區名稱（src/data/towns.json）。
 *行政區很少變動，需要時才執行。
 *   node tools/update-villages.mjs
 *
 * 來源：內政部國土測繪中心「村里界圖(TWD97經緯度)」，政府資料開放平臺資料集 7438，授權條款第 1 版。
 * 界線簡化到約 200 公尺誤差，只用來找出明顯錯誤的座標，不能當地圖用。
 */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { unzip } from './tables.mjs'

const OUTPUT = fileURLToPath(new URL('./villages.json', import.meta.url))
const TOWNS = fileURLToPath(new URL('../src/data/towns.json', import.meta.url))
const SOURCE = fileURLToPath(new URL('../src/data/boundaries.json', import.meta.url))
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
/** 度，約 200 公尺 */
const TOLERANCE = 0.002

/** dBase 的文字欄位 @param {Buffer} b @returns {Record<string, string>[]} */
function readDbf(b) {
  const [count, start, size] = [b.readUInt32LE(4), b.readUInt16LE(8), b.readUInt16LE(10)]
  const fields = []
  for (let p = 32, at = 1; b[p] !== 0x0d; p += 32) {
    fields.push({ name: b.toString('latin1', p, p + 11).replace(/\0.*$/, ''), at, length: b[p + 16] })
    at += b[p + 16]
  }
  return Array.from({ length: count }, (_, i) =>
    Object.fromEntries(fields.map((f) => [f.name, b.toString('utf8', start + i * size + f.at, start + i * size + f.at + f.length).trim()])),
  )
}

/** 每筆多邊形的所有環，點是 [經度, 緯度] @param {Buffer} b @returns {[number, number][][][]} */
function readShp(b) {
  const shapes = []
  for (let p = 100; p < b.length; ) {
    const end = p + 8 + b.readInt32BE(p + 4) * 2
    if (b.readInt32LE(p + 8) % 10 !== 5) throw new Error('界線檔不是多邊形。')
    const [parts, points] = [b.readInt32LE(p + 44), b.readInt32LE(p + 48)]
    const starts = Array.from({ length: parts }, (_, i) => b.readInt32LE(p + 52 + i * 4))
    const base = p + 52 + parts * 4
    shapes.push(starts.map((s, i) => Array.from({ length: (starts[i + 1] ?? points) - s }, (_, k) => /** @type {[number, number]} */ ([b.readDoubleLE(base + (s + k) * 16), b.readDoubleLE(base + (s + k) * 16 + 8)]))))
    p = end
  }
  return shapes
}

/** Douglas–Peucker 簡化；用迴圈而不遞迴，海岸線的點很多 */
function simplify(ring) {
  const keep = new Set([0, ring.length - 1])
  const stack = [[0, ring.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [[ax, ay], [bx, by]] = [ring[a], ring[b]]
    const [dx, dy] = [bx - ax, by - ay]
    let [far, max] = [0, TOLERANCE]
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i]
      const u = Math.max(0, Math.min(1, dx || dy ? ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy) : 0))
      const d = Math.hypot(px - ax - u * dx, py - ay - u * dy)
      if (d > max) [far, max] = [i, d]
    }
    if (far) {
      keep.add(far)
      stack.push([a, far], [far, b])
    }
  }
  return [...keep].sort((x, y) => x - y).map((i) => ring[i])
}

const api = await (await fetch('https://data.gov.tw/api/v2/rest/dataset/7438', { headers: HEADERS })).json()
const { license, distribution, title, modifiedDate } = api.result
if (String(license) !== '1') throw new Error('授權方式改變，請先確認。')
const url = new URL(distribution.find((d) => d.resourceFormat === 'SHP').resourceDownloadUrl)
if (url.protocol !== 'https:' || url.hostname !== 'www.tgos.tw') throw new Error(`下載主機改為 ${url.origin}，請先確認。`)
const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(120_000) })
if (!r.ok) throw new Error(`下載失敗：HTTP ${r.status}`)
// 屏東縣瑪家鄉三和村（飛地）放在另一個檔案
const files = unzip(new Uint8Array(await r.arrayBuffer()), (n) => /^(VILLAGE_NLSC_\d+|Village_Sanhe)\.(shp|dbf)$/.test(n))
const read = (prefix) => {
  const pick = (ext) => Object.entries(files).find(([n]) => n.startsWith(prefix) && n.endsWith(ext))[1]
  return { rows: readDbf(pick('.dbf')), shapes: readShp(pick('.shp')) }
}
const [main, sanhe] = [read('VILLAGE_NLSC_'), read('Village_Sanhe')]
const [rows, shapes] = [[...main.rows, ...sanhe.rows], [...main.shapes, ...sanhe.shapes]]
if (sanhe.rows.some((x) => x.VILLNAME !== '三和村')) throw new Error('三和村的檔案格式改變。')
if (rows.length !== shapes.length || rows.length < 7700) throw new Error(`應有約 7,900 個村里，讀到 ${rows.length}／${shapes.length} 個。`)

const counties = {}
rows.forEach(({ COUNTYNAME: c, TOWNNAME: t, VILLNAME: v }, i) => {
  const rings = shapes[i].map(simplify).filter((x) => x.length > 3)
  // 小到簡化後消失的，保留最大一塊的原形
  const kept = rings.length ? rings : [shapes[i].reduce((a, b) => (b.length > a.length ? b : a))]
  // 未編定村里的地方名稱是空白，仍算在鄉鎮市區範圍內
  ;(((counties[c] ??= {})[t] ??= {})[v] ??= []).push(...kept.map((ring) => ring.flatMap(([lng, lat]) => [Math.round(lat * 1e4), Math.round(lng * 1e4)])))
})
const towns = Object.values(counties).reduce((n, c) => n + Object.keys(c).length, 0)
if (Object.keys(counties).length !== 22 || towns !== 368) throw new Error(`應有 22 縣市、368 個鄉鎮市區，讀到 ${Object.keys(counties).length}、${towns} 個。`)
const body = Object.entries(counties).map(([c, x]) => `${JSON.stringify(c)}:{\n${Object.entries(x).map(([t, y]) => `${JSON.stringify(t)}:${JSON.stringify(y)}`).join(',\n')}\n}`)
await writeFile(OUTPUT, `{\n${body.join(',\n')}\n}\n`, 'utf8')
// 網站只需要名稱，用來判斷地址寫的是哪個鄉鎮市區
await writeFile(TOWNS, `${JSON.stringify(Object.fromEntries(Object.entries(counties).map(([c, x]) => [c, Object.keys(x)])))}\n`, 'utf8')
// 網站上顯示的出處。官方沒有標示資料日期，只知道頁面何時更新
const downloadedOn = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
const source = { title, agency: '內政部國土測繪中心', dataset: 7438, date: modifiedDate.slice(0, 10), basis: 'page', downloadedOn }
await writeFile(SOURCE, `${JSON.stringify(source, null, 2)}\n`, 'utf8')
console.log(`已更新 ${rows.length} 個村里。請檢查 git diff 後再提交。`)
