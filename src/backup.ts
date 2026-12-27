import { isCategory, isSuggestion, legacyCategory, suggestion, SUGGESTION_KEYS, type ChecklistItem } from './checklist'
import { t } from './i18n'
import {
  AIR_RAID_BASES,
  APP_ID,
  CARE_FIELDS,
  COUNT_LIMITS,
  HOUSEHOLD,
  isRole,
  SCHEMA_VERSION,
  TEXT_LIMITS,
  type CardData,
  type CareNeed,
  type Member,
} from './model'
import { HAZARDS } from './shelters'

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
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid(t('「{0}」的格式不正確。', where))
  return v as Obj
}

/**
 * 檢查上限取介面上限的兩倍：部分手機輸入法會略微超過 maxLength，
 * 不應因此讓使用者自己的備份無法匯入。
 */
function text(v: unknown, limit: number, where: string): string {
  if (typeof v !== 'string') throw new Invalid(t('「{0}」應該是文字。', where))
  if (v.length > limit * 2) throw new Invalid(t('「{0}」的文字過長。', where))
  return v
}

function bool(v: unknown, where: string): boolean {
  if (typeof v !== 'boolean') throw new Invalid(t('「{0}」的格式不正確。', where))
  return v
}

function list<T extends { id: string }>(v: unknown, max: number, where: string, read: (o: Obj, at: string) => T): T[] {
  if (!Array.isArray(v)) throw new Invalid(t('「{0}」應該是清單。', where))
  if (v.length > max) throw new Invalid(t('「{0}」超過 {1} 筆上限。', where, max))
  const items = v.map((item, i) => read(obj(item, t('{0}第 {1} 筆', where, i + 1)), t('{0}第 {1} 筆', where, i + 1)))
  if (new Set(items.map((x) => x.id)).size !== items.length) throw new Invalid(t('「{0}」有重複的識別碼。', where))
  return items
}

function id(v: unknown, where: string): string {
  if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v) || v === HOUSEHOLD) {
    throw new Invalid(t('「{0}」的識別碼不正確。', where))
  }
  return v
}

function date(v: unknown): string | null {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T00:00:00Z`)
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v) return v
  }
  return null
}

function confirmedOn(v: unknown): string {
  const d = v === '' ? '' : date(v)
  if (d === null) throw new Invalid(t('「最後確認日期」不是有效日期。'))
  return d
}

function hazards(v: unknown, where: string) {
  if (!Array.isArray(v) || !v.every((h) => HAZARDS.includes(h))) throw new Invalid(t('「{0}」的格式不正確。', where))
  return HAZARDS.filter((h) => v.includes(h))
}

function downloadedOn(v: unknown, where: string): string {
  const d = date(v)
  if (d === null) throw new Invalid(t('「{0}」的格式不正確。', where))
  return d
}

/** 年、年月或完整日期 */
function partialDate(v: unknown, where: string): string {
  const full = typeof v === 'string' ? { 4: `${v}-01-01`, 7: `${v}-01`, 10: v }[v.length] : undefined
  if (typeof v !== 'string' || date(full) === null) throw new Invalid(t('「{0}」的格式不正確。', where))
  return v
}

/** 舊版缺少的欄位補上空白內容。索引是檔案的版本。 */
const MISSING: Record<number, object> = {
  1: { shelters: [], airRaidPicked: [], airRaidShelters: [], sheltersInCompact: false },
  2: { airRaidPicked: [] },
  3: {},
  [SCHEMA_VERSION]: {},
}

function place(v: unknown, where: string) {
  const o = obj(v, where)
  return {
    name: text(o.name, TEXT_LIMITS.place, where),
    detail: text(o.detail, TEXT_LIMITS.placeDetail, t('{0}補充說明', where)),
  }
}

/** 版本 3 才有身分；更早的一律視為未選擇 */
function role(m: Record<string, unknown>, version: number, where: string): Pick<Member, 'role' | 'roleOther'> {
  if (version < 3) return { role: '', roleOther: '' }
  if (m.role !== '' && !isRole(m.role)) throw new Invalid(t('「{0}」的格式不正確。', where))
  const other = text(m.roleOther, TEXT_LIMITS.roleOther, where)
  return { role: m.role, roleOther: m.role === 'other' ? other : '' }
}

/** 版本 4 才有類別與建議品項代碼；更早的都當成自訂品項，文字與勾選原樣保留 */
function checklistItem(c: Obj, version: number, where: string): ChecklistItem {
  const base = { id: id(c.id, where), text: text(c.text, TEXT_LIMITS.checklist, where), checked: bool(c.checked, where) }
  if (version < 4) return { ...base, key: '', category: legacyCategory(base.text) }
  const { key, category } = c
  if ((key !== '' && !isSuggestion(key)) || !isCategory(category) || (key && (base.text || category !== suggestion(key).category))) {
    throw new Invalid(t('「{0}」的格式不正確。', where))
  }
  return { ...base, key, category }
}

/** 逐欄重建新物件：未知欄位一律丟棄，不把外部物件直接放進應用程式狀態。 */
function readData(v: unknown, version: number): CardData {
  const o = obj(v, t('卡片資料'))
  const members = list(o.members, COUNT_LIMITS.members, t('家庭成員'), (m, at) => ({
    id: id(m.id, at),
    name: text(m.name, TEXT_LIMITS.name, at),
    ...role(m, version, at),
  }))
  const contacts = list(o.contacts, COUNT_LIMITS.contacts, t('緊急聯絡人'), (c, at) => ({
    id: id(c.id, at),
    name: text(c.name, TEXT_LIMITS.name, at),
    relation: text(c.relation, TEXT_LIMITS.relation, at),
    phone: text(c.phone, TEXT_LIMITS.phone, at),
    note: text(c.note, TEXT_LIMITS.note, at),
    inCompact: bool(c.inCompact, at),
  }))
  const care = list(o.care, COUNT_LIMITS.care, t('照護需求'), (c, at) => {
    const memberId = c.memberId
    if (
      typeof memberId !== 'string' ||
      (memberId !== '' && memberId !== HOUSEHOLD && !members.some((m) => m.id === memberId))
    ) {
      throw new Invalid(t('「{0}」對應的成員不存在。', at))
    }
    const fields = Object.fromEntries(
      CARE_FIELDS.map(({ key, label }) => [key, text(c[key], TEXT_LIMITS.care, t('{0}：', at) + t(label))]),
    ) as Omit<CareNeed, 'id' | 'memberId'>
    return { id: id(c.id, at), memberId, ...fields }
  })
  const checklist = list(o.checklist, COUNT_LIMITS.checklist + SUGGESTION_KEYS.length, t('準備清單'), (c, at) => checklistItem(c, version, at))
  if (checklist.filter((i) => !i.key).length > COUNT_LIMITS.checklist) {
    throw new Invalid(t('「{0}」超過 {1} 筆上限。', t('自訂品項'), COUNT_LIMITS.checklist))
  }
  const keys = checklist.flatMap((i) => i.key || [])
  if (new Set(keys).size !== keys.length) throw new Invalid(t('「{0}」的格式不正確。', t('準備清單')))
  const out = o.outOfAreaContactId
  if (out !== null && !contacts.some((c) => c.id === out)) throw new Invalid(t('「外地聯絡人」對應的聯絡人不存在。'))
  return {
    title: text(o.title, TEXT_LIMITS.title, t('卡片名稱')),
    confirmedOn: confirmedOn(o.confirmedOn),
    members,
    contacts,
    outOfAreaContactId: out as string | null,
    primaryPlace: place(o.primaryPlace, t('第一集合地點')),
    backupPlace: place(o.backupPlace, t('備用集合地點')),
    lostContactPlan: text(o.lostContactPlan, TEXT_LIMITS.plan, t('聯絡不到時的約定')),
    shelters: list(o.shelters, COUNT_LIMITS.shelters, t('避難收容處所'), (s, at) => ({
      id: id(s.id, at),
      county: text(s.county, TEXT_LIMITS.area, at),
      town: text(s.town, TEXT_LIMITS.area, at),
      village: text(s.village, TEXT_LIMITS.village, at),
      name: text(s.name, TEXT_LIMITS.shelterName, at),
      address: text(s.address, TEXT_LIMITS.shelterAddress, at),
      hazards: hazards(s.hazards, at),
      downloadedOn: downloadedOn(s.downloadedOn, at),
    })),
    airRaidPicked: list(o.airRaidPicked, COUNT_LIMITS.airRaidPicked, t('防空避難處所'), (s, at) => {
      const basis = AIR_RAID_BASES.find((b) => b === s.basis)
      const { dataset } = s
      if (!basis || typeof dataset !== 'number' || !Number.isSafeInteger(dataset) || dataset < 1) {
        throw new Invalid(t('「{0}」的格式不正確。', at))
      }
      return {
        id: id(s.id, at),
        county: text(s.county, TEXT_LIMITS.area, at),
        town: text(s.town, TEXT_LIMITS.area, at),
        village: text(s.village, TEXT_LIMITS.village, at),
        name: text(s.name, TEXT_LIMITS.shelterName, at),
        kind: text(s.kind, TEXT_LIMITS.shelterName, at),
        address: text(s.address, TEXT_LIMITS.shelterAddress, at),
        note: text(s.note, TEXT_LIMITS.shelterNote, at),
        agency: text(s.agency, TEXT_LIMITS.agency, at),
        dataset,
        date: partialDate(s.date, at),
        basis,
        downloadedOn: downloadedOn(s.downloadedOn, at),
      }
    }),
    airRaidShelters: list(o.airRaidShelters, COUNT_LIMITS.airRaidShelters, t('防空避難處所'), (s, at) => ({
      id: id(s.id, at),
      name: text(s.name, TEXT_LIMITS.shelterName, at),
      address: text(s.address, TEXT_LIMITS.shelterAddress, at),
    })),
    sheltersInCompact: bool(o.sheltersInCompact, t('精簡版避難地點選項')),
    care,
    checklist,
    careInFull: bool(o.careInFull, t('完整版照護選項')),
    careInCompact: bool(o.careInCompact, t('精簡版照護選項')),
  }
}

export function parseBackup(raw: string): ParseResult {
  let root: unknown
  try {
    root = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: t('這不是有效的 JSON 檔案，可能已損壞或選錯檔案。') }
  }
  try {
    const o = obj(root, t('備份檔'))
    if (o.app !== APP_ID) return { ok: false, error: t('這不是「家庭應變卡」的備份檔。') }
    const missing = typeof o.schemaVersion === 'number' ? MISSING[o.schemaVersion] : undefined
    if (!missing) {
      return {
        ok: false,
        error: t(
          '不支援的備份版本。這個工具支援版本 {0}，檔案版本為 {1}。',
          `1–${SCHEMA_VERSION}`,
          typeof o.schemaVersion === 'number' ? o.schemaVersion : t('未知'),
        ),
      }
    }
    return { ok: true, data: readData({ ...obj(o.data, t('卡片資料')), ...missing }, Number(o.schemaVersion)) }
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: t('備份檔內容有誤：{0}', e.message) }
    throw e
  }
}
