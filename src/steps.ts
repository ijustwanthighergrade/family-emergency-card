import { t, type Key } from './i18n'
import { checklistText } from './checklist'
import type { SaveState } from './components/DataPanel'
import { careHasContent, memberText, type CardData } from './model'

export const STEP_TITLES = [
  '家庭基本資訊',
  '緊急聯絡人',
  '集合與失聯計畫',
  '個別照護需求',
  '準備清單',
  '保存、備份與清除',
] as const satisfies readonly Key[]

export const LAST_STEP = STEP_TITLES.length - 1
/** 從這一步（集合與失聯計畫）開始，內容已足夠先看卡片 */
export const ENOUGH_STEP = 2

export interface StepProgress {
  done: boolean
  /** 顯示在進度軸下方的小字 */
  note: string
}

/** 進度軸上每一步的狀態，順序與 STEP_TITLES 相同。只描述填了沒，不代表安全程度。 */
export function stepProgress(data: CardData, save: SaveState): StepProgress[] {
  const has = (s: string) => s.trim() !== ''
  const required = (items: [Key, boolean][]): StepProgress => {
    const missing = items.filter(([, ok]) => !ok).map(([label]) => t(label))
    return missing.length ? { done: false, note: t('還缺：{0}', missing.join(t('、'))) } : { done: true, note: t('已填好') }
  }
  const care = data.care.filter(careHasContent).length
  const needed = data.checklist.filter(checklistText)
  const left = needed.filter((i) => !i.checked).length
  return [
    required([
      ['成員姓名或身分（填一個即可）', data.members.some((m) => memberText(m) !== '')],
      ['最後確認日期', has(data.confirmedOn)],
    ]),
    required([
      ['聯絡人電話', data.contacts.some((c) => has(c.phone))],
      ['外地聯絡人', data.contacts.some((c) => c.id === data.outOfAreaContactId && has(c.phone))],
    ]),
    required([
      ['第一地點', has(data.primaryPlace.name)],
      ['備用地點', has(data.backupPlace.name)],
      ['聯絡不到時的約定', has(data.lostContactPlan)],
    ]),
    { done: care > 0, note: care ? t('已填 {0} 筆', care) : t('選填') },
    left ? { done: false, note: t('{0} 項未準備', left) } : { done: needed.length > 0, note: needed.length ? t('都已勾選') : t('還沒選品項') },
    save.kind === 'saved'
      ? { done: true, note: t('已保存草稿') }
      : { done: false, note: save.kind === 'failed' ? t('保存失敗') : t('選填，未保存草稿') },
  ]
}
