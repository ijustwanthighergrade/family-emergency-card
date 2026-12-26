export const SCHEMA_VERSION = 1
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
  plan: 1000,
  care: 500,
  checklist: 80,
} as const

export const COUNT_LIMITS = { members: 20, contacts: 20, care: 20, checklist: 50 } as const

export const CARE_FIELDS = [
  { key: 'allergies', label: '過敏' },
  { key: 'medicines', label: '必要藥品' },
  { key: 'careNotes', label: '照護備註' },
  { key: 'assistive', label: '輔具' },
  { key: 'communication', label: '溝通需求' },
  { key: 'petNeeds', label: '寵物需求' },
] as const satisfies readonly { key: keyof CareNeed; label: string }[]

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

const BASE_CHECKLIST = ['飲水與食物', '必要藥品', '手電筒', '行動電源與充電線', '紙本聯絡資料', '個人衛生與照護用品']

export function createEmptyData(): CardData {
  return {
    title: '我們家的應變卡',
    confirmedOn: '',
    members: [newMember()],
    contacts: [newContact()],
    outOfAreaContactId: null,
    primaryPlace: { name: '', detail: '' },
    backupPlace: { name: '', detail: '' },
    lostContactPlan: '',
    care: [],
    checklist: BASE_CHECKLIST.map((t) => newChecklistItem(t)),
    careInFull: false,
    careInCompact: false,
  }
}

const filled = (s: string) => s.trim() !== ''

export const contactHasContent = (c: Contact) => [c.name, c.relation, c.phone, c.note].some(filled)
export const careHasContent = (c: CareNeed) => CARE_FIELDS.some(({ key }) => filled(c[key]))

export function memberLabel(data: CardData, id: string): string {
  if (id === HOUSEHOLD) return '全家／寵物'
  const i = data.members.findIndex((m) => m.id === id)
  if (i < 0) return '尚未指定成員'
  return data.members[i].name.trim() || `成員 ${i + 1}（尚未填寫姓名）`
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

export function completionStatus(data: CardData): { label: string; done: boolean }[] {
  return [
    { label: '家庭成員', done: data.members.some((m) => filled(m.name)) },
    { label: '至少一位有電話的聯絡人', done: data.contacts.some((c) => filled(c.phone)) },
    { label: '外地聯絡人', done: data.contacts.some((c) => c.id === data.outOfAreaContactId && filled(c.phone)) },
    { label: '第一集合地點', done: filled(data.primaryPlace.name) },
    { label: '備用集合地點', done: filled(data.backupPlace.name) },
    { label: '聯絡不到時的約定', done: filled(data.lostContactPlan) },
    { label: '最後確認日期', done: filled(data.confirmedOn) },
  ]
}

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
