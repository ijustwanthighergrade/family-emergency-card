/**
 * 更新官方避難收容處所清單（src/data/shelters.json）。
 *
 *   npm run update:shelters                      從官方網址下載
 *   npm run update:shelters -- --from 檔案.csv   改讀已下載的檔案（下載日期取自檔案修改時間）
 *   加上 --report 資料夾                          另外產生官方資料問題清單（CSV），供回報用
 *
 * 只取需要的欄位；「管理人姓名」「管理人電話」不會寫進資料檔，原始 CSV 也不會留在專案裡。
 * 任何檢查不通過就中止，舊資料不變。
 */
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkPoint, countIssues, describeIssues, ISSUE, pack, readVillages } from './coords.mjs'
import { writeReport } from './report.mjs'
import { parseCsv } from './tables.mjs'
import { looksPersonal } from './update-air-raid.mjs'

export const DATASET_PAGE = 'https://data.gov.tw/dataset/73242'
const CSV_URL =
  'https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/ED6CF735-6C03-4573-A882-72C1BEC799CB/resource/54550E2F-4567-4C8F-BD2E-E54E9D0386B8/download'
const OUTPUT = fileURLToPath(new URL('../src/data/shelters.json', import.meta.url))
// 官方主機會拒絕沒有瀏覽器 User-Agent 的請求
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

const COL = { area: '縣市及鄉鎮市區', village: '村里', address: '避難收容處所地址', name: '避難收容處所名稱', hazards: '適用災害類別', lng: '經度', lat: '緯度' }
const PHONE_COL = '管理人電話'
const SERIAL_COL = '序號'

/** 順序即資料檔裡的位元順序，必須和 src/shelters.ts 的 HAZARDS 相同 */
export const HAZARDS = ['水災', '震災', '土石流', '海嘯', '核子事故', '坡地災害']
const COUNTIES = [
  '基隆市', '臺北市', '新北市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '臺中市', '彰化縣', '南投縣', '雲林縣',
  '嘉義市', '嘉義縣', '臺南市', '高雄市', '屏東縣', '宜蘭縣', '花蓮縣', '臺東縣', '澎湖縣', '金門縣', '連江縣',
]
/** 字數上限和 src/model.ts 的 TEXT_LIMITS 相同，超過就代表格式變了 */
const MAX = { name: 80, address: 150, village: 20 }

/**
 * @typedef {[name: string, address: string, village: string, hazards: number, lat: number, lng: number]} ShelterRow 座標是度 × 100000；lat 是 0 時沒有可用座標，lng 是原因（見 coords.mjs 的 ISSUE）
 * @typedef {{ downloadedOn: string, checkedOn: string, issues: import('./coords.mjs').Issues, source: string, count: number, hazards: string[], counties: Record<string, Record<string, ShelterRow[]>> }} ShelterFile
 */

/** 資料裡夾雜換行、全形空白與不可見字元；只整理空白，不改文字 */
const clean = (s) => s.replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim()
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * 轉成資料檔內容；不合理就丟出例外。
 * @param {string} csv
 * @param {string} downloadedOn YYYY-MM-DD
 * @param {number} previousCount 上一版筆數，用來察覺資料大量消失；沒有就填 0
 * @param {import('./coords.mjs').Villages} villages 官方村里界線，用來檢查座標
 * @param {{ checkedOn?: string, problems?: import('./report.mjs').Problem[] }} [options] checkedOn 是檢查座標的日期；有問題的場所會加進 problems
 * @returns {ShelterFile}
 */
export function buildShelters(csv, downloadedOn, previousCount, villages, { checkedOn = downloadedOn, problems = [] } = {}) {
  const fail = (msg) => {
    throw new Error(msg)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(downloadedOn)) fail(`下載日期不正確：${downloadedOn}`)
  if (csv.includes('\uFFFD')) fail('內容有無法辨識的字元，編碼可能不是 UTF-8。')
  const [header = [], ...rows] = parseCsv(csv)
  const names = header.map(clean)
  const missing = [...Object.values(COL), PHONE_COL, SERIAL_COL].filter((c) => !names.includes(c))
  if (missing.length) fail(`缺少欄位：${missing.join('、')}`)
  const at = (row, column) => clean(row[names.indexOf(column)])

  const minimum = Math.max(5000, Math.ceil(previousCount * 0.9))
  if (rows.length < minimum) fail(`只有 ${rows.length} 筆，少於下限 ${minimum} 筆。`)

  /** @type {Map<string, Map<string, ShelterRow[]>>} */
  const areas = new Map(COUNTIES.map((c) => [c, new Map()]))
  const seen = new Set()
  const phones = new Set()
  const blank = { town: 0, address: 0, hazards: 0 }
  let count = 0

  rows.forEach((row, i) => {
    const where = `第 ${i + 1} 筆`
    if (row.length !== header.length) fail(`${where}有 ${row.length} 欄，應為 ${header.length} 欄。`)
    const area = at(row, COL.area)
    const county = area.slice(0, 3)
    const town = area.slice(3)
    const towns = areas.get(county)
    if (!towns) return fail(`${where}的縣市不認得：${area}`)
    if (town && !/^\p{Script=Han}{1,4}[鄉鎮市區]$/u.test(town)) fail(`${where}的鄉鎮市區不認得：${area}`)
    const name = at(row, COL.name)
    const address = at(row, COL.address)
    const village = at(row, COL.village)
    if (!name) fail(`${where}沒有場所名稱。`)
    if (name.length > MAX.name || address.length > MAX.address || village.length > MAX.village) fail(`${where}的文字過長，欄位可能錯位。`)

    let mask = 0
    for (const h of at(row, COL.hazards).split(/[,、]/).map(clean).filter(Boolean)) {
      const bit = HAZARDS.indexOf(h)
      if (bit < 0) fail(`${where}有新的災害類別「${h}」，請先補上翻譯再更新。`)
      mask |= 1 << bit
    }
    if (!town) blank.town++
    if (!address) blank.address++
    if (!mask) blank.hazards++
    const phone = at(row, PHONE_COL)
    if (/^\d[\d-]{7,}$/.test(phone)) phones.add(phone)

    // 官方檔有完全相同的重複列，只留一筆；災害類別不同的照列
    const key = JSON.stringify([area, village, name, address, mask])
    if (seen.has(key)) return
    seen.add(key)
    /** @type {ShelterRow} */
    const cells = [at(row, COL.lat), at(row, COL.lng)]
    if (town && !villages[county]?.[town]) fail(`界線資料沒有${county}${town}，請先執行 node tools/update-villages.mjs。`)
    const checked = checkPoint(cells, villages, { county, town, village, address })
    if ((checked.issue !== null && checked.issue !== ISSUE.withheld) || checked.other) problems.push({ serial: at(row, SERIAL_COL), county, town, village, name: looksPersonal(name) ? '' : name, address, raw: cells.join(', '), ...checked })
    const entry = [name, address, village, mask, ...pack(checked)]
    towns.set(town, [...(towns.get(town) ?? []), entry])
    count++
  })

  const empty = COUNTIES.filter((c) => !areas.get(c)?.size)
  if (empty.length) fail(`這些縣市沒有任何資料：${empty.join('、')}`)
  const townCount = [...areas.values()].reduce((n, t) => n + t.size, 0)
  if (townCount < 350) fail(`只有 ${townCount} 個鄉鎮市區，資料可能不完整。`)
  for (const [label, n, limit] of [['鄉鎮市區', blank.town, 0.01], ['地址', blank.address, 0.01], ['災害類別', blank.hazards, 0.1]]) {
    if (n > rows.length * Number(limit)) fail(`${label}空白的有 ${n} 筆，超過容許範圍。`)
  }

  const located = [...areas.values()].flatMap((t) => [...t.values()].flat()).filter((e) => e[4]).length
  if (located < count * 0.9) fail(`只有 ${located} 筆有合理的座標（共 ${count} 筆）。`)

  const counties = Object.fromEntries(
    COUNTIES.map((c) => [
      c,
      Object.fromEntries(
        [...(areas.get(c) ?? [])]
          // 沒註明鄉鎮市區的放最後
          .sort(([a], [b]) => Number(!a) - Number(!b) || byCode(a, b))
          // 同村里排在一起，順序和遠近、安全無關
          .map(([town, list]) => [town, list.sort((a, b) => byCode(a[2], b[2]) || byCode(a[0], b[0]) || byCode(a[1], b[1]) || a[3] - b[3])]),
      ),
    ]),
  )
  const issues = countIssues(villages, rowsOf(counties))
  const file = { downloadedOn, checkedOn, issues, source: DATASET_PAGE, count, hazards: HAZARDS, counties }
  const text = JSON.stringify(file)
  if ([...phones].some((p) => text.includes(p))) fail('輸出內容出現管理人電話，已中止。')
  return file
}

/** @returns {{ county: string, town: string, address: string, lat: number, lng: number }[]} */
const rowsOf = (counties) =>
  Object.entries(counties).flatMap(([county, towns]) => Object.entries(towns).flatMap(([town, list]) => list.map(([, address, , , lat, lng]) => ({ county, town, address, lat, lng }))))

/** 一處一行，更新時的差異才看得懂 */
export function serialize(file) {
  const { counties, ...head } = file
  const body = Object.entries(counties).map(([county, towns]) => {
    const inner = Object.entries(towns).map(
      ([town, list]) => `${JSON.stringify(town)}:[\n${list.map((r) => JSON.stringify(r)).join(',\n')}\n]`,
    )
    return `${JSON.stringify(county)}:{\n${inner.join(',\n')}\n}`
  })
  return `${JSON.stringify(head).slice(0, -1)},"counties":{\n${body.join(',\n')}\n}}\n`
}

/** 台灣日期，不受執行環境時區影響 */
const taipeiDate = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(d)

/** @returns {Promise<{ bytes: Uint8Array, date: Date }>} */
async function readSource(from) {
  if (from) return { bytes: await readFile(from), date: (await stat(from)).mtime }
  const r = await fetch(CSV_URL, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`下載失敗：HTTP ${r.status}`)
  return { bytes: new Uint8Array(await r.arrayBuffer()), date: new Date() }
}

async function readPreviousCount(output) {
  let raw
  try {
    raw = await readFile(output, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return 0
    throw e
  }
  return JSON.parse(raw).count
}

/** @param {{ from?: string, output?: string, villages?: string, report?: string }} [options] */
export async function update({ from, output = OUTPUT, villages, report } = {}) {
  const previous = await readPreviousCount(output)
  const { bytes, date } = await readSource(from)
  const csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  /** @type {import('./report.mjs').Problem[]} */
  const problems = []
  const borders = await readVillages(villages)
  const checkedOn = taipeiDate(new Date())
  const file = buildShelters(csv, taipeiDate(date), previous, borders, { checkedOn, problems })
  if (report) await writeReport(report, '收容處所', 73242, problems, borders, checkedOn)
  // 先寫暫存檔再改名：中途失敗也不會留下半份資料
  const temp = `${output}.tmp`
  try {
    await writeFile(temp, serialize(file), 'utf8')
    await rename(temp, output)
  } finally {
    await rm(temp, { force: true })
  }
  const located = Object.values(file.counties).flatMap((t) => Object.values(t).flat()).filter((r) => r[4]).length
  return { count: file.count, located, previous, downloadedOn: file.downloadedOn, issues: file.issues }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--from')
  const from = i < 0 ? undefined : process.argv[i + 1]
  if (i >= 0 && !from) {
    console.error('--from 後面要接 CSV 檔案路徑。')
    process.exit(1)
  }
  const j = process.argv.indexOf('--report')
  const report = j < 0 ? undefined : process.argv[j + 1]
  if (j >= 0 && !report) {
    console.error('--report 後面要接資料夾路徑。')
    process.exit(1)
  }
  update({ from, report }).then(
    (r) => {
      console.log(describeIssues(r.issues))
      console.log(`已更新：${r.count} 筆（原本 ${r.previous} 筆），有座標 ${r.located} 筆，下載日期 ${r.downloadedOn}。請檢查 git diff 後再提交。`)
    },
    (e) => {
      console.error(`沒有更新，舊資料不變。原因：${e.message}`)
      process.exitCode = 1
    },
  )
}
