import { parseBackup, serializeBackup } from './backup'
import type { CardData } from './model'

export const DRAFT_KEY = 'family-emergency-card:draft'

/** 用函式取得：瀏覽器停用網站儲存時，光是讀取 window.localStorage 就會丟出例外。 */
type GetStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const browserStorage: GetStorage = () => window.localStorage

export type LoadResult =
  | { status: 'none' }
  | { status: 'loaded'; data: CardData }
  | { status: 'invalid'; error: string }
  | { status: 'unavailable' }

export function loadDraft(get: GetStorage = browserStorage): LoadResult {
  let raw: string | null
  try {
    raw = get().getItem(DRAFT_KEY)
  } catch {
    return { status: 'unavailable' }
  }
  if (raw === null) return { status: 'none' }
  const r = parseBackup(raw)
  return r.ok ? { status: 'loaded', data: r.data } : { status: 'invalid', error: r.error }
}

/** 寫入後讀回比對，確認真的存下來才回傳 true。 */
export function saveDraft(data: CardData, get: GetStorage = browserStorage): boolean {
  try {
    const s = get()
    const raw = serializeBackup(data)
    s.setItem(DRAFT_KEY, raw)
    return s.getItem(DRAFT_KEY) === raw
  } catch {
    return false
  }
}

export function removeDraft(get: GetStorage = browserStorage): boolean {
  try {
    const s = get()
    s.removeItem(DRAFT_KEY)
    return s.getItem(DRAFT_KEY) === null
  } catch {
    return false
  }
}
