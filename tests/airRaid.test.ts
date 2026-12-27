import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync, gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AIR_RAID_MB, airRaidIn, airRaidKey, dateText, isOld, loadAirRaid, locatedAirRaid, searchAirRaid } from '../src/airRaid'
import raw from '../src/data/air-raid.json?raw'
import { TEXT_LIMITS } from '../src/model'
import { loadShelters } from '../src/shelters'
import { kmOutside, parsePoint, plausible, readVillages } from '../tools/coords.mjs'
import { parseOds, parseXlsx } from '../tools/tables.mjs'
import { looksPersonal, SOURCES, UNAVAILABLE, update } from '../tools/update-air-raid.mjs'

describe('專案內的防空清單', async () => {
  const data = await loadAirRaid()
  const everything = Object.entries(data.counties).flatMap(([c, x]) => Object.keys(x.towns).flatMap((town) => airRaidIn(data, c, town)))

  it('22 縣市不是有清單，就是有沒收錄的原因', async () => {
    const all = Object.keys((await loadShelters()).counties).sort()
    expect([...Object.keys(data.counties), ...Object.keys(data.unavailable)].sort()).toEqual(all)
    expect(data.unavailable).toEqual(UNAVAILABLE)
  })
  it('筆數相符、不重複、放得進備份格式', () => {
    expect(everything).toHaveLength(data.count)
    expect(new Set(everything.map(airRaidKey)).size).toBe(data.count)
    const max = (k: 'name' | 'kind' | 'address' | 'village' | 'note' | 'agency') => everything.reduce((n, s) => Math.max(n, s[k].length), 0)
    expect(max('name')).toBeLessThanOrEqual(TEXT_LIMITS.shelterName)
    expect(max('kind')).toBeLessThanOrEqual(TEXT_LIMITS.shelterName)
    expect(max('address')).toBeLessThanOrEqual(TEXT_LIMITS.shelterAddress)
    expect(max('village')).toBeLessThanOrEqual(TEXT_LIMITS.village)
    expect(max('note')).toBeLessThanOrEqual(TEXT_LIMITS.shelterNote)
    expect(max('agency')).toBeLessThanOrEqual(TEXT_LIMITS.agency)
  })
  it('有座標的筆數和各縣市記錄相符，而且都在台灣', () => {
    const located = locatedAirRaid(data)
    expect(located).toHaveLength(Object.values(data.counties).reduce((n, c) => n + c.located, 0))
    expect(located.every((x) => x.lat > 21.8 && x.lat < 26.5 && x.lng > 118 && x.lng < 122.3)).toBe(true)
  })
  it('沒有電話，也沒有符合規則的個人姓名', () => {
    expect(raw).not.toMatch(/09\d{2}-?\d{3}-?\d{3}(?!\d)|\(?0\d{1,2}\)?-\d{7,8}/)
    expect(everything.filter((s) => looksPersonal(s.name) || looksPersonal(s.kind))).toEqual([])
  })
  it('畫面告知的下載量和實際相差不到 0.1 MB，且低於 3 MB', () => {
    expect(Math.abs(gzipSync(raw).length / 1e6 - Number(AIR_RAID_MB))).toBeLessThan(0.1)
  })
  it('不存在的地區回傳空清單，物件內建的名稱也一樣', () => {
    for (const x of ['虛構縣', 'toString', '__proto__', 'constructor']) {
      expect(airRaidIn(data, x, x)).toEqual([])
      expect(airRaidIn(data, '臺北市', x)).toEqual([])
      expect(airRaidIn(data, '臺北市', '大安區', x)).toEqual([])
    }
  })
  it('有座標的都在所屬縣市內', async () => {
    const villages = await readVillages()
    const outside = locatedAirRaid(data).filter((x) => !(x.item.town ? [villages[x.item.county][x.item.town]] : Object.values(villages[x.item.county])).some((t) => Object.values(t).some((r) => kmOutside([x.lat, x.lng], r) <= 1)))
    expect(outside.map((x) => x.item)).toEqual([])
  })
})

describe('篩選與日期', () => {
  const s = { county: '', town: '', village: '虛構里', name: 'Ａ棟大樓', kind: '', address: '台灣大道1號', note: '', agency: '', dataset: 1, date: '2024', basis: 'stated' as const, downloadedOn: '2026-12-27' }
  it.each<[string, number]>([['', 1], ['臺灣大道', 1], ['a棟　1號', 1], ['虛構里', 1], ['a棟 2號', 0]])('「%s」找到 %i 筆', (q, n) =>
    expect(searchAirRaid([s], q)).toHaveLength(n))
  it('早兩年以上算較舊；只有頁面更新時間時不當成資料日期', () => {
    expect(isOld(s, '2026-01-01')).toBe(true)
    expect(isOld(s, '2025-12-31')).toBe(false)
    expect(isOld({ date: '2020-01-01', basis: 'page' }, '2026-01-01')).toBe(false)
    expect(dateText(s)).toBe('2024')
    expect(dateText({ date: '2026-06-04', basis: 'file' })).toContain('官方未標示')
    expect(dateText({ date: '2026-06-04', basis: 'page' })).toContain('不知道')
  })
})

describe('疑似個人姓名（以下都是虛構或常見示例）', () => {
  it.each(['王小明', '林宅', '張王宅', '公寓-王○明', '透天(王小明)', '王0明(公寓)', '旅社 王小明', '王小明等5戶', '某某公司負責人:甲', '虛構建設股份有限公司王小明', '公寓(王小明7戶)', '呂小民宅', '歐陽小明'])('隱藏：%s', (x) =>
    expect(looksPersonal(x)).toBe(true))
  it.each(['', '民宅', '私人住宅大樓', '林口國小', '王○明診所', '台北火車站', '國宅', '一般住宅', '安和華廈', '高雄商工-莊敬樓', '好望角'])('保留：%s', (x) =>
    expect(looksPersonal(x)).toBe(false))
  it('名稱欄主要填姓名的縣市，看不出是場所就隱藏', () => expect(looksPersonal('好望角', true)).toBe(true))
})

describe('座標', () => {
  it.each<[string[], [number, number] | null]>([
    [['25.1', '121.5'], [25.1, 121.5]],
    [['121.5', '25.1'], [25.1, 121.5]],
    [['23.9 ,120.6'], [23.9, 120.6]],
    [['120°30\'00.0"E', '24°15\'00.0"N'], [24.25, 120.5]],
    [['250000', '2650000'], null],
    [['', '121.5'], null],
    [['35.6', '139.7'], null],
    [[], null],
  ])('%j → %j', (cells, point) => expect(parsePoint(cells)).toEqual(point))
})

describe('座標是否在所屬範圍', () => {
  // 甲區有相距約 10 公里的東里與西里
  const box = (lng: number) => [[239900, lng - 100, 239900, lng + 100, 240100, lng + 100, 240100, lng - 100]]
  const county = { 甲區: { 東里: box(1211000), 西里: box(1210000) } }
  it.each<[string, [number, number], string, string, boolean]>([
    ['村里內', [24, 121], '甲區', '西里', true],
    ['界線外不到 1 公里', [24.015, 121], '甲區', '西里', true],
    ['超出鄉鎮市區', [24.03, 121], '甲區', '西里', false],
    ['同一區但在很遠的另一里', [24, 121], '甲區', '東里', false],
    ['村里對不到時只看鄉鎮市區', [24, 121], '甲區', '虛構里', true],
    ['沒註明鄉鎮市區時看整個縣市', [24, 121], '', '', true],
    ['物件內建的名稱', [24, 121], '甲區', 'toString', true],
  ])('%s', (_n, p, town, village, ok) => expect(plausible(p, county, town, village)).toBe(ok))
})

/** 最小的 ZIP，只放一個檔案 */
function zip(files: Record<string, string>) {
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const body = deflateRawSync(text)
    const n = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(8, 10)
    c.writeUInt32LE(body.length, 20)
    c.writeUInt16LE(n.length, 28)
    c.writeUInt32LE(offset, 42)
    parts.push(local, n, body)
    central.push(c, n)
    offset += 30 + n.length + body.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...parts, ...central, end]))
}

describe('試算表', () => {
  it('ODS：重複欄、空列、跳脫字元', () => {
    const cell = (t: string, extra = '') => `<table:table-cell${extra}><text:p>${t}</text:p></table:table-cell>`
    const xml = `<x><table:table table:name="a"><table:table-row>${cell('甲&amp;乙')}<table:table-cell table:number-columns-repeated="2"/>${cell('<text:span>丙</text:span>')}</table:table-row><table:table-row table:number-rows-repeated="9999"><table:table-cell table:number-columns-repeated="16384"/></table:table-row></table:table></x>`
    expect(parseOds(zip({ 'content.xml': xml }))).toEqual([['甲&乙', '', '', '丙']])
  })
  it('XLSX：共用字串、跳欄、數字', () => {
    expect(parseXlsx(zip({
      'xl/sharedStrings.xml': '<sst><si><t>甲</t></si><si><r><t>乙</t></r><r><t>丙</t></r></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><row r="1"><c r="A1" t="s"><v>1</v></c><c r="C1"><v>12</v></c><c r="D1" t="inlineStr"><is><t>丁</t></is></c></row></worksheet>',
    }))).toEqual([['乙丙', '', '12', '丁']])
  })
  it('不是 ZIP 就說明原因', () => expect(() => parseOds(new TextEncoder().encode('<!doctype html>'))).toThrow('可能下載中斷'))
})

describe('更新腳本', () => {
  let dir = ''
  beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'air-raid-'))))
  afterAll(() => rm(dir, { recursive: true, force: true }))
  /** 22 縣市都用同一種虛構格式，避開各縣市的真實來源 */
  const names = [...SOURCES.map((s: any) => s.county as string)]
  const sources = names.map((county, i) => ({
    county, id: i + 1, agency: '虛構機關', format: 'CSV', host: 'example.gov.tw', min: 10,
    name: '名稱', village: '村里', address: '地址', note: '備註', coords: ['緯度', '經度'], date: () => ({ date: '2026', basis: 'stated' }),
  }))
  const setup = async () => {
    const villages = join(dir, 'villages.json')
    const square = [239800, 1209800, 239800, 1210200, 240200, 1210200, 240200, 1209800]
    await writeFile(villages, JSON.stringify(Object.fromEntries([...names, ...Object.keys(UNAVAILABLE)].map((c) => [c, { 甲區: { 虛構里: [square] } }]))))
    return { villages, output: join(dir, 'out.json') }
  }
  const HEADER = '名稱,村里,地址,備註,緯度,經度'
  const good = (n = 12) => [HEADER, ...Array.from({ length: n }, (_, i) => `虛構場所${i},虛構里,甲區虛構路${i}號,,24.0,121.0`)].join('\n')
  /** @param bad 某個資料集編號要回傳的內容 */
  const get = (bad: Record<number, { csv?: string; license?: string; url?: string; status?: number }> = {}) =>
    (async (url: string | URL) => {
      const u = String(url)
      const id = Number(/(\d+)$/.exec(u)![1])
      const b = bad[id] ?? {}
      if (u.includes('data.gov.tw')) {
        return Response.json({ success: true, result: { license: b.license ?? '1', title: '', notes: '', modifiedDate: '2026-01-01 00:00:00', distribution: [{ resourceFormat: 'CSV', resourceDownloadUrl: b.url ?? `https://example.gov.tw/${id}` }] } })
      }
      return new Response(b.csv ?? good(), { status: b.status ?? 200 })
    }) as typeof fetch
  const now = new Date('2026-12-27T04:00:00Z')

  it('正常時寫出全部縣市；任一縣市失敗就中止、列出是誰，舊檔不變；--keep 才沿用舊資料', async () => {
    const o = await setup()
    const f = await update({ ...o, sources, get: get(), now })
    expect(Object.keys(f.counties)).toHaveLength(names.length)
    expect(f.count).toBe(names.length * 12)
    expect(f.counties[names[0]]).toMatchObject({ downloadedOn: '2026-12-27', count: 12, located: 12, hidden: 0 })
    const before = await readFile(o.output, 'utf8')

    const cases: [Parameters<typeof get>[0], RegExp][] = [
      [{ 1: { status: 403 }, 2: { status: 500 } }, new RegExp(`${names[0]}.*403[\\s\\S]*${names[1]}.*500`)],
      [{ 1: { license: '2' } }, /授權方式/],
      [{ 1: { url: 'https://evil.example/1' } }, /下載主機改為/],
      [{ 1: { url: 'http://example.gov.tw/1' } }, /下載主機改為/],
      [{ 1: { csv: good(5) } }, /少於下限/],
      [{ 1: { csv: good(10) } }, /少一成以上/],
      [{ 1: { csv: good().replace('備註', '附註') } }, /缺少欄位：備註/],
      [{ 1: { csv: good().replace('虛構場所0,', '虛構,場所0,') } }, /有 7 欄，應為 6 欄/],
      [{ 1: { csv: good().replace('0號,,24.0,121.0', '0號,,24.0,121.0,') } }, /有 7 欄，應為 6 欄/],
      [{ 1: { csv: good().replace('0號,,', '0號,已停用,') } }, /沒看過的備註「已停用」/],
      [{ 1: { csv: good().replaceAll('甲區', '乙區') } }, /鄉鎮市區無法辨認/],
      [{ 1: { csv: good().replaceAll('24.0,121.0', ',') } }, /合理的座標/],
      [{ 1: { csv: '<!doctype html>維護中' } }, /找不到欄位/],
      [{ 1: { csv: good().replace('虛構路0號', '虛構路 02-12345678') } }, /電話號碼/],
    ]
    for (const [bad, message] of cases) {
      await expect(update({ ...o, sources, get: get(bad), now })).rejects.toThrow(message)
      expect(await readFile(o.output, 'utf8')).toBe(before)
    }
    const later = new Date('2027-01-02T04:00:00Z')
    const kept = await update({ ...o, sources, get: get({ 1: { status: 403 } }), now: later, keep: [names[0]] })
    expect(kept.counties[names[0]].downloadedOn).toBe('2026-12-27')
    expect(kept.counties[names[1]].downloadedOn).toBe('2027-01-02')
    await expect(update({ ...o, sources: sources.slice(1), get: get(), now })).rejects.toThrow('沒有設定來源')
  })
  it('姓名不寫進檔案，官方的不開放註記保留，遠離該區的座標不採用', async () => {
    const o = await setup()
    const csv = [good(), '王小明,虛構里,甲區虛構巷1號,不對外開放,24.0,121.0', '虛構大樓,虛構里,甲區虛構巷2號,,22.0,120.5'].join('\n')
    const f = await update({ ...o, output: join(dir, 'b.json'), sources, get: get({ 1: { csv } }), now })
    const rows = f.counties[names[0]].towns['甲區']['虛構里']
    expect(JSON.stringify(f)).not.toContain('王小明')
    expect(rows).toContainEqual(['甲區虛構巷1號', 2400000, 12100000, '', '', '不對外開放'])
    expect(rows).toContainEqual(['甲區虛構巷2號', 0, 0, '', '虛構大樓'])
    expect(f.counties[names[0]]).toMatchObject({ hidden: 1, located: 13, count: 14 })
  })
})
