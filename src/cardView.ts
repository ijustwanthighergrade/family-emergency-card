import { t } from './i18n'
import { CARE_FIELDS, careHasContent, contactHasContent, memberLabel, type CardData } from './model'

/** 卡片的中介結構。預覽、列印、離線 HTML 都由這裡產生，確保三者內容一致。 */
export type Variant = 'full' | 'compact'

export interface Field {
  label?: string
  value: string
  missing?: boolean
  /** 電話號碼：盡量整組移到下一行，不從中間斷開 */
  phone?: boolean
}

export interface Entry {
  heading?: string
  fields: Field[]
}

export interface Section {
  title: string
  entries: Entry[]
  note?: string
}

export const missingText = () => t('尚未填寫')

const field = (label: string | undefined, raw: string, extra?: Partial<Field>): Field => {
  const value = raw.trim()
  return value ? { label, value, ...extra } : { label, value: missingText(), missing: true }
}

const optional = (label: string, raw: string): Field[] => (raw.trim() ? [field(label, raw)] : [])

const orMissing = (entries: Entry[]): Entry[] =>
  entries.length ? entries : [{ fields: [{ value: missingText(), missing: true }] }]

export function buildSections(data: CardData, variant: Variant): Section[] {
  const compact = variant === 'compact'

  const members: Section = {
    title: t('家庭成員'),
    entries: orMissing(
      data.members.filter((m) => m.name.trim()).map((m) => ({ fields: [{ value: m.name.trim() }] })),
    ),
  }

  // 外地聯絡人排最前面，失聯時最先需要看到
  const contacts: Section = {
    title: t('緊急聯絡人'),
    entries: orMissing(
      data.contacts
        .filter((c) => contactHasContent(c) && (!compact || c.inCompact))
        .sort((a, b) => Number(b.id === data.outOfAreaContactId) - Number(a.id === data.outOfAreaContactId))
        .map((c) => ({
          heading:
            (c.name.trim() || t('（姓名尚未填寫）')) +
            (c.relation.trim() ? t('（{0}）', c.relation.trim()) : '') +
            (c.id === data.outOfAreaContactId ? t('【外地聯絡人】') : ''),
          fields: [field(t('電話'), c.phone, { phone: true }), ...(compact ? [] : optional(t('備註'), c.note))],
        })),
    ),
  }

  const places: Section = {
    title: t('集合地點（家人約定）'),
    entries: [
      { fields: [field(t('第一地點'), data.primaryPlace.name), ...optional(t('說明'), data.primaryPlace.detail)] },
      { fields: [field(t('備用地點'), data.backupPlace.name), ...optional(t('說明'), data.backupPlace.detail)] },
    ],
    note: compact ? undefined : t('集合地點由家人自行約定，不是官方確認的避難場所。實際移動請依現場安全狀況與官方指示。'),
  }

  const plan: Section = {
    title: t('聯絡不到彼此時'),
    entries: [{ fields: [field(undefined, data.lostContactPlan)] }],
  }

  const includeCare = compact ? data.careInCompact : data.careInFull
  const care: Section[] = includeCare
    ? [
        {
          title: t('個別照護需求'),
          entries: orMissing(
            data.care.filter(careHasContent).map((c) => ({
              heading: memberLabel(data, c.memberId),
              fields: CARE_FIELDS.flatMap(({ key, label }) => optional(t(label), c[key])),
            })),
          ),
          note: compact ? undefined : t('由家庭自行填寫，不是醫療建議。'),
        },
      ]
    : []

  if (compact) return [contacts, places, plan, ...care]

  const checklist: Section = {
    title: t('準備清單'),
    entries: orMissing(
      data.checklist
        .filter((i) => i.text.trim())
        .map((i) => ({ fields: [{ value: t(i.checked ? '☑ 已準備　{0}' : '☐ 未準備　{0}', i.text.trim()) }] })),
    ),
    note: t('清單用來提醒準備進度，不代表勾滿就能確保安全。'),
  }
  return [members, contacts, places, plan, ...care, checklist]
}
