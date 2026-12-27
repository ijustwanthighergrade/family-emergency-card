import type { AirRaidBasis } from './model'
import BOUNDARIES from './data/boundaries.json' with { type: 'json' }
import type { Source } from './guidance'

/** 一份公開資料的出處。防空清單的出處在 air-raid.json，由更新腳本產生。 */
export interface Dataset {
  title: string
  agency: string
  dataset: number
  /** 沒有就是不知道 */
  date?: string
  basis?: AirRaidBasis
  downloadedOn: string
}

/** 避難收容處所。下載日期在 shelters.json；官方沒有標示資料日期。 */
export const SHELTER_DATASET = { title: '避難收容處所點位檔', agency: '內政部消防署', dataset: 73242 }

/** 村里界線，由 tools/update-villages.mjs 產生 */
export const BOUNDARY_DATASET = BOUNDARIES as Dataset

export const datasetUrl = (n: number) => `https://data.gov.tw/dataset/${n}`

/** 以上資料集的更新腳本都會確認授權方式是這一種，不是就中止 */
export const LICENSE: Source = { name: '政府資料開放授權條款第 1 版', url: 'https://data.gov.tw/license' }
