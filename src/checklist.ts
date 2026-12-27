import { allVersions, t, type Key } from './i18n'

/** 為了好找而整理的類別，不是官方分類。順序即畫面與卡片的順序。 */
export const CATEGORIES = {
  food: '飲水與食物',
  medicine: '藥品與急救',
  power: '照明、電力與通訊',
  papers: '證件與紙本資料',
  clothes: '衣物與保暖',
  hygiene: '個人衛生',
  care: '依家人需求準備',
  other: '其他',
} as const satisfies Record<string, Key>
export type Category = keyof typeof CATEGORIES
export const CATEGORY_IDS = Object.keys(CATEGORIES) as Category[]
export const isCategory = (v: unknown): v is Category => typeof v === 'string' && Object.hasOwn(CATEGORIES, v)

interface Suggestion {
  text: Key
  category: Category
  /** 出自「日常居家儲備」；沒標的出自「緊急避難包」 */
  home?: true
  /** 依家庭需求才要準備，新清單不預先放入 */
  optional?: true
}
/**
 * 建議品項，只取自國防部全民防衛動員署「緊急避難包」與「日常居家儲備」，數量照原文；
 * 內容必須和 guidance.ts 第 5 步（以及第 1、4 步）一致，查證日期也用那裡的 CHECKED_ON。
 * 代碼會存進備份，不能改名。
 */
export const SUGGESTIONS = {
  'bag-water': { text: '飲用水 2 瓶，每瓶 600 毫升。', category: 'food' },
  'bag-food': { text: '不用煮的主食，如罐頭、即食飯、米餅、口糧餅乾等', category: 'food' },
  'bag-snack': { text: '能量點心', category: 'food' },
  'home-water': { text: '飲用水：每人每日至少準備 3 公升。', category: 'food', home: true, optional: true },
  'home-food': { text: '調理包、米、泡麵等簡單煮的主食', category: 'food', home: true, optional: true },
  'home-stove': { text: '卡式爐、卡式瓦斯罐', category: 'food', home: true, optional: true },
  'bag-ointment': { text: '外傷藥膏', category: 'medicine' },
  'bag-bandage': { text: '基本包紮用品', category: 'medicine' },
  'bag-common-medicine': { text: '常用藥物', category: 'medicine' },
  'bag-prescription': { text: '個人處方藥', category: 'medicine' },
  'home-first-aid': { text: '急救箱', category: 'medicine', home: true, optional: true },
  'bag-torch': { text: '手電筒、頭燈（含電池）', category: 'power' },
  'bag-whistle': { text: '哨子', category: 'power' },
  'bag-radio': { text: '可攜式收音機', category: 'power' },
  'bag-power-bank': { text: '充飽的行動電源', category: 'power' },
  'bag-cable': { text: '充電線', category: 'power' },
  'bag-battery': { text: '乾電池', category: 'power' },
  'home-lamp': { text: 'LED 手提燈', category: 'power', home: true, optional: true },
  'bag-documents': { text: '身分證、健保卡、存摺影本', category: 'papers' },
  'bag-cash': { text: '少量現金', category: 'papers' },
  'bag-contacts': { text: '紙本的聯絡資訊', category: 'papers' },
  'bag-raincoat': { text: '輕便的雨衣與外套', category: 'clothes' },
  'bag-blanket': { text: '輕便保暖毯或小型睡袋', category: 'clothes' },
  'bag-mask': { text: '口罩', category: 'hygiene' },
  'bag-tissue': { text: '衛生紙', category: 'hygiene' },
  'bag-wipes': { text: '消毒濕紙巾', category: 'hygiene' },
  'bag-period': { text: '女性生理用品（如有需要）', category: 'hygiene', optional: true },
  'bag-glasses': { text: '眼鏡、拋棄式隱形眼鏡（如有需要）', category: 'care', optional: true },
  'bag-baby': { text: '嬰兒：奶粉、奶瓶、紙尿褲等。', category: 'care', optional: true },
  'bag-elder': { text: '年長者：銀髮友善食品、假牙清潔劑、助聽器電池等。', category: 'care', optional: true },
  'bag-pet': { text: '寵物：寵物食品、排泄用品、牽繩、飼主聯絡資訊等。', category: 'care', optional: true },
} as const satisfies Record<string, Suggestion>
export type SuggestionKey = keyof typeof SUGGESTIONS
export const SUGGESTION_KEYS = Object.keys(SUGGESTIONS) as SuggestionKey[]
export const isSuggestion = (v: unknown): v is SuggestionKey => typeof v === 'string' && Object.hasOwn(SUGGESTIONS, v)
export const suggestion = (k: SuggestionKey): Suggestion => SUGGESTIONS[k]

export interface ChecklistItem {
  id: string
  /** 建議品項的代碼，文字跟著語言走；空字串代表自訂 */
  key: SuggestionKey | ''
  /** 自訂品項的文字；建議品項是空字串 */
  text: string
  category: Category
  /** 已準備。在清單裡就代表需要，不需要的品項不放進清單。 */
  checked: boolean
}

export const suggestionText = (k: SuggestionKey) => {
  const text = t(suggestion(k).text).replace(/。$/, '')
  return suggestion(k).home ? t('{0}（放在家裡）', text) : text
}
export const checklistText = (i: Pick<ChecklistItem, 'key' | 'text'>) => (i.key ? suggestionText(i.key) : i.text.trim())

/** 版本 3 以前的預設品項。舊草稿與備份裡仍有，保留原文字與勾選，只補上類別。 */
export const LEGACY_ITEMS = {
  飲水與食物: 'food',
  必要藥品: 'medicine',
  手電筒: 'power',
  行動電源與充電線: 'power',
  紙本聯絡資料: 'papers',
  個人衛生與照護用品: 'hygiene',
} as const satisfies Partial<Record<Key, Category>>
export const LEGACY_KEYS = Object.keys(LEGACY_ITEMS) as (keyof typeof LEGACY_ITEMS)[]
export const legacyCategory = (text: string): Category => {
  const key = LEGACY_KEYS.find((k) => allVersions(k).includes(text))
  return key ? LEGACY_ITEMS[key] : 'other'
}

const order = (i: ChecklistItem) => (i.key ? SUGGESTION_KEYS.indexOf(i.key) : SUGGESTION_KEYS.length)

/** 清單裡有內容的品項，依類別分組：建議品項在前，自訂的在後。空的類別不列。 */
export const byCategory = (items: ChecklistItem[]) => {
  const sorted = items.filter(checklistText).sort((a, b) => order(a) - order(b))
  return CATEGORY_IDS.map((id) => ({ id, items: sorted.filter((i) => i.category === id) })).filter((g) => g.items.length)
}
