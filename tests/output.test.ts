import { describe, expect, it } from 'vitest'
import { buildSections, type Section } from '../src/cardView'
import { buildOfflineHtml } from '../src/exportHtml'
import { COUNT_LIMITS, createEmptyData, newCare, newContact, TEXT_LIMITS, newChecklistItem } from '../src/model'
import { paginate, wrapLines } from '../src/paginate'
import { fictional, withAirRaid, withShelters } from './fixtures'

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
    d.checklist.push({ ...newChecklistItem(), text: EVIL })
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

describe('避難地點', () => {
  const AIR = '防空避難處所（空襲用，家人自填）'
  const OFFICIAL = '避難收容處所（地震、水災等用，官方清單）'
  const all = (s: Section) => JSON.stringify(s)
  const get = (sections: Section[], title: string) => sections.find((s) => s.title === title)!

  it('完整版把集合地點、自填、官方三種分開，自填的不會寫成官方', () => {
    const s = buildSections(withShelters(), 'full')
    expect(all(get(s, '集合地點（家人約定）'))).not.toMatch(/虛構國小|虛構大樓地下室/)
    expect(all(get(s, AIR))).toContain('虛構大樓地下室')
    expect(all(get(s, AIR))).toContain('不是官方確認的資料')
    expect(all(get(s, AIR))).not.toMatch(/虛構國小|消防署/)
    expect(all(get(s, OFFICIAL))).toMatch(/虛構國小.*虛構縣虛構鎮虛構里 虛構路1號.*水災、震災/)
    expect(all(get(s, OFFICIAL))).not.toContain('虛構大樓地下室')
    expect(get(s, OFFICIAL).note).toMatch(/消防署.*2026-12-27 下載.*以政府當時公告為準/)
  })
  it('防空避難處所：官方勾選與自填分開列，各自標明來源', () => {
    const s = buildSections(withAirRaid(), 'full')
    const official = get(s, '防空避難處所（空襲用，官方清單）')
    expect(official.entries[0].fields.map((f) => f.value)).toEqual(['虛構大廈', '虛構住宅', '虛構縣虛構鎮虛構里 虛構路3號', '2026-12-01'])
    // 沒有名稱就列類別，不編名稱；較舊與不開放都看得出來
    expect(official.entries[1].fields.map((f) => f.value)).toEqual(['虛構工廠', '虛構縣虛構鎮虛構里 虛構路4號', '不對外開放', '2022（較舊，請再確認）'])
    // 同一機關只寫一次；日期不同，所以逐處標示
    expect(all(official).split('虛構縣警察局').length).toBe(2)
    expect(official.note).toMatch(/^來源機關：虛構縣警察局。/)
    expect(official.note).toMatch(/2026-12-27 從政府資料開放平臺下載.*以政府當時公告為準/)
    expect(all(official)).not.toMatch(/虛構大樓地下室|虛構國小/)
    expect(all(get(s, AIR))).not.toMatch(/虛構大廈|虛構工廠|警察局/)
    const none = buildSections({ ...withAirRaid(), airRaidShelters: [] }, 'full')
    expect(get(none, AIR)).toBeUndefined()
  })
  it('同一來源只寫一次；機關、資料日期或下載日期不同時分得出來', () => {
    const d = { ...withAirRaid(), sheltersInCompact: true }
    const [a] = d.airRaidPicked
    d.airRaidPicked = [a, { ...a, id: 'b', name: '虛構二館' }, { ...a, id: 'c', name: '虛構三館', agency: '假想市警察局', county: '假想市', date: '2022', address: '', downloadedOn: '2026-01-02' }]
    d.shelters = [d.shelters[0], { ...d.shelters[0], id: 'x', name: '虛構二小', downloadedOn: '2026-01-02' }]
    for (const v of ['full', 'compact'] as const) {
      const s = buildSections(d, v)
      const official = get(s, '防空避難處所（空襲用，官方清單）')
      expect(all(official)).toContain('來源機關：虛構縣警察局（資料日期：2026-12-01）、假想市警察局（資料日期：2022（較舊，請再確認））。')
      expect(all(official).split('虛構縣警察局').length).toBe(2)
      const labels = (i: number) => official.entries[i].fields.map((f) => f.label && `${f.label}：${f.value}`)
      expect(labels(0)).not.toContain('資料日期：2026-12-01')
      expect(labels(0)).toContain('下載日期：2026-12-27')
      expect(labels(2)).toEqual(expect.arrayContaining(['來源機關：假想市警察局', '下載日期：2026-01-02']))
      const shelters = get(s, OFFICIAL)
      expect(shelters.entries.map((e) => e.fields.find((f) => f.label === '下載日期')?.value)).toEqual(['2026-12-27', '2026-01-02'])
      expect(all(shelters).split('消防署').length).toBe(2)
    }
  })
  it('清單所列地區和地址不同時兩個都印，地址不接上錯的地區', () => {
    const d = withShelters()
    d.shelters = [{ ...d.shelters[0], county: '基隆市', town: '中正區', village: '中正里', address: '台北市信義區虛構路1號' }]
    for (const v of ['full', 'compact'] as const) {
      const s = buildSections({ ...d, sheltersInCompact: true }, v).find((x) => x.title.startsWith('避難收容處所'))!
      const text = s.entries[0].fields.map((f) => `${f.label}：${f.value}`).join('\n')
      expect(text).toContain('地址：台北市信義區虛構路1號\n官方清單所列地區：基隆市\n地址寫的地區（和清單不同，請向公所確認）：臺北市')
      expect(text).not.toContain('座標')
    }
  })
  it('官方沒寫地址或災害類別時照實說明', () => {
    const e = get(buildSections(withShelters(), 'full'), OFFICIAL).entries[1]
    expect(e.fields.map((f) => f.value)).toEqual(['虛構活動中心', '官方資料沒有地址', '官方資料未註明'])
  })
  it('官方資料有缺字時加註說明', () => {
    const d = withShelters()
    const note = () => get(buildSections(d, 'full'), OFFICIAL).note
    expect(note()).not.toContain('缺少的字')
    d.shelters[0].name = '虛構?國小'
    expect(note()).toContain('「?」是官方資料原本就缺少的字')
  })
  it('精簡版預設不放；勾選後連來源與提醒一起分頁', () => {
    const d = withShelters()
    const text = () => all(paginate(buildSections(d, 'compact'), '卡').flat() as never)
    expect(text()).not.toMatch(/虛構國小|虛構大樓/)
    d.sheltersInCompact = true
    expect(text()).toMatch(/虛構大樓地下室.*不是官方確認.*虛構國小.*2026-12-27 下載.*以政府當時公告為準/)
  })
  it('沒填時只顯示尚未填寫，不附來源', () => {
    for (const title of [AIR, OFFICIAL]) {
      expect(get(buildSections(createEmptyData(), 'full'), title)).toEqual({ title, entries: [{ fields: [{ value: '尚未填寫', missing: true }] }] })
    }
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
    d.sheltersInCompact = true
    d.shelters = Array.from({ length: COUNT_LIMITS.shelters }, (_, i) => ({
      ...withShelters().shelters[0],
      id: `s${i}`,
      name: fill(TEXT_LIMITS.shelterName),
      address: fill(TEXT_LIMITS.shelterAddress),
    }))
    d.airRaidPicked = Array.from({ length: COUNT_LIMITS.airRaidPicked }, (_, i) => ({
      ...withAirRaid().airRaidPicked[0],
      id: `o${i}`,
      name: fill(TEXT_LIMITS.shelterName),
      address: fill(TEXT_LIMITS.shelterAddress),
    }))
    d.airRaidShelters = Array.from({ length: COUNT_LIMITS.airRaidShelters }, (_, i) => ({
      id: `a${i}`,
      name: fill(TEXT_LIMITS.shelterName),
      address: fill(TEXT_LIMITS.shelterAddress),
    }))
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
