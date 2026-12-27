/**
 * 官方座標的整理與檢查，供兩支更新腳本共用。
 * 缺漏、格式不明、超出台灣或明顯不在所屬鄉鎮市區的，一律當成沒有座標，不猜。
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

/** 公里；只用來檢查座標，用平面近似就夠 */
const km = ([a, b], [c, d]) => Math.hypot((a - c) * 110.6, (b - d) * 111.3 * Math.cos((a * Math.PI) / 180))
const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]
const sort = (xs) => [...xs].sort((a, b) => a - b)

/**
 * 一個鄉鎮市區大致的中心與範圍，由收容處所座標算出。取中位數，少數錯誤座標不影響。
 * @param {[number, number][]} points
 */
export function areaOf(points) {
  if (!points.length) return null
  const center = /** @type {[number, number]} */ ([at(sort(points.map((p) => p[0])), 0.5), at(sort(points.map((p) => p[1])), 0.5)])
  // 山區鄉鎮很大，容許範圍跟著場所分布放寬
  return { center, radius: at(sort(points.map((p) => km(p, center))), 0.9) * 3 + 5 }
}

/** @param {[number, number] | null} point @param {(ReturnType<typeof areaOf>)[]} areas 落在其中任何一個就算合理 */
export const plausible = (point, areas) => point !== null && areas.some((a) => a !== null && km(point, a.center) <= a.radius)

/** 存成整數（度 × 100000，約 1 公尺），檔案較小；沒有座標存 0 @returns {[number, number]} */
export const pack = (point) => (point ? [Math.round(point[0] * 1e5), Math.round(point[1] * 1e5)] : [0, 0])
