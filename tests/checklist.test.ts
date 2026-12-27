import { describe, expect, it } from 'vitest'
import { buildSections } from '../src/cardView'
import { byCategory, CATEGORY_IDS, SUGGESTION_KEYS, suggestion } from '../src/checklist'
import { buildOfflineHtml } from '../src/exportHtml'
import { GUIDANCE } from '../src/guidance'
import { createEmptyData, newChecklistItem, newSuggestedItem } from '../src/model'
import { stepProgress } from '../src/steps'

const note = (d: ReturnType<typeof createEmptyData>) => stepProgress(d, { kind: 'off' } as never)[4]

describe('建議品項', () => {
  it('每一項都逐字出自已附出處的官方建議', () => {
    const official = GUIDANCE.flatMap((g) => [g.key, ...g.groups.flatMap((x) => x.lines)]).join('\n')
    for (const k of SUGGESTION_KEYS) expect(official, k).toContain(suggestion(k).text)
  })
  it('除了「其他」，每一類都有建議品項；新清單先放一般人都要準備的', () => {
    for (const id of CATEGORY_IDS) expect(SUGGESTION_KEYS.some((k) => suggestion(k).category === id)).toBe(id !== 'other')
    const keys = createEmptyData().checklist.map((i) => i.key)
    expect(keys).toEqual(SUGGESTION_KEYS.filter((k) => !suggestion(k).optional))
    expect(keys).not.toContain('bag-pet')
    expect(createEmptyData().checklist.some((i) => i.checked)).toBe(false)
  })
})

describe('進度與卡片', () => {
  it('只計算清單裡有內容的品項；沒選的不算還缺', () => {
    const d = createEmptyData()
    d.checklist = [newSuggestedItem('bag-water'), { ...newSuggestedItem('bag-food'), checked: true }, newChecklistItem()]
    expect(note(d)).toEqual({ done: false, note: '1 項未準備' })
    d.checklist[0].checked = true
    expect(note(d)).toEqual({ done: true, note: '都已勾選' })
    d.checklist = [newChecklistItem()]
    expect(note(d)).toEqual({ done: false, note: '還沒選品項' })
  })
  it('依類別分組，建議品項在前；沒選的類別與品項不印，精簡版不列清單', () => {
    const d = createEmptyData()
    d.checklist = [
      { ...newChecklistItem(), text: '虛構開罐器', category: 'food' },
      { ...newChecklistItem(), text: '虛構物', category: 'other', checked: true },
      newSuggestedItem('home-water'),
      { ...newSuggestedItem('bag-water'), checked: true },
    ]
    expect(byCategory(d.checklist).map((g) => [g.id, g.items.length])).toEqual([['food', 3], ['other', 1]])
    const section = buildSections(d, 'full').find((s) => s.title === '準備清單')!
    expect(section.entries.map((e) => [e.heading, e.columns, e.fields.map((f) => f.value)])).toEqual([
      ['飲水與食物', true, ['☑ 已準備　飲用水 2 瓶，每瓶 600 毫升', '☐ 未準備　飲用水：每人每日至少準備 3 公升（放在家裡）', '☐ 未準備　虛構開罐器']],
      ['其他', true, ['☑ 已準備　虛構物']],
    ])
    expect(buildSections(d, 'compact').some((s) => s.title === '準備清單')).toBe(false)
    expect(buildOfflineHtml(d, 'full')).toContain('class="entry columns"')
    expect(buildOfflineHtml(d, 'full')).not.toContain('寵物')
  })
})
