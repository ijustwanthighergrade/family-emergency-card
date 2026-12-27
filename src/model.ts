import { allVersions, t, type Key } from './i18n'
import { LEGACY_KEYS, suggestion, SUGGESTION_KEYS, type Category, type ChecklistItem, type SuggestionKey } from './checklist'
import type { Hazard } from './shelters'

/** 2：加入避難地點。3：防空避難處所可從官方清單勾選，成員可選身分。4：準備清單分類別，建議品項存代碼。舊版備份檔與草稿仍可讀取，見 backup.ts。 */
export const SCHEMA_VERSION = 4
export const APP_ID = 'family-emergency-card'

/** 照護需求可對應某位成員，或整個家庭（例如寵物）。空字串代表尚未選擇。 */
export const HOUSEHOLD = 'household'

/** 成員的身分。存代碼，畫面上的文字跟著語言走；自己填的（other）不翻譯。 */
export const ROLES = {
  father: '爸爸',
  mother: '媽媽',
  spouse: '配偶／伴侶',
  son: '兒子',
  daughter: '女兒',
  grandfather: '爺爺／外公',
  grandmother: '奶奶／外婆',
  brother: '兄弟',
  sister: '姊妹',
  relative: '其他親戚',
  caregiver: '看護／幫傭',
  roommate: '室友／同住的人',
  pet: '寵物',
  other: '其他（自己填）',
} as const satisfies Record<string, Key>
export type Role = keyof typeof ROLES
export const isRole = (v: unknown): v is Role => typeof v === 'string' && Object.hasOwn(ROLES, v)

export interface Member {
  id: string
  name: string
  /** 空字串代表未選擇 */
  role: Role | ''
  /** 只有 role 是 other 時才有內容 */
  roleOther: string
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

export const AIR_RAID_BASES = ['stated', 'file', 'page'] as const
/** date 的依據。stated：官方標示的資料日期；file：檔案更新日期；page：都沒有，只知道官方網頁何時更新 */
export type AirRaidBasis = (typeof AIR_RAID_BASES)[number]

/** 從各縣市官方清單勾選的防空避難處所，和自己填的 AirRaidShelter 分開存，才不會混淆。 */
export interface PickedAirRaid {
  id: string
  county: string
  /** 官方地址看不出鄉鎮市區時為空字串 */
  town: string
  village: string
  /** 很多縣市沒有名稱，照實留空 */
  name: string
  kind: string
  address: string
  /** 官方備註，例如「不對外開放」 */
  note: string
  agency: string
  /** 政府資料開放平臺的資料集編號 */
  dataset: number
  /** YYYY、YYYY-MM 或 YYYY-MM-DD，意義見 basis */
  date: string
  basis: AirRaidBasis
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
  airRaidPicked: PickedAirRaid[]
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
  roleOther: 20,
  relation: 40,
  phone: 60,
  note: 300,
  place: 120,
  placeDetail: 300,
  area: 10,
  village: 20,
  shelterName: 80,
  shelterAddress: 150,
  shelterNote: 20,
  agency: 40,
  plan: 1000,
  care: 500,
  checklist: 80,
} as const

/** checklist 是自訂品項的上限；建議品項每種最多一個，不另外限制 */
export const COUNT_LIMITS = { members: 20, contacts: 20, care: 20, checklist: 50, shelters: 10, airRaidPicked: 10, airRaidShelters: 3 } as const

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

export const newMember = (): Member => ({ id: newId(), name: '', role: '', roleOther: '' })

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

export const newChecklistItem = (category: Category = 'other'): ChecklistItem => ({ id: newId(), key: '', text: '', category, checked: false })
export const newSuggestedItem = (key: SuggestionKey): ChecklistItem => ({
  id: newId(),
  key,
  text: '',
  category: suggestion(key).category,
  checked: false,
})

const DEFAULT_TITLE = '我們家的應變卡' satisfies Key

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
    airRaidPicked: [],
    airRaidShelters: [],
    sheltersInCompact: false,
    care: [],
    checklist: SUGGESTION_KEYS.filter((k) => !suggestion(k).optional).map(newSuggestedItem),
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
    const text = i.key ? i.text : swap(i.text, LEGACY_KEYS)
    return text === i.text ? i : { ...i, text }
  })
  if (title === data.title && checklist.every((i, n) => i === data.checklist[n])) return data
  return { ...data, title, checklist }
}

const filled = (s: string) => s.trim() !== ''

export const contactHasContent = (c: Contact) => [c.name, c.relation, c.phone, c.note].some(filled)
export const airRaidHasContent = (a: AirRaidShelter) => filled(a.name) || filled(a.address)
export const hasShelters = (d: CardData) => d.shelters.length > 0 || d.airRaidPicked.length > 0 || d.airRaidShelters.some(airRaidHasContent)
export const careHasContent = (c: CareNeed) => CARE_FIELDS.some(({ key }) => filled(c[key]))

/** 身分的文字。沒選，或選了「其他」但沒填，都是空字串。 */
export const roleText = (m: Member) => (m.role === 'other' ? m.roleOther.trim() : m.role && t(ROLES[m.role]))

/** 「小安（女兒）」；只填一項就只有那一項，都沒填是空字串 */
export function memberText(m: Member): string {
  const name = m.name.trim()
  const role = roleText(m)
  return name && role ? name + t('（{0}）', role) : name || role
}

export function memberLabel(data: CardData, id: string): string {
  if (id === HOUSEHOLD) return t('全家／寵物')
  const i = data.members.findIndex((m) => m.id === id)
  if (i < 0) return t('尚未指定成員')
  const text = memberText(data.members[i])
  if (!text) return t('成員 {0}（尚未填寫）', i + 1)
  // 文字相同就加上編號，才分得出是哪一位
  const same = data.members.filter((m) => memberText(m) === text).length > 1
  return same ? text + t('（{0}）', t('成員 {0}', i + 1)) : text
}

/**
 * 把成員的姓名與身分複製到聯絡人（只複製這一次，之後各自獨立）。成員沒填的那一項不動。
 * replaced 是會被換掉的既有內容，added 是填進空白欄位的，kept 是成員沒有資料而保留的。
 * confirm：聯絡人已有內容，而且看不出是同一人，帶入後可能變成新姓名配舊電話。
 */
export function copyMember(c: Contact, m: Member) {
  const from = { name: m.name.trim(), relation: roleText(m) }
  const keys = ['name', 'relation'] as const
  const changed = keys.filter((k) => from[k] && c[k].trim() !== from[k])
  const samePerson = from.name !== '' && c.name.trim() === from.name
  const replaced = changed.filter((k) => filled(c[k]))
  return {
    confirm: changed.length > 0 && (replaced.length > 0 || (!samePerson && contactHasContent(c))),
    added: changed.filter((k) => !filled(c[k])),
    replaced,
    patch: Object.fromEntries(keys.filter((k) => from[k]).map((k) => [k, from[k]])) as Partial<Pick<Contact, 'name' | 'relation'>>,
    kept: keys.filter((k) => !from[k] && filled(c[k])),
  }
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
