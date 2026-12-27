import { afterEach, describe, expect, it } from 'vitest'
import { buildSections } from '../src/cardView'
import { setLang } from '../src/i18n'
import { createEmptyData, memberLabel, memberText, newMember, type Member } from '../src/model'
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
