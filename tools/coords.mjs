import { readFile } from 'node:fs/promises'
import { isWithheld, otherArea } from '../src/area.mjs'

/**
 * 官方座標的整理與檢查，供兩支更新腳本共用。
 * 缺漏、格式不明、超出台灣或不在所屬鄉鎮市區的，都不用來排序，並記下原因，不猜正確位置。
 */
const inTaiwan = (lat, lng) => lat >= 21.8 && lat <= 26.5 && lng >= 118 && lng <= 122.3
const DMS = /(\d+)\s*°\s*(\d+)\s*['′]\s*([\d.]+)\s*["″]*\s*[NE]?/g

/**
 * 緯度與經度的範圍不重疊，所以用數值判斷哪個是哪個：有的縣市欄名標反，有的兩個合在一欄。
 * @param {string[]} cells @returns {[lat: number, lng: number] | null}
 */
export function parsePoint(cells) {
  const text = cells.join(' ').replace(DMS, (_, d, m, s) => String(Number(d) + Number(m) / 60 + Number(s) / 3600))
  const numbers = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
  if (numbers.length !== 2) return null
  const [lat, lng] = numbers[0] < numbers[1] ? numbers : [numbers[1], numbers[0]]
  return inTaiwan(lat, lng) ? [lat, lng] : null
}

/** 縣市 → 鄉鎮市區 → 村里 → 環；由 tools/update-villages.mjs 產生 @typedef {Record<string, Record<string, Record<string, number[][]>>>} Villages */

/** @returns {Promise<Villages>} */
export const readVillages = async (path = new URL('./villages.json', import.meta.url)) => JSON.parse(await readFile(path, 'utf8'))

/** 沒有可用座標的原因。資料檔把它存在經度的位置（緯度是 0）；必須和 src/nearby.ts 的 ISSUES 相同。 */
export const ISSUE = { missing: 0, malformed: 1, town: 2, village: 3, withheld: 4 }

/** 界線簡化過、官方定位也有誤差，超出鄉鎮市區這麼多公里以內仍算合理 */
export const TOWN_MARGIN_KM = 1
/** 村里界線會調整，場所也可能登記在隔壁里，所以放寬 */
export const VILLAGE_MARGIN_KM = 3

/**
 * 點到一塊範圍的距離（公里），在界線內是 0。用官方界線判斷，不從場所座標推估範圍：
 * 有的鄉鎮場所很少或過半座標都錯，用它們自己推估會把錯的當成對的。
 * @param {[lat: number, lng: number]} point
 * @param {number[][]} rings 見 tools/villages.json：每個環是 [緯度, 經度, 緯度, 經度…] × 10000
 */
export function kmOutside([lat, lng], rings) {
  const kx = 111.3 * Math.cos((lat * Math.PI) / 180)
  let inside = false
  let best = Infinity
  for (const r of rings) {
    // 以該點為原點的公里座標
    let [px, py] = [(r.at(-1) / 1e4 - lng) * kx, (r.at(-2) / 1e4 - lat) * 110.6]
    for (let i = 0; i < r.length; i += 2) {
      const [x, y] = [(r[i + 1] / 1e4 - lng) * kx, (r[i] / 1e4 - lat) * 110.6]
      if (y > 0 !== py > 0 && ((px - x) * -y) / (py - y) + x > 0) inside = !inside
      const [dx, dy] = [x - px, y - py]
      const u = Math.max(0, Math.min(1, dx || dy ? -(px * dx + py * dy) / (dx * dx + dy * dy) : 0))
      best = Math.min(best, Math.hypot(px + u * dx, py + u * dy))
      ;[px, py] = [x, y]
    }
  }
  return inside ? 0 : best
}

/** @type {WeakMap<Villages, Record<string, string[]>>} */
const names = new WeakMap()
/** @param {Villages} villages @returns {Record<string, string[]>} */
function townNames(villages) {
  const known = names.get(villages) ?? Object.fromEntries(Object.entries(villages).map(([c, t]) => [c, Object.keys(t)]))
  names.set(villages, known)
  return known
}

/** 落在哪些範圍內就算合理；null 是合理 @returns {{ issue: number, km: number } | null} */
function outside(point, county, town, village) {
  const towns = town ? [county[town]] : Object.values(county)
  const km = Math.min(...towns.flatMap((t) => Object.values(t).map((rings) => kmOutside(point, rings))))
  if (km > TOWN_MARGIN_KM) return { issue: ISSUE.town, km }
  const name = village.replaceAll('台', '臺')
  // 界線檔也有空白名稱（未編定村里），不能拿沒填村里的場所去比
  if (!town || !name || !Object.hasOwn(county[town], name)) return null
  const far = kmOutside(point, county[town][name])
  return far > VILLAGE_MARGIN_KM ? { issue: ISSUE.village, km: far } : null
}

/**
 * 地址在縣市、鄉鎮市區之後明白寫出的里（村），必須是同一區現有的；沒寫是空字串。
 * 「阿蓮里中正路」是里，「阿蓮里路」「阿蓮里一街」是路名。
 * @param {Villages} villages @param {{ county: string, town: string, address: string }} s
 */
function addressVillage(villages, { county, town, address }) {
  const text = address.replaceAll('台', '臺').replace(/^\d{3,6}\s*(?=\D)/, '')
  if (!town || !text.startsWith(county + town)) return ''
  const rest = text.slice((county + town).length)
  return Object.keys(villages[county][town]).find((v) => /[里村]$/.test(v) && rest.startsWith(v) && !/^[一二三四五六七八九十]*(?:[路街巷段]|大道)/.test(rest.slice(v.length))) ?? ''
}

/**
 * 檢查一筆官方座標。沒註明鄉鎮市區就看整個縣市；村里對不到（改名、缺字）就只看鄉鎮市區。
 * 清單所列地區或村里和地址不同時，符合其中一個就不算座標有誤。
 * @param {string[]} cells 官方的座標欄；沒有座標欄就是空陣列
 * @param {Villages} villages
 * @param {{ county: string, town: string, village: string, address: string }} s
 * @returns {{ point: [number, number] | null, issue: number | null, km: number | null, other: { county: string, town: string } | null }}
 *   point 是讀到的座標（有問題時也保留，供回報用）；issue 是 null 才能拿來排序
 */
export function checkPoint(cells, villages, s) {
  const names = townNames(villages)
  const other = otherArea(names, s)
  const none = (issue) => ({ point: null, issue, km: null, other })
  if (isWithheld(s.address)) return none(ISSUE.withheld)
  if (!/\d/.test(cells.join(''))) return none(ISSUE.missing)
  const point = parsePoint(cells)
  // 整數度的誤差有數十公里，就算剛好落在界線內也不能用
  if (!point || point.some(Number.isInteger)) return none(ISSUE.malformed)
  const problem = outside(point, villages[s.county], s.town, s.village)
  if (!problem || (other && !outside(point, villages[other.county], other.town, ''))) return { point, issue: null, km: null, other }
  if (problem.issue === ISSUE.village) {
    const stated = addressVillage(villages, s)
    if (stated && !outside(point, villages[s.county], s.town, stated)) return { point, issue: null, km: null, other }
  }
  return { point, ...problem, other }
}

/** 存成整數（度 × 100000，約 1 公尺），檔案較小；沒有可用座標就存 0 與原因 @returns {[number, number]} */
export const pack = ({ point, issue }) => (point && issue === null ? [Math.round(point[0] * 1e5), Math.round(point[1] * 1e5)] : [0, issue ?? ISSUE.missing])

/** @typedef {{ missing: number, malformed: number, town: number, village: number, withheld: number, area: number }} Issues 各類筆數；area 是清單所列地區和地址不同，可能和其他類重複 */

/** @param {Villages} villages @param {Iterable<{ county: string, town: string, address: string, lat: number, lng: number }>} rows @returns {Issues} */
export function countIssues(villages, rows) {
  const names = townNames(villages)
  const n = { missing: 0, malformed: 0, town: 0, village: 0, withheld: 0, area: 0 }
  const kinds = /** @type {(keyof typeof ISSUE)[]} */ (Object.keys(ISSUE))
  for (const r of rows) {
    if (!r.lat) n[kinds[r.lng]]++
    if (otherArea(names, r)) n.area++
  }
  return n
}

/** @param {Issues} n */
export const describeIssues = (n) =>
  `沒有座標 ${n.missing}、不完整或超出台灣 ${n.malformed}、不在鄉鎮市區內 ${n.town}、離村里較遠 ${n.village}、不公開 ${n.withheld}；地區和地址不同 ${n.area}`
