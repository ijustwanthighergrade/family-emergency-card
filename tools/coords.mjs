import { readFile } from 'node:fs/promises'

/**
 * 官方座標的整理與檢查，供兩支更新腳本共用。
 * 缺漏、格式不明、超出台灣或不在所屬鄉鎮市區的，一律當成沒有座標，不猜。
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

/** @param {string[]} rejected */
export function reportRejected(rejected) {
  console.log(`座標不在所屬鄉鎮市區或村里，當成沒有座標的有 ${rejected.length} 筆，前 20 筆：`)
  for (const x of rejected.slice(0, 20)) console.log(`  ${x}`)
}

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

/**
 * 座標是否落在所屬鄉鎮市區與村里。沒註明鄉鎮市區就看整個縣市；村里對不到（改名、缺字）就只看鄉鎮市區。
 * @param {[number, number] | null} point
 * @param {Villages[string]} county 這個縣市的界線
 * @param {string} town
 * @param {string} village
 */
export function plausible(point, county, town, village) {
  if (!point) return false
  const towns = town ? [county[town]] : Object.values(county)
  if (!towns.some((t) => t && Object.values(t).some((rings) => kmOutside(point, rings) <= TOWN_MARGIN_KM))) return false
  const name = village.replaceAll('台', '臺')
  const own = town && Object.hasOwn(county[town], name) && county[town][name]
  return !own || kmOutside(point, own) <= VILLAGE_MARGIN_KM
}

/** 存成整數（度 × 100000，約 1 公尺），檔案較小；沒有座標存 0 @returns {[number, number]} */
export const pack = (point) => (point ? [Math.round(point[0] * 1e5), Math.round(point[1] * 1e5)] : [0, 0])
