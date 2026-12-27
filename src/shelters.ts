import type { Key } from './i18n'
import type { PickedShelter } from './model'

/** 順序即資料檔裡的位元順序，必須和 tools/update-shelters.mjs 相同 */
export const HAZARDS = ['水災', '震災', '土石流', '海嘯', '核子事故', '坡地災害'] as const satisfies readonly Key[]
export type Hazard = (typeof HAZARDS)[number]

export const AIR_RAID_LOOKUP = 'https://adr.npa.gov.tw/'

export type OfficialShelter = Omit<PickedShelter, 'id' | 'downloadedOn'>
type Row = readonly [name: string, address: string, village: string, hazards: number]
export interface ShelterData {
  downloadedOn: string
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

export function sheltersIn(data: ShelterData, county: string, town: string): OfficialShelter[] {
  return (data.counties[county]?.[town] ?? []).map(([name, address, village, mask]) => ({
    county,
    town,
    village,
    name,
    address,
    hazards: HAZARDS.filter((_, i) => mask & (1 << i)),
  }))
}

/** 官方資料沒有識別碼，用全部欄位比對是否同一筆 */
export const shelterKey = (s: OfficialShelter) => JSON.stringify([s.county, s.town, s.village, s.name, s.address, s.hazards])

/** 官方資料裡有些罕用字變成了「?」，不猜測原字 */
export const hasMissingChar = (s: OfficialShelter) => (s.name + s.village + s.address).includes('?')

/**
 * 官方地址有的從縣市寫起，有的只有「1號」。補上缺少的行政區，並用空格和原文隔開；原文不改。
 */
export function fullAddress(s: OfficialShelter): string {
  if (!s.address) return ''
  const same = (part: string) => part !== '' && s.address.replaceAll('台', '臺').includes(part)
  const area = same(s.county) ? '' : same(s.town) ? s.county : s.county + s.town + (same(s.village) ? '' : s.village)
  return [area, s.address].filter(Boolean).join(' ')
}
