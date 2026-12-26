import { UI, type Row } from './messages'
import { GUIDE } from './messagesGuidance'

/**
 * 語言切換。中文原文就是索引：t('新增成員')。
 * 打錯字或漏翻都會在型別檢查時被擋下；中文介面不查表，直接用原文。
 */
const MESSAGES = { ...UI, ...GUIDE }
export type Key = keyof typeof MESSAGES

/** 順序（扣掉中文）必須和 messages.ts 的 Row 相同 */
export const LANGS = [
  { code: 'zh', tag: 'zh-Hant-TW', name: '中文' },
  { code: 'en', tag: 'en', name: 'English' },
  { code: 'id', tag: 'id', name: 'Bahasa Indonesia' },
  { code: 'vi', tag: 'vi', name: 'Tiếng Việt' },
  { code: 'th', tag: 'th', name: 'ภาษาไทย' },
  { code: 'fil', tag: 'fil', name: 'Filipino' },
] as const
export type Lang = (typeof LANGS)[number]['code']

const indexOf = (lang: Lang) => LANGS.findIndex((l) => l.code === lang)

/** 菲律賓文在部分瀏覽器的代碼是 tl，印尼文舊代碼是 in */
function match(tag: string): Lang | undefined {
  const base = tag.toLowerCase().split('-')[0]
  const code = base === 'tl' ? 'fil' : base === 'in' ? 'id' : base
  return LANGS.find((l) => l.code === code)?.code
}

/**
 * 網址的 ?lang= 優先，方便分享特定語言的連結；否則依瀏覽器語言。
 * 英文排在最後考慮：很多人的裝置同時列出英文與母語。
 */
export function pickLang(search: string, preferred: readonly string[]): Lang {
  const asked = match(new URLSearchParams(search).get('lang') ?? '')
  if (asked) return asked
  const known = preferred.map(match).filter((l) => l !== undefined)
  return known.find((l) => l !== 'en') ?? (preferred.length ? 'en' : 'zh')
}

let current: Lang = 'zh'
export const getLang = () => current
export const langTag = () => LANGS[indexOf(current)].tag
/** 只由 App 在切換語言時呼叫，並隨即重新繪製整個畫面 */
export function setLang(lang: Lang) {
  current = lang
}

export function t(key: Key, ...args: (string | number)[]): string {
  const text = current === 'zh' ? key : (MESSAGES[key] as Row)[indexOf(current) - 1]
  // 用函式取代：使用者輸入若含 $& 之類的字元，才不會被當成特殊語法
  return text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ''))
}

/** 某段文字在各語言的版本，用來辨認使用者沒改過的預設內容 */
export const allVersions = (key: Key): string[] => [key, ...(MESSAGES[key] as Row)]
export const ALL_MESSAGES: Record<string, Row> = MESSAGES
