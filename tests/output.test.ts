import { describe, expect, it } from 'vitest'
import { buildSections, type Section } from '../src/cardView'
import { buildOfflineHtml } from '../src/exportHtml'
import { COUNT_LIMITS, createEmptyData, newCare, newContact, TEXT_LIMITS } from '../src/model'
import { paginate, wrapLines } from '../src/paginate'
import { fictional } from './fixtures'

const EVIL = `<script>alert(1)</script><img src=x onerror="alert(1)"></style></title>"'&`

describe('離線 HTML', () => {
  it('所有欄位的 HTML 都被跳脫', () => {
    const d = fictional()
    d.title = EVIL
    d.members[0].name = EVIL
    Object.assign(d.contacts[1], { name: EVIL, relation: EVIL, phone: EVIL, note: EVIL })
    d.primaryPlace = { name: EVIL, detail: EVIL }
    d.backupPlace = { name: EVIL, detail: EVIL }
    d.lostContactPlan = EVIL
    Object.assign(d.care[0], { allergies: EVIL, petNeeds: EVIL })
    d.checklist[0].text = EVIL
    d.careInFull = d.careInCompact = true
    for (const v of ['full', 'compact'] as const) {
      const html = buildOfflineHtml(d, v)
      expect(html).not.toMatch(/<script|<img/i)
      expect(html.match(/<\/style>/g)).toHaveLength(1)
      expect(html.match(/<\/title>/g)).toHaveLength(1)
      expect(html).toContain('&lt;script&gt;')
    }
  })
  it('不引用任何外部資源', () => {
    const html = buildOfflineHtml(fictional(), 'full')
    expect(html).toContain('.pocket')
    expect(html).not.toMatch(/https?:|\bsrc=|\bhref=|url\(|@import/i)
  })
  it('照護資訊只出現在選擇納入的版本', () => {
    const d = fictional()
    const has = (v: 'full' | 'compact') => /虛構過敏原|虛構藥品|個別照護需求/.test(buildOfflineHtml(d, v))
    expect([has('full'), has('compact')]).toEqual([false, false])
    d.careInFull = true
    expect([has('full'), has('compact')]).toEqual([true, false])
    d.careInFull = false
    d.careInCompact = true
    expect([has('full'), has('compact')]).toEqual([false, true])
  })
})

describe('卡片內容', () => {
  it('空白資料只顯示尚未填寫', () => {
    const contacts = buildSections(createEmptyData(), 'full').find((s) => s.title === '緊急聯絡人')!
    expect(contacts.entries).toEqual([{ fields: [{ value: '尚未填寫', missing: true }] }])
  })
  it('外地聯絡人排最前，未勾選者不進精簡卡', () => {
    const [contacts] = buildSections(fictional(), 'compact')
    expect(contacts.entries).toHaveLength(1)
    expect(contacts.entries[0].heading).toBe('虛構阿姨（阿姨）【外地聯絡人】')
  })
})

describe('隨身卡分頁', () => {
  /** 去除續卡加上的標記後，依序接回所有欄位值 */
  const allText = (sections: Section[]) =>
    sections.flatMap((s) => s.entries.flatMap((e) => e.fields.map((f) => f.value))).join('')

  it('斷行不遺失任何字元', () => {
    for (const s of ['', '\n\n', 'a b  c\n', '中文 mixed 中文\n'.repeat(20), 'x'.repeat(200), '👨‍👩‍👧‍👦'.repeat(40)]) {
      expect(wrapLines(s).join('')).toBe(s)
    }
  })
  it('只填必要欄位時一張就夠，一般內容約兩張', () => {
    const d = fictional()
    expect(paginate(buildSections(d, 'compact'), '卡')).toHaveLength(2)
    d.primaryPlace.detail = ''
    d.lostContactPlan = '先聯絡虛構阿姨。'
    expect(paginate(buildSections(d, 'compact'), '卡')).toHaveLength(1)
  })
  it.each([
    ['中文', '字'],
    ['英文長字串', 'W'],
    ['混合換行', '集合 at gate B\n'],
    ['表情符號', '👨‍👩‍👧‍👦'],
  ])('欄位填滿上限時分成多張且內容完整：%s', (_n, unit) => {
    const fill = (n: number) => unit.repeat(Math.max(1, Math.floor(n / unit.length)))
    const d = fictional()
    d.careInCompact = true
    d.contacts = Array.from({ length: COUNT_LIMITS.contacts }, () => ({
      ...newContact(),
      name: fill(TEXT_LIMITS.name),
      relation: fill(TEXT_LIMITS.relation),
      phone: fill(TEXT_LIMITS.phone),
    }))
    d.outOfAreaContactId = null
    d.primaryPlace = { name: fill(TEXT_LIMITS.place), detail: fill(TEXT_LIMITS.placeDetail) }
    d.lostContactPlan = fill(TEXT_LIMITS.plan)
    d.care = [{ ...newCare(), memberId: d.members[0].id, allergies: fill(TEXT_LIMITS.care), petNeeds: fill(TEXT_LIMITS.care) }]
    const sections = buildSections(d, 'compact')
    const cards = paginate(sections, fill(TEXT_LIMITS.title))
    expect(cards.length).toBeGreaterThan(5)
    expect(allText(cards.flat())).toBe(allText(sections))
    // 每一段照護內容都看得出是誰的
    const care = cards.flat().filter((s) => s.title.startsWith('個別照護需求'))
    expect(care.length).toBeGreaterThan(0)
    for (const e of care.flatMap((s) => s.entries)) expect(e.heading).toBe('虛構小安')
  })
})
