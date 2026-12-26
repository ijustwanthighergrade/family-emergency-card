import {
  APP_ID,
  CARE_FIELDS,
  COUNT_LIMITS,
  HOUSEHOLD,
  SCHEMA_VERSION,
  TEXT_LIMITS,
  type CardData,
  type CareNeed,
} from './model'

export const MAX_FILE_BYTES = 2 * 1024 * 1024

export type ParseResult = { ok: true; data: CardData } | { ok: false; error: string }

export function serializeBackup(data: CardData, now = new Date()): string {
  return JSON.stringify(
    { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data },
    null,
    2,
  )
}

class Invalid extends Error {}
type Obj = Record<string, unknown>

function obj(v: unknown, where: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid(`「${where}」的格式不正確。`)
  return v as Obj
}

/**
 * 檢查上限取介面上限的兩倍：部分手機輸入法會略微超過 maxLength，
 * 不應因此讓使用者自己的備份無法匯入。
 */
function text(v: unknown, limit: number, where: string): string {
  if (typeof v !== 'string') throw new Invalid(`「${where}」應該是文字。`)
  if (v.length > limit * 2) throw new Invalid(`「${where}」的文字過長。`)
  return v
}

function bool(v: unknown, where: string): boolean {
  if (typeof v !== 'boolean') throw new Invalid(`「${where}」的格式不正確。`)
  return v
}

function list<T extends { id: string }>(v: unknown, max: number, where: string, read: (o: Obj, at: string) => T): T[] {
  if (!Array.isArray(v)) throw new Invalid(`「${where}」應該是清單。`)
  if (v.length > max) throw new Invalid(`「${where}」超過 ${max} 筆上限。`)
  const items = v.map((item, i) => read(obj(item, `${where}第 ${i + 1} 筆`), `${where}第 ${i + 1} 筆`))
  if (new Set(items.map((x) => x.id)).size !== items.length) throw new Invalid(`「${where}」有重複的識別碼。`)
  return items
}

function id(v: unknown, where: string): string {
  if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v) || v === HOUSEHOLD) {
    throw new Invalid(`「${where}」的識別碼不正確。`)
  }
  return v
}

function date(v: unknown): string {
  if (v === '') return ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T00:00:00Z`)
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v) return v
  }
  throw new Invalid('「最後確認日期」不是有效日期。')
}

function place(v: unknown, where: string) {
  const o = obj(v, where)
  return {
    name: text(o.name, TEXT_LIMITS.place, where),
    detail: text(o.detail, TEXT_LIMITS.placeDetail, `${where}補充說明`),
  }
}

/** 逐欄重建新物件：未知欄位一律丟棄，不把外部物件直接放進應用程式狀態。 */
function readData(v: unknown): CardData {
  const o = obj(v, '卡片資料')
  const members = list(o.members, COUNT_LIMITS.members, '家庭成員', (m, at) => ({
    id: id(m.id, at),
    name: text(m.name, TEXT_LIMITS.name, at),
  }))
  const contacts = list(o.contacts, COUNT_LIMITS.contacts, '緊急聯絡人', (c, at) => ({
    id: id(c.id, at),
    name: text(c.name, TEXT_LIMITS.name, at),
    relation: text(c.relation, TEXT_LIMITS.relation, at),
    phone: text(c.phone, TEXT_LIMITS.phone, at),
    note: text(c.note, TEXT_LIMITS.note, at),
    inCompact: bool(c.inCompact, at),
  }))
  const care = list(o.care, COUNT_LIMITS.care, '照護需求', (c, at) => {
    const memberId = c.memberId
    if (
      typeof memberId !== 'string' ||
      (memberId !== '' && memberId !== HOUSEHOLD && !members.some((m) => m.id === memberId))
    ) {
      throw new Invalid(`「${at}」對應的成員不存在。`)
    }
    const fields = Object.fromEntries(
      CARE_FIELDS.map(({ key, label }) => [key, text(c[key], TEXT_LIMITS.care, `${at}：${label}`)]),
    ) as Omit<CareNeed, 'id' | 'memberId'>
    return { id: id(c.id, at), memberId, ...fields }
  })
  const checklist = list(o.checklist, COUNT_LIMITS.checklist, '準備清單', (c, at) => ({
    id: id(c.id, at),
    text: text(c.text, TEXT_LIMITS.checklist, at),
    checked: bool(c.checked, at),
  }))
  const out = o.outOfAreaContactId
  if (out !== null && !contacts.some((c) => c.id === out)) throw new Invalid('「外地聯絡人」對應的聯絡人不存在。')
  return {
    title: text(o.title, TEXT_LIMITS.title, '卡片名稱'),
    confirmedOn: date(o.confirmedOn),
    members,
    contacts,
    outOfAreaContactId: out as string | null,
    primaryPlace: place(o.primaryPlace, '第一集合地點'),
    backupPlace: place(o.backupPlace, '備用集合地點'),
    lostContactPlan: text(o.lostContactPlan, TEXT_LIMITS.plan, '聯絡不到時的約定'),
    care,
    checklist,
    careInFull: bool(o.careInFull, '完整版照護選項'),
    careInCompact: bool(o.careInCompact, '精簡版照護選項'),
  }
}

export function parseBackup(raw: string): ParseResult {
  let root: unknown
  try {
    root = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: '這不是有效的 JSON 檔案，可能已損壞或選錯檔案。' }
  }
  try {
    const o = obj(root, '備份檔')
    if (o.app !== APP_ID) return { ok: false, error: '這不是「家庭應變卡」的備份檔。' }
    if (o.schemaVersion !== SCHEMA_VERSION) {
      return {
        ok: false,
        error: `不支援的備份版本。這個工具支援版本 ${SCHEMA_VERSION}，檔案版本為 ${
          typeof o.schemaVersion === 'number' ? o.schemaVersion : '未知'
        }。`,
      }
    }
    return { ok: true, data: readData(o.data) }
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: `備份檔內容有誤：${e.message}` }
    throw e
  }
}
