/**
 * 依目前位置的直線距離排序。位置只存在呼叫端的記憶體，這裡不保存、不傳送、不輸出。
 */
export interface Position {
  lat: number
  lng: number
  /** 定位誤差，公尺 */
  accuracy: number
}
export type LocateError = 'unsupported' | 'denied' | 'timeout' | 'unavailable' | 'outside'
export interface Located<T> {
  item: T
  lat: number
  lng: number
}

/** 沒有可用座標的原因，順序即資料檔裡的代碼，必須和 tools/coords.mjs 的 ISSUE 相同 */
export const ISSUES = ['missing', 'malformed', 'town', 'village', 'withheld'] as const
export type Issue = (typeof ISSUES)[number]
/** issue 有值時座標不能用來排序 */
export interface Point<T> extends Located<T> {
  issue: Issue | null
}
/** 資料檔裡的兩個數字：度 × 100000；緯度是 0 時沒有可用座標，另一個數字是原因 */
export const toPoint = <T>(item: T, lat: number, lng: number): Point<T> =>
  lat ? { item, lat: lat / 1e5, lng: lng / 1e5, issue: null } : { item, lat: 0, lng: 0, issue: ISSUES[lng] ?? 'missing' }

/** 更新腳本寫進資料檔的各類筆數；area 是清單所列地區和地址不同，可能和其他類重複 */
export type IssueCounts = Record<Issue | 'area', number>

/** 誤差超過這個值就提醒順序可能不準 */
export const POOR_ACCURACY = 1000
const DEVICE_TIMEOUT = 15_000
/** 瀏覽器的逾時不含等待使用者回答權限的時間，所以另外設總上限 */
const TOTAL_TIMEOUT = 60_000

const radians = (d: number) => (d * Math.PI) / 180
/** 兩點的直線距離，公尺 */
export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export const byDistance = <T>(from: Position, items: readonly Located<T>[]): { item: T; meters: number }[] =>
  items.map((x) => ({ item: x.item, meters: distance(from, x) })).sort((a, b) => a.meters - b.meters)

/** 1 公里內取到 10 公尺，以上取到 0.1 公里：座標與定位都沒有更精確 */
export const roughly = (meters: number): { value: string; unit: 'm' | 'km' } =>
  meters < 995 ? { value: String(Math.max(10, Math.round(meters / 10) * 10)), unit: 'm' } : { value: (meters / 1000).toFixed(1), unit: 'km' }

const inTaiwan = ({ lat, lng }: Position) => lat >= 21.8 && lat <= 26.5 && lng >= 118 && lng <= 122.3

/** 只能在使用者按下按鈕時呼叫：會跳出定位權限詢問 */
export function locate(geo: Geolocation | undefined = globalThis.navigator?.geolocation, limit = TOTAL_TIMEOUT): Promise<Position | LocateError> {
  return new Promise((resolve) => {
    if (!geo) return resolve('unsupported')
    const timer = setTimeout(() => resolve('timeout'), limit)
    const done = (r: Position | LocateError) => {
      clearTimeout(timer)
      resolve(r)
    }
    try {
      geo.getCurrentPosition(
        ({ coords }) => {
          const p = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }
          done(inTaiwan(p) ? p : 'outside')
        },
        (e) => done(e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable'),
        { enableHighAccuracy: true, timeout: DEVICE_TIMEOUT, maximumAge: 0 },
      )
    } catch {
      done('unsupported')
    }
  })
}
