import { allVersions, t, type Key } from './i18n'
import type { Hazard } from './shelters'

/** 2：加入避難地點。版本 1 的備份檔與草稿仍可讀取，見 backup.ts。 */
export const SCHEMA_VERSION = 2
export const APP_ID = 'family-emergency-card'

/** 照護需求可對應某位成員，或整個家庭（例如寵物）。空字串代表尚未選擇。 */
export const HOUSEHOLD = 'household'

export interface Member {
  id: string
  name: string
}

export interface Contact {
  id: string
  name: string
  relation: string
  phone: string
  note: string
  /** 是否放進隨身精簡卡 */
  inCompact: boolean
}

export interface Place {
  name: string
  detail: string
}

/** 使用者自己查、自己填的防空避難處所。不是官方資料，卡片上必須標明。 */
export interface AirRaidShelter {
  id: string
  name: string
  address: string
}

/** 從官方清單勾選的避難收容處所。存下當時的內容，之後清單更新也不會悄悄改變卡片。 */
export interface PickedShelter {
  id: string
  county: string
  /** 官方資料有一筆沒註明鄉鎮市區，此時為空字串 */
  town: string
  village: string
  name: string
  address: string
  hazards: Hazard[]
  /** 官方資料的下載日期，YYYY-MM-DD */
  downloadedOn: string
}

export interface CareNeed {
  id: string
  memberId: string
  allergies: string
  medicines: string
  careNotes: string
  assistive: string
  communication: string
  petNeeds: string
}

export interface ChecklistItem {
  id: string
  text: string
  checked: boolean
}

export interface CardData {
  title: string
  /** YYYY-MM-DD，或空字串 */
  confirmedOn: string
  members: Member[]
  contacts: Contact[]
  /** 用單一 id 表示，資料結構上就不可能出現兩位外地聯絡人 */
  outOfAreaContactId: string | null
  primaryPlace: Place
  backupPlace: Place
  lostContactPlan: string
  shelters: PickedShelter[]
  airRaidShelters: AirRaidShelter[]
  sheltersInCompact: boolean
  care: CareNeed[]
  checklist: ChecklistItem[]
  careInFull: boolean
  careInCompact: boolean
}

/** 介面上的字數上限（UTF-16 長度，與 input maxLength 一致） */
export const TEXT_LIMITS = {
  title: 40,
  name: 40,
  relation: 40,
  phone: 60,
  note: 300,
  place: 120,
  placeDetail: 300,
  area: 10,
  village: 20,
  shelterName: 80,
  shelterAddress: 150,
  plan: 1000,
  care: 500,
  checklist: 80,
} as const

export const COUNT_LIMITS = { members: 20, contacts: 20, care: 20, checklist: 50, shelters: 10, airRaidShelters: 3 } as const

export const CARE_FIELDS = [
  { key: 'allergies', label: '過敏' },
  { key: 'medicines', label: '必要藥品' },
  { key: 'careNotes', label: '照護備註' },
  { key: 'assistive', label: '輔具' },
  { key: 'communication', label: '溝通需求' },
  { key: 'petNeeds', label: '寵物需求' },
] as const satisfies readonly { key: keyof CareNeed; label: Key }[]

/** 不用 crypto.randomUUID：它在非 HTTPS 的區網網址（例如用手機連開發機）不可用。 */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const newMember = (): Member => ({ id: newId(), name: '' })

export const newContact = (): Contact => ({
  id: newId(),
  name: '',
  relation: '',
  phone: '',
  note: '',
  inCompact: true,
})

export const newAirRaidShelter = (): AirRaidShelter => ({ id: newId(), name: '', address: '' })

export const newCare = (): CareNeed => ({
  id: newId(),
  memberId: '',
  allergies: '',
  medicines: '',
  careNotes: '',
  assistive: '',
  communication: '',
  petNeeds: '',
})

export const newChecklistItem = (text = ''): ChecklistItem => ({ id: newId(), text, checked: false })

const DEFAULT_TITLE = '我們家的應變卡' satisfies Key
const BASE_CHECKLIST = ['飲水與食物', '必要藥品', '手電筒', '行動電源與充電線', '紙本聯絡資料', '個人衛生與照護用品'] as const satisfies readonly Key[]

export function createEmptyData(): CardData {
  return {
    title: t(DEFAULT_TITLE),
    confirmedOn: '',
    members: [newMember()],
    contacts: [newContact()],
    outOfAreaContactId: null,
    primaryPlace: { name: '', detail: '' },
    backupPlace: { name: '', detail: '' },
    lostContactPlan: '',
    shelters: [],
    airRaidShelters: [],
    sheltersInCompact: false,
    care: [],
    checklist: BASE_CHECKLIST.map((k) => newChecklistItem(t(k))),
    careInFull: false,
    careInCompact: false,
  }
}

/** 切換語言時，只翻譯使用者沒改過的預設內容；自己填的文字一律不動。沒有變化時回傳原物件。 */
export function translateDefaults(data: CardData): CardData {
  const swap = (text: string, keys: readonly Key[]) => {
    const key = keys.find((k) => allVersions(k).includes(text))
    return key ? t(key) : text
  }
  const title = swap(data.title, [DEFAULT_TITLE])
  const checklist = data.checklist.map((i) => {
    const text = swap(i.text, BASE_CHECKLIST)
    return text === i.text ? i : { ...i, text }
  })
  if (title === data.title && checklist.every((i, n) => i === data.checklist[n])) return data
  return { ...data, title, checklist }
}

const filled = (s: string) => s.trim() !== ''

export const contactHasContent = (c: Contact) => [c.name, c.relation, c.phone, c.note].some(filled)
export const airRaidHasContent = (a: AirRaidShelter) => filled(a.name) || filled(a.address)
export const hasShelters = (d: CardData) => d.shelters.length > 0 || d.airRaidShelters.some(airRaidHasContent)
export const careHasContent = (c: CareNeed) => CARE_FIELDS.some(({ key }) => filled(c[key]))

export function memberLabel(data: CardData, id: string): string {
  if (id === HOUSEHOLD) return t('全家／寵物')
  const i = data.members.findIndex((m) => m.id === id)
  if (i < 0) return t('尚未指定成員')
  return data.members[i].name.trim() || t('成員 {0}（尚未填寫姓名）', i + 1)
}

/** 刪除成員時一併刪除其照護資料，避免敏感資料變成無主或被誤掛到別人身上。 */
export function removeMember(data: CardData, id: string): CardData {
  return {
    ...data,
    members: data.members.filter((m) => m.id !== id),
    care: data.care.filter((c) => c.memberId !== id),
  }
}

export function removeContact(data: CardData, id: string): CardData {
  return {
    ...data,
    contacts: data.contacts.filter((c) => c.id !== id),
    outOfAreaContactId: data.outOfAreaContactId === id ? null : data.outOfAreaContactId,
  }
}

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
