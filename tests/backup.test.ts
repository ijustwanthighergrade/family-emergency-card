import { describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup } from '../src/backup'
import { COUNT_LIMITS, createEmptyData, newMember, newSuggestedItem, removeContact, removeMember, ROLES, SCHEMA_VERSION, TEXT_LIMITS } from '../src/model'
import { legacyCategory, SUGGESTION_KEYS } from '../src/checklist'
import { fictional, withAirRaid, withShelters } from './fixtures'
import v1 from './fixtures/backup-v1.json?raw'

/** 修改序列化後的備份再解析，模擬損壞或被竄改的檔案 */
function tampered(change: (root: any) => void) {
  const root = JSON.parse(serializeBackup(fictional()))
  change(root)
  return parseBackup(JSON.stringify(root))
}
const errorOf = (r: ReturnType<typeof parseBackup>) => (r.ok ? '' : r.error)

describe('備份往返', () => {
  it('匯出後匯入內容完全相同', () => {
    for (const data of [fictional(), withShelters(), withAirRaid(), createEmptyData()]) {
      expect(parseBackup(serializeBackup(data))).toEqual({ ok: true, data })
    }
  })
  it('接受檔頭 BOM', () => {
    expect(parseBackup('\uFEFF' + serializeBackup(fictional())).ok).toBe(true)
  })
  it('填滿介面上限的資料仍可匯入', () => {
    const d = createEmptyData()
    d.members = Array.from({ length: COUNT_LIMITS.members }, () => ({ ...newMember(), name: '字'.repeat(TEXT_LIMITS.name) }))
    d.lostContactPlan = '字'.repeat(TEXT_LIMITS.plan)
    expect(parseBackup(serializeBackup(d)).ok).toBe(true)
  })
})

describe('舊版備份（schemaVersion 1）', () => {
  it('仍可匯入，原有內容不變，避難地點補成空白', () => {
    const old = JSON.parse(v1)
    expect(old.schemaVersion).toBe(1)
    expect(parseBackup(v1)).toEqual({
      ok: true,
      data: { ...old.data, checklist: old.data.checklist.map((c: { text: string }) => ({ ...c, key: '', category: legacyCategory(c.text) })), members: old.data.members.map((m: object) => ({ ...m, role: '', roleOther: '' })), shelters: [], airRaidPicked: [], airRaidShelters: [], sheltersInCompact: false },
    })
  })
  it('匯入後再匯出就是新版，內容相同', () => {
    const r = parseBackup(v1)
    if (!r.ok) throw new Error(r.error)
    const again = serializeBackup(r.data)
    expect(JSON.parse(again).schemaVersion).toBe(SCHEMA_VERSION)
    expect(parseBackup(again)).toEqual(r)
  })
  it('舊版檔案一樣會檢查內容', () => {
    const old = JSON.parse(v1)
    delete old.data.members
    expect(parseBackup(JSON.stringify(old)).ok).toBe(false)
    expect(parseBackup(JSON.stringify({ ...old, data: null })).ok).toBe(false)
  })
})

describe('舊版準備清單（schemaVersion 1–3）', () => {
  const old = (version: number, checklist: object[]) => {
    const { shelters, airRaidPicked, airRaidShelters, sheltersInCompact, ...v1Data } = createEmptyData()
    const data = { ...v1Data, ...(version > 1 && { shelters, airRaidShelters, sheltersInCompact }), ...(version > 2 && { airRaidPicked }), checklist }
    return parseBackup(JSON.stringify({ app: 'family-emergency-card', schemaVersion: version, data }))
  }
  it.each([1, 2, 3])('版本 %i：文字、勾選、順序都保留，只補上類別，不替使用者勾選建議品項', (version) => {
    const items = [
      ['飲水與食物', true, 'food'],
      ['必要藥品', false, 'medicine'],
      ['手電筒', true, 'power'],
      ['行動電源與充電線', false, 'power'],
      ['紙本聯絡資料', true, 'papers'],
      ['個人衛生與照護用品', false, 'hygiene'],
      ['Flashlight', true, 'power'],
      ['手電筒（改過）', true, 'other'],
      ['  ', false, 'other'],
    ] as const
    const r = old(version, items.map(([text, checked], i) => ({ id: `c${i}`, text, checked })))
    if (!r.ok) throw new Error(r.error)
    expect(r.data.checklist).toEqual(items.map(([text, checked, category], i) => ({ id: `c${i}`, key: '', text, checked, category })))
    expect(parseBackup(serializeBackup(r.data))).toEqual(r)
  })
  it('舊版滿 50 項仍可匯入，之後還能加入所有建議品項', () => {
    const r = old(3, Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, text: '字'.repeat(80), checked: false })))
    if (!r.ok) throw new Error(r.error)
    const full = { ...r.data, checklist: [...r.data.checklist, ...SUGGESTION_KEYS.map(newSuggestedItem)] }
    expect(parseBackup(serializeBackup(full))).toEqual({ ok: true, data: full })
    expect(old(3, Array.from({ length: 51 }, (_, i) => ({ id: `c${i}`, text: '', checked: false }))).ok).toBe(false)
  })
  it.each<[string, object]>([
    ['不認得的品項代碼', { key: 'bag-gold', text: '', category: 'food' }],
    ['物件內建的名稱', { key: 'toString', text: '', category: 'food' }],
    ['不認得的類別', { key: '', text: '甲', category: 'toString' }],
    ['缺少類別', { key: '', text: '甲' }],
    ['缺少代碼', { text: '甲', category: 'food' }],
    ['建議品項夾帶文字', { key: 'bag-water', text: '甲', category: 'food' }],
    ['建議品項放錯類別', { key: 'bag-water', text: '', category: 'other' }],
    ['建議品項重複', { key: 'bag-snack', text: '', category: 'food' }],
  ])('版本 4 拒絕：%s', (_n, item) => {
    const data = createEmptyData()
    const root = JSON.parse(serializeBackup(data))
    root.data.checklist.push({ id: 'x', checked: false, ...item })
    expect(parseBackup(JSON.stringify(root)).ok).toBe(false)
  })
})

describe('舊版備份（schemaVersion 2）', () => {
  it('仍可匯入，官方防空清單補成空白，其餘不變', () => {
    const { airRaidPicked: _, ...data } = { ...withShelters(), checklist: [] }
    expect(parseBackup(JSON.stringify({ app: 'family-emergency-card', schemaVersion: 2, data }))).toEqual({ ok: true, data: { ...data, airRaidPicked: [] } })
  })
})

describe('成員身分', () => {
  const change = (patch: object, version = SCHEMA_VERSION) =>
    tampered((r) => {
      r.schemaVersion = version
      Object.assign(r.data.members[0], patch)
    })
  it.each([...Object.keys(ROLES), ''])('接受代碼「%s」', (role) => expect(change({ role })).toMatchObject({ ok: true, data: { members: [{ role }] } }))
  it.each<[string, object]>([
    ['不在清單內的代碼', { role: 'boss' }],
    ['顯示文字', { role: '女兒' }],
    ['物件內建屬性', { role: 'toString' }],
    ['不是文字', { role: 1 }],
    ['缺少身分', { role: undefined }],
    ['缺少自填欄位', { roleOther: undefined }],
    ['自填過長', { role: 'other', roleOther: 'x'.repeat(TEXT_LIMITS.roleOther * 2 + 1) }],
  ])('拒絕：%s', (_n, patch) => expect(errorOf(change(patch))).toMatch(/家庭成員/))
  it.each([1, 2])('版本 %i 一律視為未選擇', (v) =>
    expect(change({ role: 'son', roleOther: 'x' }, v)).toMatchObject({ ok: true, data: { members: [{ role: '', roleOther: '' }] } }))
  it('不是「其他」時不留下自填文字', () =>
    expect(change({ role: 'son', roleOther: '虛構' })).toMatchObject({ ok: true, data: { members: [{ roleOther: '' }] } }))
})

describe('備份裡的官方防空避難處所', () => {
  const change = (edit: (d: any) => void) => {
    const root = JSON.parse(serializeBackup(withAirRaid()))
    edit(root.data)
    return parseBackup(JSON.stringify(root)).ok
  }
  it.each(['2022', '2026-03', '2026-12-01'])('接受資料日期 %s', (date) => expect(change((d) => (d.airRaidPicked[0].date = date))).toBe(true))
  it.each<[string, (d: any) => void]>([
    ['新版缺少欄位', (d) => delete d.airRaidPicked],
    ['過多', (d) => (d.airRaidPicked = Array.from({ length: COUNT_LIMITS.airRaidPicked + 1 }, (_, i) => ({ ...d.airRaidPicked[0], id: `o${i}` })))],
    ['不認得的日期依據', (d) => (d.airRaidPicked[0].basis = 'guess')],
    ['資料日期空白', (d) => (d.airRaidPicked[0].date = '')],
    ['資料日期不存在', (d) => (d.airRaidPicked[0].date = '2026-13')],
    ['資料日期不完整', (d) => (d.airRaidPicked[0].date = '2026-')],
    ['資料日期夾帶文字', (d) => (d.airRaidPicked[0].date = '<b>1</b>')],
    ['資料集編號是文字', (d) => (d.airRaidPicked[0].dataset = '1')],
    ['沒有來源機關', (d) => delete d.airRaidPicked[0].agency],
    ['下載日期空白', (d) => (d.airRaidPicked[0].downloadedOn = '')],
    ['地址過長', (d) => (d.airRaidPicked[0].address = 'x'.repeat(TEXT_LIMITS.shelterAddress * 2 + 1))],
  ])('拒絕：%s', (_n, edit) => expect(change(edit)).toBe(false))
})

describe('備份裡的避難地點', () => {
  const change = (edit: (d: any) => void) => {
    const root = JSON.parse(serializeBackup(withShelters()))
    edit(root.data)
    return parseBackup(JSON.stringify(root)).ok
  }
  it.each<[string, (d: any) => void]>([
    ['新版缺少欄位', (d) => delete d.shelters],
    ['收容處所過多', (d) => (d.shelters = Array.from({ length: COUNT_LIMITS.shelters + 1 }, (_, i) => ({ ...d.shelters[0], id: `s${i}` })))],
    ['防空避難處所過多', (d) => (d.airRaidShelters = Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, name: '', address: '' })))],
    ['不認得的災害類別', (d) => (d.shelters[0].hazards = ['空襲'])],
    ['災害類別不是清單', (d) => (d.shelters[0].hazards = '水災')],
    ['沒有資料日期', (d) => (d.shelters[0].downloadedOn = '')],
    ['精簡版選項不是布林值', (d) => (d.sheltersInCompact = 1)],
  ])('拒絕：%s', (_n, edit) => expect(change(edit)).toBe(false))
})

describe('拒絕不正確的檔案', () => {
  it.each(['', '{', 'null', '[]', '"x"', '{}'])('拒絕 %j', (raw) => {
    expect(parseBackup(raw).ok).toBe(false)
  })
  it('不支援的版本有清楚說明', () => {
    expect(errorOf(tampered((r) => (r.schemaVersion = SCHEMA_VERSION + 1)))).toContain('不支援的備份版本')
    expect(errorOf(tampered((r) => (r.schemaVersion = '1')))).toContain('不支援的備份版本')
  })
  it.each<[string, (r: any) => void]>([
    ['文字欄位是數字', (r) => (r.data.title = 1)],
    ['缺少欄位', (r) => delete r.data.lostContactPlan],
    ['文字過長', (r) => (r.data.lostContactPlan = 'x'.repeat(TEXT_LIMITS.plan * 2 + 1))],
    ['筆數過多', (r) => (r.data.members = Array.from({ length: 21 }, (_, i) => ({ id: `m${i}`, name: '' })))],
    ['陣列是物件', (r) => (r.data.contacts = {})],
    ['布林值是字串', (r) => (r.data.careInFull = 'false')],
    ['不存在的日期', (r) => (r.data.confirmedOn = '2026-02-30')],
    ['日期欄位夾帶 HTML', (r) => (r.data.confirmedOn = '<b>1</b>')],
    ['識別碼重複', (r) => (r.data.contacts[1].id = r.data.contacts[0].id)],
    ['識別碼含特殊字元', (r) => (r.data.checklist[0].id = '"]')],
    ['照護對應到不存在的成員', (r) => (r.data.care[0].memberId = 'nobody')],
    ['外地聯絡人不存在', (r) => (r.data.outOfAreaContactId = 'nobody')],
  ])('%s', (_name, change) => {
    expect(tampered(change).ok).toBe(false)
  })
  it('丟棄未知欄位', () => {
    const r = tampered((x) => {
      x.data.extra = 'x'
      x.data.members[0].extra = 'x'
    })
    expect(r.ok && JSON.stringify(r.data)).not.toContain('extra')
  })
})

describe('刪除時的關聯資料', () => {
  it('刪除成員會一起刪除其照護資料', () => {
    const d = fictional()
    expect(removeMember(d, d.members[0].id).care).toEqual([])
  })
  it('刪除外地聯絡人會清掉標示', () => {
    const d = fictional()
    expect(removeContact(d, d.outOfAreaContactId!).outOfAreaContactId).toBeNull()
  })
})
