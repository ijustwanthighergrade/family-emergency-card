import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TEXT_LIMITS } from '../src/model'
import { fullAddress, HAZARDS, loadShelters, shelterKey, allShelterPoints, locatedShelters, otherArea, sheltersIn, type OfficialShelter } from '../src/shelters'
import { parseCsv } from '../tools/tables.mjs'
import { countIssues, ISSUE, kmOutside, readVillages } from '../tools/coords.mjs'
import type { Problem } from '../tools/report.mjs'
import { ISSUES } from '../src/nearby'
import { byDistance } from '../src/nearby'
import { buildShelters, HAZARDS as TOOL_HAZARDS, update } from '../tools/update-shelters.mjs'

describe('專案內的官方清單', async () => {
  const data = await loadShelters()
  const all = Object.entries(data.counties).flatMap(([c, towns]) => Object.keys(towns).flatMap((x) => sheltersIn(data, c, x)))

  it('筆數、縣市與日期完整', () => {
    expect(all).toHaveLength(data.count)
    expect(data.count).toBeGreaterThan(5000)
    expect(Object.keys(data.counties)).toHaveLength(22)
    expect(data.downloadedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('災害類別的順序和更新腳本一致', () => {
    expect(data.hazards).toEqual([...HAZARDS])
    expect(TOOL_HAZARDS).toEqual([...HAZARDS])
  })
  it('沒有管理人欄位或電話', () => {
    const text = JSON.stringify(data)
    expect(text).not.toContain('管理人')
    // 行動電話，以及區碼加七、八碼的市話；地號（0973-0000號）不算
    expect(text).not.toMatch(/09\d{2}-?\d{3}-?\d{3}|\(?0\d{1,2}\)?-\d{7,8}/)
  })
  it('每一筆都放得進備份格式，而且不重複', () => {
    for (const s of all) {
      expect(s.name).not.toBe('')
      expect(s.name.length).toBeLessThanOrEqual(TEXT_LIMITS.shelterName)
      expect(s.address.length).toBeLessThanOrEqual(TEXT_LIMITS.shelterAddress)
      expect(s.village.length).toBeLessThanOrEqual(TEXT_LIMITS.village)
    }
    expect(new Set(all.map(shelterKey)).size).toBe(all.length)
  })
  it('不存在的地區回傳空清單，物件內建的名稱也一樣', () => {
    for (const x of ['虛構縣', 'toString', '__proto__', 'constructor']) {
      expect(sheltersIn(data, x, x)).toEqual([])
      expect(sheltersIn(data, '臺北市', x)).toEqual([])
    }
  })
  it('有座標的都在所屬縣市內；臺北車站附近不會出現高雄的場所', async () => {
    const villages = await readVillages()
    const located = locatedShelters(data)
    const outside = located.filter((x) => !Object.values(villages[(otherArea(x.item) ?? x.item).county]).some((t) => Object.values(t).some((r) => kmOutside([x.lat, x.lng], r) <= 1)))
    expect(outside.map((x) => x.item)).toEqual([])
    const near = byDistance({ lat: 25.0478, lng: 121.517, accuracy: 10 }, located).slice(0, 50)
    expect([...new Set(near.map((x) => x.item.county))].sort()).toEqual(['新北市', '臺北市'])
  })
})

describe('官方資料的問題', async () => {
  const data = await loadShelters()
  const points = allShelterPoints(data)
  const find = (name: string) => points.find((x) => x.item.name === name)!

  it('各類筆數由資料算出來，加起來就是沒列入排序的筆數', async () => {
    expect(ISSUES).toEqual(Object.keys(ISSUE))
    for (const k of ISSUES) expect(points.filter((x) => x.issue === k)).toHaveLength(data.issues[k])
    expect(points.filter((x) => otherArea(x.item))).toHaveLength(data.issues.area)
    expect(countIssues(await readVillages(), points.map((x) => ({ ...x.item, lat: x.lat, lng: ISSUE[x.issue ?? 'missing'] })))).toEqual(data.issues)
    expect(data.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it.each(['台北世貿一館', '台北市世貿三館', '南港展覽館', '復興崗營區'])('%s：清單列在基隆，地址在臺北，座標沒有問題', (name) => {
    const { item, issue } = find(name)
    expect([item.county, otherArea(item)?.county, issue]).toEqual(['基隆市', '臺北市', null])
    expect(fullAddress(item)).toBe(item.address)
  })
  it('官方不公開位置的不當成錯誤，也不輸出座標', () => {
    const p = find('空軍第737戰術戰鬥機聯隊')
    expect(p).toMatchObject({ issue: 'withheld', lat: 0, lng: 0 })
    expect(fullAddress(p.item)).toBe('營區位置恕不敘明')
  })
})

describe('清單所列地區和地址', () => {
  it.each<[string, string, string, object | null, string]>([
    ['基隆市', '中正區', '100台北市信義區虛構路1號', { county: '臺北市', town: '信義區' }, '100台北市信義區虛構路1號'],
    ['臺東縣', '卑南鄉', '台東市虛構路1號', { county: '臺東縣', town: '臺東市' }, '臺東縣 台東市虛構路1號'],
    ['臺北市', '中正區', '中山區虛構路1號', { county: '臺北市', town: '中山區' }, '臺北市 中山區虛構路1號'],
    ['臺北市', '中正區', '中正區虛構路1號', null, '臺北市 中正區虛構路1號'],
    ['臺北市', '中正區', '臺北市中正區虛構路1號', null, '臺北市中正區虛構路1號'],
    ['臺北市', '中正區', '中山區一路1號', null, '臺北市中正區 中山區一路1號'],
    ['臺北市', '', '中山區虛構路1號', null, '臺北市 中山區虛構路1號'],
    ['桃園市', '中壢區', '中壢市虛構路1號', null, '桃園市中壢區 中壢市虛構路1號'],
    ['toString', '中壢區', '1號', null, 'toString中壢區 1號'],
  ])('%s%s｜%s', (county, town, address, other, shown) => {
    expect(otherArea({ county, town, address })).toEqual(other)
    expect(fullAddress({ county, town, village: '', address })).toBe(shown)
  })
})

describe('補上行政區', () => {
  const at = (address: string, extra: Partial<OfficialShelter> = {}) =>
    fullAddress({ county: '臺東縣', town: '虛構鄉', village: '虛構村', name: '', address, hazards: [], ...extra })
  it.each([
    ['1號', '臺東縣虛構鄉虛構村 1號'],
    ['虛構村1號', '臺東縣虛構鄉 虛構村1號'],
    ['虛構鄉虛構村1號', '臺東縣 虛構鄉虛構村1號'],
    ['臺東縣虛構鄉1號', '臺東縣虛構鄉1號'],
    ['台東縣虛構鄉1號', '台東縣虛構鄉1號'],
    ['', ''],
  ])('%s → %s', (raw, shown) => expect(at(raw)).toBe(shown))
  it('沒有鄉鎮市區與村里', () => expect(at('1號', { town: '', village: '' })).toBe('臺東縣 1號'))
})

const HEADER = '序號,縣市及鄉鎮市區,村里,避難收容處所地址,經度,緯度,避難收容處所名稱,預計收容村里,預計收容人數,適用災害類別,管理人姓名,管理人電話,室內,室外,適合避難弱者安置'
const COUNTIES = '基隆市 臺北市 新北市 桃園市 新竹市 新竹縣 苗栗縣 臺中市 彰化縣 南投縣 雲林縣 嘉義市 嘉義縣 臺南市 高雄市 屏東縣 宜蘭縣 花蓮縣 臺東縣 澎湖縣 金門縣 連江縣'.split(' ')
const HAN = [...'甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳']
/** 虛構的 5,500 筆：22 縣市 × 16 區 */
const rows = () =>
  Array.from({ length: 5500 }, (_, i) => [
    String(i + 1), `${COUNTIES[i % 22]}${HAN[Math.floor(i / 22) % 16]}區`, '虛構里', `虛構路${i}號`, '121.001', '24.001', `虛構場所${i}`, '', '10', '"水災,震災"', '虛構管理人', '00-00000000', '是', '否', '是',
  ])
/** 每一區都是同一個方塊：北緯 23.98–24.02、東經 120.98–121.02 */
const SQUARE = [239800, 1209800, 239800, 1210200, 240200, 1210200, 240200, 1209800]
const VILLAGES = Object.fromEntries(COUNTIES.map((c) => [c, Object.fromEntries(HAN.map((h) => [`${h}區`, { 虛構里: [SQUARE] }]))]))
const csv = (r: string[][], header = HEADER) => '\uFEFF' + [header, ...r.map((x) => x.join(','))].join('\r\n') + '\r\n'
const edit = (change: (r: string[][]) => void) => {
  const r = rows()
  change(r)
  return csv(r)
}

describe('更新腳本', () => {
  it('解析引號、逗號、換行', () => {
    expect(parseCsv('\uFEFFa,b\r\n"1,2","他說""好""\n第二行"\r\n\r\n')).toEqual([['a', 'b'], ['1,2', '他說"好"\n第二行']])
    expect(() => parseCsv('a\n"未結束')).toThrow('CSV 不完整')
  })
  it('只留需要的欄位、去除完全重複的列、整理空白', () => {
    const f = buildShelters(edit((r) => {
      r.push([...r[0]])
      r[1][6] = '"虛構\n場所　一"'
    }), '2026-12-27', 0, VILLAGES)
    expect(f.count).toBe(5500)
    expect(JSON.stringify(f)).not.toMatch(/虛構管理人|00-00000000/)
    expect(JSON.stringify(f)).toContain('虛構 場所 一')
    expect(f.counties['基隆市']['甲區'][0]).toEqual(['虛構場所0', '虛構路0號', '虛構里', 3, 2400100, 12100100])
  })
  it('缺漏、超出台灣或離同區其他場所太遠的座標分別記下原因', () => {
    const f = buildShelters(edit((r) => {
      r[0][4] = r[0][5] = ''
      r[1][4] = '139.7'
      r[2][5] = '22.6'
    }), '2026-12-27', 0, VILLAGES)
    const of = (i: number) => Object.values(f.counties).flatMap((t) => Object.values(t).flat()).find((x) => x[0] === `虛構場所${i}`)!.slice(4)
    expect([0, 1, 2, 3].map(of)).toEqual([[0, ISSUE.missing], [0, ISSUE.malformed], [0, ISSUE.town], [2400100, 12100100]])
  })
  it('一區只有一筆而且錯，或整區都錯，都不會被當成合理', () => {
    const [few, all] = ['基隆市甲區', '臺北市甲區']
    const problems: Problem[] = []
    const f = buildShelters(edit((r) => {
      let seen = false
      for (const x of r) {
        if (x[1] === few && seen) x[1] = '基隆市乙區'
        if (x[1] === few || x[1] === all) [x[4], x[5]] = ['120.3', '22.6']
        seen ||= x[1] === few
      }
    }), '2026-12-27', 0, VILLAGES, { problems })
    expect(f.counties['基隆市']['甲區'].map((x) => x.slice(4))).toEqual([[0, ISSUE.town]])
    expect(f.counties['臺北市']['甲區'].length).toBeGreaterThan(10)
    expect(f.counties['臺北市']['甲區'].every((x) => x[4] === 0)).toBe(true)
    expect(problems).toHaveLength(1 + f.counties['臺北市']['甲區'].length)
  })
  it('界線資料沒有的鄉鎮市區要求先更新界線', () =>
    expect(() => buildShelters(edit((r) => (r[0][1] = '基隆市虛構區')), '2026-12-27', 0, VILLAGES)).toThrow('update-villages'))
  it.each<[string, () => string, RegExp]>([
    ['缺少欄位', () => csv(rows(), HEADER.replace('適用災害類別', '災害')), /缺少欄位：適用災害類別/],
    ['筆數太少', () => csv(rows().slice(0, 4000)), /只有 4000 筆/],
    ['欄數不同', () => edit((r) => r[5].pop()), /第 6 筆有 14 欄/],
    ['縣市不認得', () => edit((r) => (r[0][1] = '虛構縣甲區')), /縣市不認得/],
    ['缺一個縣市', () => edit((r) => r.forEach((x) => (x[1] = x[1].replace('連江縣', '金門縣')))), /沒有任何資料：連江縣/],
    ['沒有名稱', () => edit((r) => (r[0][6] = ' ')), /沒有場所名稱/],
    ['新的災害類別', () => edit((r) => (r[0][9] = '虛構災')), /新的災害類別「虛構災」/],
    ['地址大量空白', () => edit((r) => r.slice(0, 100).forEach((x) => (x[3] = ''))), /地址空白的有 100 筆/],
    ['電話混進地址', () => edit((r) => { r[0][3] = '虛構路 02-12345678'; r[0][11] = '02-12345678' }), /管理人電話/],
    ['回傳的是網頁', () => '<!doctype html><title>維護中</title>', /缺少欄位/],
    ['座標大量缺漏', () => edit((r) => r.slice(0, 600).forEach((x) => (x[4] = ''))), /只有 4900 筆有合理的座標/],
    ['空白檔案', () => '', /缺少欄位/],
  ])('拒絕：%s', (_n, make, message) => expect(() => buildShelters(make(), '2026-12-27', 0, VILLAGES)).toThrow(message))
  it('比上一版少一成以上就拒絕', () => {
    expect(() => buildShelters(csv(rows()), '2026-12-27', 6200, VILLAGES)).toThrow('少於下限 5580 筆')
  })

  describe('寫檔', () => {
    let dir = ''
    beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), 'shelters-'))))
    afterEach(() => rm(dir, { recursive: true, force: true }))
    it('異常時舊檔一個位元都不變，也不留暫存檔；正常時可重複執行', async () => {
      const from = join(dir, 'in.csv')
      const villages = join(dir, 'villages.json')
      await writeFile(villages, JSON.stringify(VILLAGES))
      const output = join(dir, 'out.json')
      await writeFile(from, csv(rows()))
      await update({ from, output, villages })
      const good = await readFile(output, 'utf8')
      expect(JSON.parse(good).count).toBe(5500)
      await update({ from, output, villages })
      expect(await readFile(output, 'utf8')).toBe(good)

      await writeFile(from, csv(rows().slice(0, 100)))
      await expect(update({ from, output, villages })).rejects.toThrow('只有 100 筆')
      // Big5 等非 UTF-8 內容
      await writeFile(from, Buffer.from([0xa4, 0xa4, 0xa4, 0xe5]))
      await expect(update({ from, output, villages })).rejects.toThrow()
      expect(await readFile(output, 'utf8')).toBe(good)
      expect((await readdir(dir)).sort()).toEqual(['in.csv', 'out.json', 'villages.json'])
    })
  })
})
