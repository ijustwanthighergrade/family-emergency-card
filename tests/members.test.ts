import { afterEach, describe, expect, it } from 'vitest'
import { buildSections } from '../src/cardView'
import { ALL_MESSAGES, setLang } from '../src/i18n'
import { copyMember, createEmptyData, memberLabel, memberText, newContact, newMember, ROLES, TEXT_LIMITS, type Contact, type Member } from '../src/model'
import { stepProgress } from '../src/steps'

afterEach(() => setLang('zh'))
const member = (patch: Partial<Member>): Member => ({ ...newMember(), ...patch })
const family = (...members: Member[]) => ({ ...createEmptyData(), confirmedOn: '2026-12-27', members })

describe('成員身分', () => {
  it.each<[Partial<Member>, string]>([
    [{ name: ' 小安 ', role: 'daughter' }, '小安（女兒）'],
    [{ name: '小安' }, '小安'],
    [{ role: 'daughter' }, '女兒'],
    [{ role: 'other', roleOther: ' 虛構房客 ' }, '虛構房客'],
    [{ role: 'other' }, ''],
    [{ name: ' ' }, ''],
  ])('%j → 「%s」', (m, text) => expect(memberText(member(m))).toBe(text))

  it('同樣文字的成員加上編號，沒填的也看得出是哪一位', () => {
    const d = family(member({ role: 'son' }), member({ name: '小安', role: 'son' }), member({ role: 'son' }), member({}))
    expect(d.members.map((m) => memberLabel(d, m.id))).toEqual(['兒子（成員 1）', '小安（兒子）', '兒子（成員 3）', '成員 4（尚未填寫）'])
  })
  it('只有身分也算填好；選了「其他」沒寫不算', () => {
    const save = { enabled: false } as any
    expect(stepProgress(family(member({ role: 'pet' })), save)[0].done).toBe(true)
    expect(stepProgress(family(member({ role: 'other' })), save)[0].note).toContain('成員姓名或身分（填一個即可）')
  })
  it('完整版列出身分並跟著語言翻譯，精簡版不列成員', () => {
    const d = family(member({ role: 'mother' }), member({ name: '小安', role: 'other', roleOther: '虛構房客' }))
    setLang('en')
    expect(buildSections(d, 'full')[0].entries.map((e) => e.fields[0].value)).toEqual(['Mother', '小安 (虛構房客)'])
    setLang('zh')
    expect(JSON.stringify(buildSections(d, 'compact'))).not.toContain('媽媽')
  })
})

describe('從家庭成員帶入聯絡人', () => {
  const contact = (patch: Partial<Contact>): Contact => ({ ...newContact(), ...patch })
  it('只帶入成員有填的項目；不同的既有內容列為會換掉，相同或空白的不列', () => {
    const both = member({ name: ' 小安 ', role: 'daughter' })
    expect(copyMember(contact({}), both)).toEqual({ confirm: false, patch: { name: '小安', relation: '女兒' }, added: ['name', 'relation'], replaced: [], kept: [] })
    expect(copyMember(contact({ name: '小安 ', relation: '阿姨' }), both).replaced).toEqual(['relation'])
    expect(copyMember(contact({ name: '虛構甲' }), member({ role: 'father' }))).toEqual({ confirm: true, patch: { relation: '爸爸' }, added: ['relation'], replaced: [], kept: ['name'] })
    expect(copyMember(contact({ relation: '阿姨' }), member({ name: '小安' }))).toEqual({ confirm: true, patch: { name: '小安' }, added: ['name'], replaced: [], kept: ['relation'] })
    expect(copyMember(contact({}), member({ role: 'other', roleOther: ' 虛構房客 ' })).patch).toEqual({ relation: '虛構房客' })
  })
  it.each<[string, Partial<Contact>, Partial<Member>, boolean]>([
    ['空白聯絡人', {}, { name: '小安', role: 'son' }, false],
    ['已有別人的姓名和電話', { name: '王阿姨', phone: '1' }, { name: '小明', role: 'son' }, true],
    ['已有姓名，只帶身分', { name: '王阿姨' }, { role: 'father' }, true],
    ['只有電話', { phone: '1' }, { name: '小明' }, true],
    ['只有備註', { note: '虛構' }, { role: 'father' }, true],
    ['同名，只補關係', { name: '小明', phone: '1' }, { name: '小明', role: 'son' }, false],
    ['同名但關係不同', { name: '小明', relation: '鄰居' }, { name: '小明', role: 'son' }, true],
    ['內容已經相同', { relation: '爸爸', phone: '1' }, { role: 'father' }, false],
  ])('是否先確認：%s', (_n, c, m, ask) => expect(copyMember(contact(c), member(m)).confirm).toBe(ask))
  it('帶入的內容一定放得進聯絡人欄位', () => {
    expect(TEXT_LIMITS.roleOther).toBeLessThanOrEqual(TEXT_LIMITS.relation)
    for (const label of Object.values(ROLES)) for (const text of [label, ...ALL_MESSAGES[label]]) expect(text.length).toBeLessThanOrEqual(TEXT_LIMITS.relation)
  })
  it('只有關係時，卡片用關係當標題', () => {
    const c = contact({ relation: '爸爸', phone: '0900-000-000' })
    const d = { ...family(), contacts: [c], outOfAreaContactId: c.id }
    for (const v of ['full', 'compact'] as const) expect(buildSections(d, v).find((s) => s.title === '緊急聯絡人')!.entries[0].heading).toBe('爸爸【外地聯絡人】')
  })
})
