import type { Key } from './i18n'
import type { PickedShelter } from './model'
import { isWithheld, otherArea as findOtherArea } from './area.mjs'
import TOWNS from './data/towns.json' with { type: 'json' }
import { toPoint, type IssueCounts, type Point } from './nearby'

/** 順序即資料檔裡的位元順序，必須和 tools/update-shelters.mjs 相同 */
export const HAZARDS = ['水災', '震災', '土石流', '海嘯', '核子事故', '坡地災害'] as const satisfies readonly Key[]
export type Hazard = (typeof HAZARDS)[number]

export const AIR_RAID_LOOKUP = 'https://adr.npa.gov.tw/'

export type OfficialShelter = Omit<PickedShelter, 'id' | 'downloadedOn'>
/** 座標見 nearby.ts 的 toPoint */
type Row = readonly [name: string, address: string, village: string, hazards: number, lat: number, lng: number]
export interface ShelterData {
  downloadedOn: string
  /** 檢查座標的日期 */
  checkedOn: string
  issues: IssueCounts
  count: number
  hazards: string[]
  counties: Record<string, Record<string, Row[]>>
}

/**
 * 需要時才載入。全國清單放在同一個檔案：若按縣市拆開，網站主機就能從請求看出使用者選了哪裡。
 * 用動態 import 而不是 fetch，因為正式建置的 CSP 是 connect-src 'none'。
 */
export const loadShelters = async (): Promise<ShelterData> =>
  (await import('./data/shelters.json')).default as unknown as ShelterData

/** 匯入的備份可能帶有「toString」這類名稱，不能查到物件內建的屬性 */
export const own = <T,>(o: Record<string, T>, key: string): T | undefined => (Object.hasOwn(o, key) ? o[key] : undefined)

/** 座標只用來排序，不放進 OfficialShelter，所以不會存進備份或印在卡片上 */
export const shelterPoints = (data: ShelterData, county: string, town: string): Point<OfficialShelter>[] =>
  (own(own(data.counties, county) ?? {}, town) ?? []).map(([name, address, village, mask, lat, lng]) =>
    toPoint({ county, town, village, name, address, hazards: HAZARDS.filter((_, i) => mask & (1 << i)) }, lat, lng),
  )

export const sheltersIn = (data: ShelterData, county: string, town: string): OfficialShelter[] =>
  shelterPoints(data, county, town).map((x) => x.item)

export const allShelterPoints = (data: ShelterData): Point<OfficialShelter>[] =>
  Object.entries(data.counties).flatMap(([c, towns]) => Object.keys(towns).flatMap((x) => shelterPoints(data, c, x)))

/** 全國有可用座標的場所，跨縣市排序用 */
export const locatedShelters = (data: ShelterData) => allShelterPoints(data).filter((x) => !x.issue)

/** 官方資料沒有識別碼，用全部欄位比對是否同一筆 */
export const shelterKey = (s: OfficialShelter) => JSON.stringify([s.county, s.town, s.village, s.name, s.address, s.hazards])

/** 官方資料裡有些罕用字變成了「?」，不猜測原字 */
export const hasMissingChar = (s: Pick<OfficialShelter, 'name' | 'village' | 'address'>) => (s.name + s.village + s.address).includes('?')

/** 地址寫的地區和清單所列不同時，回傳地址寫的地區 */
export const otherArea = (s: Pick<OfficialShelter, 'county' | 'town' | 'address'>) => findOtherArea(TOWNS, s)

/**
 * 官方地址有的從縣市寫起，有的只有「1號」。補上缺少的行政區，並用空格和原文隔開；原文不改。
 */
export function fullAddress(s: Pick<OfficialShelter, 'county' | 'town' | 'village' | 'address'>): string {
  // 官方不公開位置時照原文；地址寫的是別的地區時，接上清單所列的地區會變成假地址
  if (!s.address || isWithheld(s.address)) return s.address
  const other = otherArea(s)
  if (other) return other.county === s.county && !s.address.replaceAll('台', '臺').includes(s.county) ? `${s.county} ${s.address}` : s.address
  const same = (part: string) => part !== '' && s.address.replaceAll('台', '臺').includes(part)
  const area = same(s.county) ? '' : same(s.town) ? s.county : s.county + s.town + (same(s.village) ? '' : s.village)
  return [area, s.address].filter(Boolean).join(' ')
}
