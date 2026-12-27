import { own } from './shelters'
import { t } from './i18n'
import { toPoint, type IssueCounts, type Point } from './nearby'
import { localDate, type AirRaidBasis, type PickedAirRaid } from './model'

/** 壓縮後的下載量（MB），載入前先告訴使用者。tests/airRaid.test.ts 會核對實際大小。 */
export const AIR_RAID_MB = '1.3'

export type OfficialAirRaid = Omit<PickedAirRaid, 'id'>
/** 座標是度 × 100000，沒有就是 0；尾端的空字串會省略 */
type Row = readonly [address: string, lat: number, lng: number, kind?: string, name?: string, note?: string]
export interface CountyList {
  /** 資料集在政府資料開放平臺的名稱 */
  title: string
  dataset: number
  agency: string
  date: string
  basis: AirRaidBasis
  downloadedOn: string
  count: number
  /** 名稱疑似個人姓名而沒有收錄的筆數 */
  hidden: number
  /** 有合理座標的筆數 */
  located: number
  towns: Record<string, Record<string, Row[]>>
}
export interface AirRaidData {
  count: number
  /** 檢查座標的日期 */
  checkedOn: string
  issues: IssueCounts
  /** none：查不到公開清單；blocked：有公開清單，但官方網站擋下程式下載 */
  unavailable: Record<string, 'none' | 'blocked'>
  counties: Record<string, CountyList>
}

/**
 * 按下按鈕才載入。全國放在同一個檔案，網站主機無法從請求得知使用者選了哪個縣市。
 * 用動態 import 而不是 fetch，因為正式建置的 CSP 是 connect-src 'none'；用 ?raw 避免型別檢查展開數萬筆資料。
 */
export const loadAirRaid = async (): Promise<AirRaidData> => JSON.parse((await import('./data/air-raid.json?raw')).default)

/** 座標只用來排序，不放進 OfficialAirRaid，所以不會存進備份或印在卡片上 */
export function airRaidPoints(data: AirRaidData, county: string, town: string, village?: string): Point<OfficialAirRaid>[] {
  const list = own(data.counties, county)
  if (!list) return []
  const { agency, dataset, date, basis, downloadedOn } = list
  return Object.entries(own(list.towns, town) ?? {})
    .filter(([v]) => village === undefined || v === village)
    .flatMap(([v, rows]) =>
      rows.map(([address, lat, lng, kind = '', name = '', note = '']) =>
        toPoint({ county, town, village: v, name, kind, address, note, agency, dataset, date, basis, downloadedOn }, lat, lng),
      ),
    )
}

export const airRaidIn = (data: AirRaidData, county: string, town: string, village?: string): OfficialAirRaid[] =>
  airRaidPoints(data, county, town, village).map((x) => x.item)

/** 全國有可用座標的場所，跨縣市排序用 */
export const locatedAirRaid = (data: AirRaidData) =>
  Object.entries(data.counties).flatMap(([c, { towns }]) => Object.keys(towns).flatMap((x) => airRaidPoints(data, c, x))).filter((x) => !x.issue)

/** 官方編號不是每個縣市都有，用全部內容比對是否同一筆 */
export const airRaidKey = (s: OfficialAirRaid) => JSON.stringify([s.county, s.town, s.village, s.name, s.kind, s.address, s.note])

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replaceAll('台', '臺')
/** 空白隔開的每個詞都要符合 */
export function searchAirRaid(items: OfficialAirRaid[], query: string): OfficialAirRaid[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (!words.length) return items
  return items.filter((s) => {
    const text = normalize([s.name, s.kind, s.village, s.address].join('\n'))
    return words.every((w) => text.includes(w))
  })
}

/** 清單上最醒目的一行。沒有名稱就用類別，再沒有就只剩地址，不自己編名稱。 */
export const airRaidTitle = (s: OfficialAirRaid) => s.name || s.kind || s.address

/** 資料年份比今年早兩年以上。只知道頁面更新時間時無法判斷，由 dateText 說明日期不明。 */
export const isOld = (s: Pick<OfficialAirRaid, 'date' | 'basis'>, today = localDate()) =>
  s.basis !== 'page' && Number(today.slice(0, 4)) - Number(s.date.slice(0, 4)) >= 2

/** 不把檔案或頁面的更新時間說成資料日期 */
export function dateText(s: Pick<OfficialAirRaid, 'date' | 'basis'>): string {
  if (s.basis === 'stated') return s.date
  return s.basis === 'file' ? t('官方未標示；檔案更新於 {0}', s.date) : t('不知道；官方網頁更新於 {0}', s.date)
}
