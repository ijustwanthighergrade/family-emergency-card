import { afterEach, describe, expect, it } from 'vitest'
import { buildSections, type Section } from '../src/cardView'
import { buildOfflineHtml } from '../src/exportHtml'
import { ALL_MESSAGES, LANGS, pickLang, setLang, t } from '../src/i18n'
import { checklistText } from '../src/checklist'
import { createEmptyData, newChecklistItem, newSuggestedItem, translateDefaults } from '../src/model'
import { paginate } from '../src/paginate'
import { withAirRaid } from './fixtures'

const OTHERS = LANGS.filter((l) => l.code !== 'zh')
afterEach(() => setLang('zh'))

describe('翻譯表', () => {
  it.each(Object.entries(ALL_MESSAGES))('%s', (key, row) => {
    const slots = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join()
    const numbers = (s: string) => (s.match(/\d+/g) ?? []).sort().join()
    row.forEach((text, i) => {
      expect(text.trim(), OTHERS[i].code).not.toBe('')
      // {0} 等內容每種語言都要有，否則姓名、數量會不見
      expect(slots(text), OTHERS[i].code).toBe(slots(key))
      // 標示牌上的「防空避難」刻意保留，其餘不得殘留中文
      expect(text.replace('「防空避難」', ''), OTHERS[i].code).not.toMatch(/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/)
      // 公升、天數、秒數等數字不能翻錯（民國 112 年換成西元除外）
      if (!key.includes('112 年')) expect(numbers(text), OTHERS[i].code).toBe(numbers(key))
    })
  })
  it('內容含 $& 等字元時原樣顯示', () => {
    expect(t('刪除「{0}」？', '$& {1}')).toBe('刪除「$& {1}」？')
  })
})

describe('選擇語言', () => {
  it.each<[string, string[], string]>([
    ['?lang=vi', ['zh-TW'], 'vi'],
    ['?lang=xx', ['th-TH'], 'th'],
    ['?lang=<b>', ['zh-TW'], 'zh'],
    ['', ['zh-CN'], 'zh'],
    ['', ['en-US', 'zh-TW'], 'zh'],
    ['', ['en-US', 'id-ID'], 'id'],
    ['', ['tl-PH'], 'fil'],
    ['', ['en-GB'], 'en'],
    ['', ['ja-JP'], 'en'],
    ['', [], 'zh'],
  ])('%s %j → %s', (search, preferred, lang) => expect(pickLang(search, preferred)).toBe(lang))
})

describe('切換語言後的資料', () => {
  it('只翻譯沒改過的預設內容，來回切換會還原', () => {
    const d = createEmptyData()
    d.checklist = [
      { ...newChecklistItem(), text: '飲水與食物', category: 'food', checked: true },
      { ...newChecklistItem(), text: '虛構自訂項目' },
      newSuggestedItem('bag-water'),
    ]
    setLang('id')
    const id = translateDefaults(d)
    expect(id.title).toBe('Kartu darurat keluarga kami')
    expect(id.checklist[0]).toEqual({ ...d.checklist[0], text: 'Air minum dan makanan' })
    expect(id.checklist[1].text).toBe('虛構自訂項目')
    // 建議品項只存代碼，文字由目前語言產生
    expect(id.checklist[2]).toBe(d.checklist[2])
    expect(checklistText(id.checklist[2])).toBe('2 botol air minum, masing-masing 600 ml.')
    setLang('zh')
    expect(translateDefaults(id)).toEqual(d)
    expect(translateDefaults(d)).toBe(d)
  })
  it.each(OTHERS.map((l) => [l.code, l.tag] as const))('%s：卡片與離線檔只有使用者填的內容是中文，分頁不遺失文字', (code, tag) => {
    setLang(code)
    const d = translateDefaults({ ...withAirRaid(), careInCompact: true, careInFull: true, sheltersInCompact: true })
    d.lostContactPlan = '虛構約定'.repeat(200)
    const text = (s: Section[]) => s.flatMap((x) => x.entries.flatMap((e) => e.fields.map((f) => f.value))).join('')
    const sections = buildSections(d, 'compact')
    expect(text(paginate(sections, d.title).flat())).toBe(text(sections))
    // 續卡標記只加一次
    const labels = paginate(sections, d.title).flat().flatMap((s) => s.entries.flatMap((e) => e.fields.map((f) => f.label ?? '')))
    const mark = t('續・{0}', '')
    for (const l of labels) expect(l.split(mark).length).toBeLessThanOrEqual(2)
    // 剪開小卡後，來源與提醒要和場所在同一張
    const short = { ...withAirRaid(), sheltersInCompact: true }
    for (let n = 1; n <= 10; n++) {
      short.shelters = Array.from({ length: n }, (_, i) => ({ ...short.shelters[0], id: `s${i}` }))
      const entries = paginate(buildSections(short, 'compact'), short.title).flat().flatMap((s) => s.entries)
      const noted = entries.filter((e) => e.fields.some((f) => f.value.includes('2026-12-27') && f.value.endsWith(t('場所不一定開放，以政府當時公告為準。'))))
      expect(noted.map((e) => e.fields[0].value)).toEqual(['虛構國小'])
    }
    // 分頁靠標題判斷是不是同一區，標題不能互為開頭，否則兩種避難地點會混在一起
    const titles = buildSections(d, 'full').map((s) => s.title)
    for (const a of titles) expect(titles.filter((b) => b.startsWith(a))).toEqual([a])
    const html = buildOfflineHtml(translateDefaults({ ...createEmptyData(), careInFull: true }), 'full')
    expect(html).toContain(`<html lang="${tag}"`)
    expect(html.replace(/<style>[\s\S]*<\/style>/, '')).not.toMatch(/[\u4e00-\u9fff]/)
  })
})
