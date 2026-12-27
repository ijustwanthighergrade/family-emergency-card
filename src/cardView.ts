import { dateText, isOld, type OfficialAirRaid } from './airRaid'
import { getLang, t } from './i18n'
import { airRaidHasContent, CARE_FIELDS, careHasContent, contactHasContent, memberLabel, memberText, type CardData } from './model'
import { byCategory, CATEGORIES, checklistText } from './checklist'
import { fullAddress, hasMissingChar, otherArea } from './shelters'

/** 卡片的中介結構。預覽、列印、離線 HTML 都由這裡產生，確保三者內容一致。 */
export type Variant = 'full' | 'compact'

export interface Field {
  label?: string
  value: string
  missing?: boolean
  /** 電話號碼：盡量整組移到下一行，不從中間斷開 */
  phone?: boolean
  /** 準備清單的勾選狀態：畫面只顯示勾選框，狀態由替代文字報讀 */
  checked?: boolean
  /** 官方中文原文：介面是其他語言時，仍標明這段是中文 */
  zh?: boolean
  /** 說明文字，裡面可能夾著中文的機關名稱 */
  note?: boolean
}

export interface Entry {
  heading?: string
  fields: Field[]
  /** 一列兩項，節省紙張；寬度不夠時自動變一欄 */
  columns?: boolean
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

/** 中文句子直接相接，其他語言中間要空一格 */
const sentences = (...s: string[]) => s.join(getLang() === 'zh' ? '' : ' ')

/**
 * 加上來源與提醒；沒有內容時不加。隨身卡分頁只處理 entries，
 * 所以精簡版把說明接在最後一處場所後面：一起印出來，小卡剪開後也不會只剩說明。
 */
function withNote(section: Section, note: string, compact: boolean): Section {
  if (!section.entries.length) return { ...section, entries: orMissing([]) }
  if (!compact) return { ...section, note }
  const last = section.entries[section.entries.length - 1]
  return { ...section, entries: [...section.entries.slice(0, -1), { ...last, fields: [...last.fields, { value: note, note: true }] }] }
}

/** 清單所列地區和地址不同時兩個都印，並請使用者確認。座標不印在卡片上，所以座標的問題也不印。 */
function areaFields(s: Parameters<typeof otherArea>[0]): Field[] {
  const other = otherArea(s)
  if (!other) return []
  const [listed, stated] = other.county === s.county ? [s.county + s.town, other.county + other.town] : [s.county, other.county]
  return [field(t('官方清單所列地區'), listed, { zh: true }), field(t('地址寫的地區（和清單不同，請向公所確認）'), stated, { zh: true })]
}

export function buildSections(data: CardData, variant: Variant): Section[] {
  const compact = variant === 'compact'

  const members: Section = {
    title: t('家庭成員'),
    entries: orMissing(
      data.members.filter(memberText).map((m) => ({ fields: [{ value: memberLabel(data, m.id) }] })),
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
            // 只有關係時（例如「爸爸」）直接用關係當標題
            (c.name.trim()
              ? c.name.trim() + (c.relation.trim() ? t('（{0}）', c.relation.trim()) : '')
              : c.relation.trim() || t('（姓名尚未填寫）')) +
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

  // 分開列：家人約定的集合地點、防空避難處所（官方清單與自填再分開）、官方清單的收容處所
  const always = t('場所不一定開放，以政府當時公告為準。')
  const airRaid = data.airRaidShelters.filter(airRaidHasContent)
  const shelterDownloads = [...new Set(data.shelters.map((s) => s.downloadedOn))].sort()
  const dates = shelterDownloads.join(t('、'))
  const sourceDate = (s: OfficialAirRaid) => (isOld(s) ? t('{0}（較舊，請再確認）', dateText(s)) : dateText(s))
  const agencies = [...new Set(data.airRaidPicked.map((s) => s.agency))]
  const datesOf = (agency: string) => [...new Set(data.airRaidPicked.filter((s) => s.agency === agency).map(sourceDate))]
  const downloads = [...new Set(data.airRaidPicked.map((s) => s.downloadedOn))].sort()
  const official: Section = {
    title: t('防空避難處所（空襲用，官方清單）'),
    entries: data.airRaidPicked.map((s) => ({
      fields: [
        ...(s.name ? [field(t('名稱'), s.name, { zh: true })] : []),
        // 小卡空間有限，有名稱時就不再列類別
        ...(s.kind && !(compact && s.name) ? [field(t('類別'), s.kind, { zh: true })] : []),
        s.address ? field(t('地址'), fullAddress(s), { zh: true }) : { label: t('地址'), value: t('官方資料沒有地址'), missing: true },
        ...areaFields(s),
        ...(s.note ? [field(t('官方備註'), s.note, { zh: true })] : []),
        // 機關寫在說明裡一次；分不出是哪個機關或哪一天的才逐處標示
        ...(!s.address && agencies.length > 1 ? [field(t('來源機關'), s.agency, { zh: true })] : []),
        ...(datesOf(s.agency).length > 1 ? [{ label: t('資料日期'), value: sourceDate(s) }] : []),
        ...(downloads.length > 1 ? [{ label: t('下載日期'), value: s.downloadedOn }] : []),
      ],
    })),
  }
  const shelterSections: Section[] = [
    ...(official.entries.length
      ? [
          withNote(
            official,
            sentences(
              t(
                '來源機關：{0}。',
                agencies
                  .map((a) => (datesOf(a).length > 1 ? a : a + t('（{0}）', t('{0}：', t('資料日期')) + datesOf(a)[0])))
                  .join(t('、')),
              ),
              t('{0} 從政府資料開放平臺下載。', downloads.join(t('、'))),
              ...(!compact && data.airRaidPicked.some((s) => hasMissingChar({ ...s, name: s.name + s.kind }))
                ? [t('名稱或地址裡的「?」是官方資料原本就缺少的字。')]
                : []),
              always,
            ),
            compact,
          ),
        ]
      : []),
    // 官方清單和自填都沒有時，才顯示「尚未填寫」
    ...(official.entries.length && !airRaid.length ? [] : [withNote(
      {
        title: t('防空避難處所（空襲用，家人自填）'),
        entries: airRaid.map((a) => ({ fields: [field(t('名稱'), a.name), field(t('地址'), a.address)] })),
      },
      sentences(t('由家人自行查詢填寫，不是官方確認的資料。'), always),
      compact,
    )]),
    withNote(
      {
        title: t('避難收容處所（地震、水災等用，官方清單）'),
        entries: data.shelters.map((s) => ({
          fields: [
            field(t('名稱'), s.name, { zh: true }),
            s.address ? field(t('地址'), fullAddress(s), { zh: true }) : { label: t('地址'), value: t('官方資料沒有地址'), missing: true },
            ...areaFields(s),
            { label: t('適用災害'), value: s.hazards.map((h) => t(h)).join(t('、')) || t('官方資料未註明') },
            ...(shelterDownloads.length > 1 ? [{ label: t('下載日期'), value: s.downloadedOn }] : []),
          ],
        })),
      },
      compact
        ? sentences(t('資料：內政部消防署「避難收容處所點位檔」，{0} 下載。', dates), always)
        : sentences(
            t('資料來源：內政部消防署「避難收容處所點位檔」，{0} 下載，依政府資料開放授權條款第 1 版使用。', dates),
            always,
            ...(data.shelters.some(hasMissingChar) ? [t('名稱或地址裡的「?」是官方資料原本就缺少的字。')] : []),
          ),
      compact,
    ),
  ]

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

  if (compact) return [contacts, places, plan, ...(data.sheltersInCompact ? shelterSections : []), ...care]

  const checklist: Section = {
    title: t('準備清單'),
    entries: orMissing(
      byCategory(data.checklist).map(({ id, items }) => ({
        heading: t(CATEGORIES[id]),
        fields: items.map((i) => ({ value: checklistText(i), checked: i.checked })),
        columns: true,
      })),
    ),
    note: t('清單用來提醒準備進度，不代表勾滿就能確保安全。'),
  }
  return [members, contacts, places, plan, ...shelterSections, ...care, checklist]
}
