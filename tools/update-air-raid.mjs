/**
 * 更新各縣市防空避難處所清單（src/data/air-raid.json）。
 *
 *   npm run update:air-raid                       下載全部縣市
 *   npm run update:air-raid -- --keep 花蓮縣      這個縣市暫時抓不到時，保留專案裡原有的資料與日期
 *   加上 --report 資料夾                          另外產生官方資料問題清單（CSV），供回報用
 *
 * 每個縣市的格式都不同，差異集中在 SOURCES。先向政府資料開放平臺查目前的下載網址與授權，再下載檔案。
 * 任何一個縣市的任何檢查不通過就中止，舊資料不變，並列出所有失敗的縣市：
 * 不會有縣市悄悄消失，也不會悄悄混進舊資料。
 *
 * 只取名稱、類別、村里、地址、開放狀況備註。疑似個人姓名的名稱不收錄，原始檔不寫進專案。
 */
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import { checkPoint, countIssues, describeIssues, ISSUE, pack, readVillages } from './coords.mjs'
import { writeReport } from './report.mjs'
import { parseCsv, parseOds, parseXlsx } from './tables.mjs'

const OUTPUT = fileURLToPath(new URL('../src/data/air-raid.json', import.meta.url))
const API = 'https://data.gov.tw/api/v2/rest/dataset/'
// 官方主機可能拒絕沒有瀏覽器 User-Agent 的請求
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

// 嘉義縣主機的 DHE 金鑰太短，Node 會拒絕連線；不用這類加密方式就會改用較強的。憑證驗證維持開啟
tls.DEFAULT_CIPHERS += ':!DHE'

/** 字數上限和 src/model.ts 的 TEXT_LIMITS 相同，超過就代表格式變了 */
const MAX = { name: 80, kind: 80, address: 150, village: 20 }

/**
 * 沒有收錄的縣市與原因；畫面會照原因說明。
 * none：查不到公開清單。blocked：有公開清單，但官方網站擋下程式下載。
 */
export const UNAVAILABLE = {
  雲林縣: 'blocked', // 資料集 37544，下載主機要求通過瀏覽器驗證，不繞過
  金門縣: 'none', // 資料集 151006 已由提供機關下架
}

/** 資料日期的依據。stated：官方標示；file：主機記錄的檔案更新時間；page：都沒有，只知道資料集頁面何時更新 */
const roc = (y, m, d) => [String(Number(y) + 1911), m, d].filter(Boolean).map((x) => x.padStart(2, '0')).join('-')
/** @param {(c: Context) => string | undefined} text @param {RegExp} pattern 依序擷取民國年、月、日 */
const stated = (text, pattern) => (c) => {
  const m = pattern.exec(text(c) ?? '')
  return m && { date: roc(m[1], m[2], m[3]), basis: 'stated' }
}
const fileDate = (c) => c.lastModified && { date: taipeiDate(new Date(c.lastModified)), basis: 'file' }
const pageDate = (c) => ({ date: c.meta.modifiedDate.slice(0, 10), basis: 'page' })
const covered = (key) => (c) => c.meta[key] && { date: c.meta[key], basis: 'stated' }
const fileName = (c) => c.fileName
const resource = (c) => c.resource.resourceDescription

const join = (parts) => (get) =>
  parts
    .map(([column, unit]) => {
      const v = get(column)
      return v && v !== 'N/A' ? v + (unit && !v.endsWith(unit) ? unit : '') : ''
    })
    .join('')
/** 門牌拆成多欄的縣市，依門牌順序接回，附號寫成「之 n」 */
const plate = (street, lane, alley, number, sub) => (get) =>
  join([[street], [lane, '巷'], [alley, '弄'], [number, '號']])(get) + (get(sub) ? `之${get(sub).replace(/^之/, '')}` : '')

/** 桃園市的檔案只有行政區代碼；對照後會再用村里檢查一次 */
const TAOYUAN = {
  '010': '桃園區', '020': '中壢區', '030': '大溪區', '040': '楊梅區', '050': '蘆竹區', '060': '大園區', '070': '龜山區',
  '080': '八德區', '090': '龍潭區', 100: '平鎮區', 110: '新屋區', 120: '觀音區', 130: '復興區',
}

/**
 * min 是合理的最少筆數（去除重複前），約為 2026-12 筆數的八成。
 * kind／name 依官方欄名對應；有些縣市的「類別」其實填的是場所名稱，照原樣放在類別，不改稱名稱。
 * coords：座標欄，一欄或兩欄都可以，順序不拘（新北市的欄名標反了）。花蓮縣這份清單沒有座標。
 * notes：備註欄可以出現的內容。沒列到的一律中止，避免漏看「停用」之類的新標示。
 */
/** 官方編號的欄名，前面的優先；只用在回報清單 */
const SERIALS = ['電腦編號', '編號', 'SerialNum', 'number', 'Seq']
const COUNTS_NOTE = /^(共有\d+處、總計可容納人數\d+人|\d+戶合計)$/
export const SOURCES = [
  { county: '基隆市', id: 167234, coords: ['緯度(必填)', '經度(必填)'], agency: '基隆市警察局', format: 'ODS', host: 'www.klg.gov.tw', min: 950, date: fileDate,
    name: '建築物名稱(必填)', town: '鄉鎮市區(必填)', village: '村里別(必填)', note: '備註(文字)',
    address: plate('地址(街道名稱)(必填)', '地址(巷)', '地址(弄)', '地址(號)', '地址(附號)') },
  { county: '臺北市', id: 151681, coords: ['緯經度'], agency: '臺北市政府警察局', format: 'CSV', host: 'data.taipei', min: 18000,
    date: stated(fileName, /_(\d{3})(\d\d)(\d\d)\.csv$/), name: '建築物名稱', kind: '類別', village: '村里別', address: '地址', note: '備註', notes: /^協和婦女醫院$/ },
  { county: '新北市', id: 123701, coords: ['latitude', 'longitude'], agency: '新北市政府警察局', format: 'CSV', host: 'data.ntpc.gov.tw', min: 7600, date: covered('coverageEndedDate'),
    kind: 'category', village: 'village', address: 'address', note: 'note' },
  { county: '桃園市', id: 151818, coords: ['緯度', '經度'], agency: '桃園市政府警察局', format: 'CSV', host: 'opendata.tycg.gov.tw', min: 4800, date: stated(resource, /\((\d{3})年\)/),
    name: '建築物名稱', village: '里別', note: '備註', town: (get) => TAOYUAN[get('地址_行政區域代碼').slice(5)] ?? '',
    address: (get) => {
      const v = (c) => get(c).replace(/^N\/A$/, '')
      const sub = v('地址_之號')
      return join([['地址_鄰', '鄰'], ['地址_路'], ['地址_街'], ['地址_非路'], ['地址_段'], ['地址_巷', '巷'], ['地址_弄', '弄'], ['地址_衖', '衖'], ['地址_號', '號']])(get)
        + (sub && `之${sub.replace(/^之/, '')}`) + join([['地址_樓', '樓'], ['地址_其他']])(get)
    } },
  { county: '新竹市', id: 92430, coords: ['緯度', '經度'], agency: '新竹市警察局', format: 'CSV', host: 'odws.hccg.gov.tw', min: 1650, date: pageDate,
    name: '建築物名稱', kind: '類別', village: '里別', address: '座落' },
  { county: '新竹縣', id: 109340, coords: ['緯度', '經度'], agency: '新竹縣政府警察局', format: 'XLSX', host: 'ws.hsinchu.gov.tw', min: 1100, date: stated(resource, /(\d{3})(\d\d)(\d\d)$/),
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', address: '地址', note: '備註' },
  { county: '苗栗縣', id: 175041, coords: ['緯度', '經度'], agency: '苗栗縣警察局', format: 'CSV', encoding: 'big5', host: 'webws.miaoli.gov.tw', min: 1800, date: stated(resource, /^(\d{3})年(\d+)月/),
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', address: '地址' },
  { county: '臺中市', id: 169476, coords: ['緯度', '經度'], agency: '臺中市政府警察局', format: 'CSV', host: 'newdatacenter.taichung.gov.tw', min: 8200, unclosed: true, date: stated((c) => c.meta.title, /(\d{3})年/),
    kind: '類別', village: '里別', address: '地址' },
  { county: '彰化縣', id: 151769, coords: ['緯度', '經度'], agency: '彰化縣警察局', format: 'CSV', host: 'www.chpb.gov.tw', min: 2450,
    date: stated((c) => c.meta.notes.trim().split('\n').at(-1), /^(\d{3})年(\d+)月(\d+)日/),
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', note: '備註',
    address: plate('地址(街道名稱)', '地址(巷)', '地址(弄)', '地址(號)', '地址(附號)') },
  { county: '南投縣', id: 151011, coords: ['緯經度'], agency: '南投縣政府', format: 'CSV', host: 'data.nantou.gov.tw', min: 360,
    date: (c) => { const m = /(\d{4})(\d\d)(\d\d)\.csv$/.exec(c.fileName); return m && { date: `${m[1]}-${m[2]}-${m[3]}`, basis: 'stated' } },
    kind: '類別', village: '村里別', address: '地址', note: '備註' },
  { county: '嘉義市', id: 151561, coords: ['緯度', '經度'], agency: '嘉義市政府', format: 'CSV', host: 'data.chiayi.gov.tw', min: 1700, date: pageDate,
    name: '建築物名稱', kind: '類別', village: '地址-村里', address: '地址', note: '備註', notes: COUNTS_NOTE },
  { county: '嘉義縣', id: 122729, coords: ['緯經度'], agency: '嘉義縣警察局', format: 'CSV', encoding: 'big5', host: 'ws-tm.cyhg.gov.tw', min: 540, date: pageDate,
    name: '建築物名稱', kind: '類別', village: '村里別', address: '地址', note: '備考' },
  { county: '臺南市', id: 151677, coords: ['緯經度'], agency: '臺南市政府警察局', format: 'CSV', host: 'data.tainan.gov.tw', min: 5500, date: pageDate,
    name: '建築物名稱', village: '村里別', address: '地址' },
  { county: '高雄市', id: 151751, coords: ['緯經度'], agency: '高雄市政府警察局', format: 'CSV', host: 'data.kcg.gov.tw', min: 6000, date: stated((c) => c.meta.title, /(\d{3})年/),
    name: '建築物名稱', kind: '類別', town: '行政區', village: '村里別', address: '地址', note: '備註' },
  { county: '屏東縣', id: 151578, coords: ['LatitudeAndLongitude'], agency: '屏東縣政府警察局', format: 'CSV', host: 'www-ws.pthg.gov.tw', min: 1300, date: pageDate,
    name: 'BuildingName', kind: 'Category', village: 'Village', address: 'Address', note: 'Notes', notes: COUNTS_NOTE },
  { county: '宜蘭縣', id: 151608, coords: ['緯度', '經度'], agency: '宜蘭縣政府', format: 'CSV', host: 'opendataap2.e-land.gov.tw', min: 510, date: stated((c) => c.preface, /製表日期：(\d{3})年(\d+)月(\d+)日/),
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', address: '地址', note: '備註' },
  { county: '花蓮縣', id: 169475, agency: '花蓮縣警察局', format: 'ODS', host: 'ws.hl.gov.tw', min: 515, strictNames: true, date: stated((c) => c.preface, /製表日期：(\d{3})年(\d+)月(\d+)日/),
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', address: '地址', note: '備註' },
  { county: '臺東縣', id: 173142, coords: ['緯度', '經度'], agency: '臺東縣警察局', format: 'XLSX', host: 'ttone.taitung.gov.tw', min: 250, date: stated(fileName, /^(\d{3})\.(\d\d)\.(\d\d)/),
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', address: '地址' },
  { county: '澎湖縣', id: 150913, coords: ['緯度', '經度'], agency: '澎湖縣政府', format: 'CSV', host: 'opendata.penghu.gov.tw', min: 360, date: fileDate,
    name: '建築物名稱', town: '鄉鎮市區', village: '村里別', address: '地址', note: '備註' },
  { county: '連江縣', id: 151745, coords: ['緯度', '經度'], agency: '連江縣政府', format: 'ODS', host: 'www.matsu.gov.tw', min: 53, date: covered('coverageStartedDate'),
    kind: '類別', village: '村里別', address: '地址', town: (get) => get('轄管警察所').replace(/警察所$/, '鄉') },
]
/** 會影響能不能去的官方備註，照原文保留給使用者看 */
export const STATUS_NOTES = ['不對外開放', '已歇業']

const clean = (s) => String(s ?? '').replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim()
const OWNER_LANDMARK = /(?<=號)\p{Script=Han}{3}(?=養[豬雞鴨]場)/u
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const taipeiDate = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(d)

// —— 疑似個人姓名 ——
// 有些縣市把屋主或負責人的姓名填在名稱或類別欄。寧可多隱藏幾個場所名稱（仍會顯示地址），也不散布個人姓名。
// 沒列入的是罕見、又常當作建案名稱開頭的姓（例如「國」「海」），所以仍可能有漏網，更新後要抽查。
const SURNAMES = new Set(
  '王李張劉陳楊黃趙吳周徐孫馬朱胡郭何林羅高鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘于蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾鐘譚陸汪范金石廖賈夏韋付方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯溫温康施文牛樊葛邢安齊易喬伍龐顏倪莊聶章魯岳翟殷詹申歐耿關蘭焦俞左柳甘祝包寧尚符舒阮柯紀梅童凌畢單季裴霍涂塗成苗谷盛翁冉駱藍路游辛靳管柴蒙鮑華喻祁房滕屈饒解牟尤陽穆司卓古繆簡車項連蘆麥褚婁竇戚岑黨宮費卜冷晏席衛柏宗瞿桂佟應臧閔苟鄔邊卞姬師仇欒隋刁沙榮巫寇桑郎甄叢仲虞敖鞏佘池查麻苑鄺官封談匡鞠惠荊冀郁胥班儲燕楚鄢勞諶奚粟冼藺樓盤厲仝區郜闞花豆朴練漆支卿狄計索晁都普凃黄粘辜危尢利宓過鄞洪傅賴',
)
const DOUBLE = /^(歐陽|司馬|上官|諸葛|司徒|張簡|范姜)/
/** 說明「這是某人」的字樣，不論前面是誰都不收錄 */
const PERSON_WORDS = /等?\s*[\d一二三四五六七八九十]+\s*人|等\s*[\d一二三四五六七八九十]+\s*戶|負責人|代表人|代理人|管理人|所有權?人|董事長|屋主|住戶|先生|小姐|女士|聯絡|\d{6,}/
/** 出現這些字詞就是場所，不是人名 */
const PLACE_WORDS =
  /大學|中學|學校|國小|國中|高中|高工|高商|實小|附小|商工|工商|家商|農工|商職|農校|幼兒|教室|教學|宿舍|活動|司令台|泳池|冷凍科|分隊|營區|辦公|管理|公司|企業|工業|實業|建設|建築|科技|機械|電子|電信|能源|汽車|塑膠|陶瓷|鑄造|金屬|紡織|輪胎|製衣|銀行|郵局|診所|牙醫|眼科|外科|內科|兒科|婦產|皮膚|藥局|旅[館社店]|飯店|酒店|賓館|餐廳|超商|超市|市場|賣場|商場|商旅|中心|教會|宗教|機構|機關|公所|公有|公眾|住宅|民宅|國宅|透天|別墅|公寓|華廈|社區|新村|停車|地下|捷運|車站|碼頭|防空|掩體|廣場|花園|家園|山莊|名門|世家|麥當勞|屈臣氏|海德堡|文化|時尚|陽明|康橋/
/** 只看最後一個字。堂、軒、城、園、莊這類也常用在名字裡，不列入 */
const PLACE_ENDING = /[校院所店廠廟寺宮館局社站場樓廈邸坊部庫處號棟]$/
const HAN = '\\p{Script=Han}'
const MASKED = new RegExp(`^${HAN}[○〇ＯO0Ｘ＊*?]+${HAN}?$`, 'u')
const SHORT = new RegExp(`^[${HAN}]{2,4}$`, 'u')
const HOUSE = new RegExp(`^${HAN}{1,3}宅$`, 'u')
/**
 * @param {string} text
 * @param {boolean} [strict] 名稱欄主要填姓名的縣市：看不出是場所的一律當成姓名
 */
export function looksPersonal(text, strict = false) {
  if (PERSON_WORDS.test(text) || (strict && text !== '' && !PLACE_WORDS.test(text) && !PLACE_ENDING.test(text))) return true
  // 「公寓-王○明」「旅社 王小明」：逐段檢查。段落本身有場所字樣就不算，例如「王○明診所」
  return text.split(/[\s\-－—、/／,，.．;；:：()（）]+/u).some((part) => {
    if (HOUSE.test(part) && !/[住民國社公]宅$/.test(part)) return true
    const s = part.replace(/[\d一二三四五六七八九十]+戶$/u, '').replace(/(私人|透天)?(住宅|住家|民宅|自宅|宅)$/u, '')
    // 「某某公司王小明」：公司或大樓後面直接接姓名
    const tail = /(?:公司|企業社|大樓|社區|飯店|旅社|建設)([^\d]{3})$/u.exec(s)?.[1]
    if (tail && s.length > 3 && SHORT.test(tail) && SURNAMES.has(tail[0]) && !PLACE_WORDS.test(tail) && !PLACE_ENDING.test(tail)) return true
    if (MASKED.test(s)) return true
    // 「呂新民宅」是「呂新民」加「宅」，不是民宅
    if (part.length === 4 && part.endsWith('民宅') && SURNAMES.has(part[0])) return true
    if (!SHORT.test(s) || PLACE_WORDS.test(s) || PLACE_ENDING.test(s)) return false
    return DOUBLE.test(s) || (SURNAMES.has(s[0]) && (s.length < 4 || SURNAMES.has(s[1])))
  })
}

/**
 * @typedef {{ meta: any, resource: any, fileName: string, lastModified: string | null, preface: string }} Context
 * @typedef {[address: string, lat: number, lng: number, kind: string, name: string, note: string]} AirRaidRow 座標是度 × 100000；lat 是 0 時沒有可用座標，lng 是原因（見 coords.mjs 的 ISSUE）；尾端的空字串會省略
 * @typedef {{ dataset: number, title: string, agency: string, date: string, basis: 'stated' | 'file' | 'page', downloadedOn: string, count: number, hidden: number, located: number, towns: Record<string, Record<string, AirRaidRow[]>> }} CountyList
 * @typedef {{ count: number, checkedOn: string, issues: import('./coords.mjs').Issues, unavailable: Record<string, string>, counties: Record<string, CountyList> }} AirRaidFile
 */

/** @param {any} source @param {Uint8Array} bytes @returns {string[][]} */
function readTable(source, bytes) {
  if (source.format === 'ODS') return parseOds(bytes)
  if (source.format === 'XLSX') return parseXlsx(bytes)
  let text = new TextDecoder(source.encoding ?? 'utf-8', { fatal: true }).decode(bytes)
  // 臺中市的檔案最後少一個引號；筆數與官方標示相同，不是下載中斷
  if (source.unclosed && text.split('"').length % 2 === 0) text += '"'
  const rows = parseCsv(text)
  // 南投縣把整列再包了一層引號
  return rows.every((r) => r.length === 1) ? rows.map((r) => parseCsv(r[0])[0] ?? []) : rows
}

/**
 * 轉成一個縣市的清單；不合理就丟出例外。
 * @param {any} source SOURCES 的其中一項
 * @param {{ bytes: Uint8Array, meta: any, resource: any, fileName: string, lastModified: string | null }} got
 * @param {string} downloadedOn YYYY-MM-DD
 * @param {import('./coords.mjs').Villages} borders 官方村里界線
 * @param {number} [previous] 上一版筆數
 * @param {(import('./report.mjs').Problem & { dataset: number })[]} [problems] 官方資料有問題的場所會加進這裡，供回報用
 * @returns {CountyList}
 */
export function buildCounty(source, got, downloadedOn, borders, previous = 0, problems = []) {
  const areas = borders[source.county]
  const fail = (msg) => {
    throw new Error(msg)
  }
  const table = readTable(source, got.bytes)
  const at = table.findIndex((r) => r.map(clean).includes(source.village))
  if (at < 0) fail(`找不到欄位：${source.village}`)
  const header = table[at].map(clean)
  const columns = [source.name, source.kind, source.village, source.note, typeof source.town === 'string' && source.town, typeof source.address === 'string' && source.address, ...(source.coords ?? [])]
  const missing = columns.filter((c) => c && !header.includes(c))
  if (missing.length) fail(`缺少欄位：${missing.join('、')}`)

  // 欄位裡沒加引號的換行會把一列拆成兩列；接回後欄數剛好才算數
  const rows = []
  for (let i = at + 1; i < table.length; i++) {
    const next = table[i + 1]
    // 欄位比標題多代表錯位（例如內容有沒加引號的逗號），不能猜是哪一欄
    if (source.format === 'CSV' && table[i].length > header.length) fail(`第 ${i + 1} 列有 ${table[i].length} 欄，應為 ${header.length} 欄。`)
    if (table[i].slice(header.length).some((x) => clean(x))) fail(`第 ${i + 1} 列的內容超出標題的 ${header.length} 欄。`)
    if (source.format === 'CSV' && table[i].length < header.length) {
      if (!next || table[i].length + next.length - 1 !== header.length) fail(`第 ${i + 1} 列有 ${table[i].length} 欄，應為 ${header.length} 欄。`)
      rows.push([...table[i].slice(0, -1), `${table[i].at(-1)} ${next[0]}`, ...next.slice(1)])
      i++
    } else rows.push(table[i])
  }

  /** @type {Map<string, Map<string, any[][]>>} */
  const towns = new Map()
  const seen = new Map()
  const lost = { town: 0, village: 0, address: 0, mismatch: 0 }
  const names = Object.keys(areas)
  const serial = SERIALS.find((c) => header.includes(c))
  const has = (town, village) => Object.hasOwn(areas[town], village.replaceAll('台', '臺'))
  let total = 0
  let count = 0
  let hidden = 0
  for (const row of rows) {
    const get = (c) => (c ? clean(row[header.indexOf(c)]) : '')
    const village = get(source.village)
    // 有一處防空掩體用「某某某養豬場」當地標，遮住姓名，其餘照原文
    const address = (typeof source.address === 'function' ? clean(source.address(get)) : get(source.address)).replace(OWNER_LANDMARK, '○○○')
    // 小計、第二層表頭與空白列沒有村里也沒有地址
    if (!village && !address) continue
    total++
    const where = `第 ${total} 筆`
    const shown = (c) => {
      const v = get(c)
      if (/^([—－\-─]*|無|N\/A)$/.test(v)) return ''
      if (!looksPersonal(v, source.strictNames)) return v
      hidden++
      return ''
    }
    const [name, kind] = [shown(source.name), shown(source.kind)]
    if (name.length > MAX.name || kind.length > MAX.kind || address.length > MAX.address || village.length > MAX.village) fail(`${where}的文字過長，欄位可能錯位。`)

    const remark = get(source.note)
    if (remark && !STATUS_NOTES.includes(remark) && !source.notes?.test(remark)) fail(`${where}有沒看過的備註「${remark}」，請先確認意思再更新。`)
    const note = STATUS_NOTES.includes(remark) ? remark : ''

    const stated = typeof source.town === 'function' ? source.town(get) : get(source.town)
    const inAddress = address.replaceAll('台', '臺').replace(/^\d+/, '').replace(source.county, '')
    const town = names.find((t) => t === stated) ?? names.find((t) => inAddress.startsWith(t)) ?? ''
    if (!town) lost.town++
    // 對照用的清單沒有列出每個村里，各地也常有同名的村里，所以只防整批對錯
    else if (village && !has(town, village) && names.some((t) => has(t, village))) lost.mismatch++
    if (!village) lost.village++
    if (!address) lost.address++

    // 同一地點有多個編號（例如不同樓層）時，這裡看得到的內容完全相同，只留一筆
    const cells = (source.coords ?? []).map(get)
    const checked = checkPoint(cells, borders, { county: source.county, town, village, address })
    // 整份清單都沒有座標欄時不逐筆回報
    if ((checked.issue !== null && checked.issue !== ISSUE.withheld && source.coords) || checked.other) {
      problems.push({ dataset: source.id, serial: get(serial), county: source.county, town, village, name: name || kind, address, raw: cells.join(', '), ...checked })
    }
    const [lat, lng] = pack(checked)
    const key = JSON.stringify([town, village, address, kind, name, note])
    const same = seen.get(key)
    if (same) {
      if (!same[1] && lat) [same[1], same[2]] = [lat, lng]
      continue
    }
    const entry = [address, lat, lng, kind, name, note]
    while (entry.length > 3 && !entry.at(-1)) entry.pop()
    seen.set(key, entry)
    const villages = towns.get(town) ?? new Map()
    towns.set(town, villages.set(village, [...(villages.get(village) ?? []), entry]))
    count++
  }

  if (total < source.min) fail(`只有 ${total} 筆，少於下限 ${source.min} 筆。`)
  if (count < previous * 0.9) fail(`去除重複後剩 ${count} 筆，比上一版 ${previous} 筆少一成以上。`)
  for (const [label, n, limit] of [['鄉鎮市區', lost.town, 0.01], ['村里', lost.village, 0.02], ['地址', lost.address, 0.01], ['村里與鄉鎮市區不符', lost.mismatch, 0.15]]) {
    if (Number(n) > total * Number(limit)) fail(`${label}無法辨認的有 ${n} 筆（共 ${total} 筆），超過容許範圍。`)
  }

  const located = [...seen.values()].filter((e) => e[1]).length
  if (source.coords && located < count * 0.8) fail(`只有 ${located} 筆有合理的座標（共 ${count} 筆），欄位可能改了。`)

  const preface = table.slice(0, at).flat().join(' ')
  const when = source.date({ ...got, preface })
  if (!when || !/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(when.date)) fail('找不到資料日期，官方可能改了標示方式。')
  if (!got.meta.title?.trim()) fail('資料集沒有名稱')
  if (when.date > downloadedOn || when.date < '2010') fail(`資料日期不合理：${when.date}`)

  const sorted = (map) => [...map].sort(([a], [b]) => Number(!a) - Number(!b) || byCode(a, b))
  return {
    dataset: source.id,
    title: got.meta.title.trim(),
    agency: source.agency,
    ...when,
    downloadedOn,
    count,
    hidden,
    located,
    towns: Object.fromEntries(
      sorted(towns).map(([town, villages]) => [
        town,
        Object.fromEntries(sorted(villages).map(([v, list]) => [v, list.sort((a, b) => byCode(a[0], b[0]) || byCode(a.join(), b.join()))])),
      ]),
    ),
  }
}

/** 一處一行，更新時的差異才看得懂 @param {AirRaidFile} file */
const rowsOf = (counties) =>
  Object.entries(counties).flatMap(([county, { towns }]) => Object.entries(towns).flatMap(([town, v]) => Object.values(v).flat().map(([address, lat, lng]) => ({ county, town, address, lat, lng }))))

export function serialize({ counties, ...head }) {
  const object = (o, value) => `{\n${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${value(v)}`).join(',\n')}\n}`
  const list = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]`
  return `${JSON.stringify(head).slice(0, -1)},"counties":${object(
    counties,
    ({ towns, ...c }) => `${JSON.stringify(c).slice(0, -1)},"towns":${object(towns, (v) => object(v, list))}}`,
  )}}\n`
}

/** @param {any} source @param {typeof fetch} get */
async function download(source, get) {
  const request = async (url) => {
    const r = await get(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(90_000) })
    if (!r.ok) throw new Error(`下載失敗：HTTP ${r.status}`)
    return r
  }
  const info = await (await request(API + source.id)).json()
  if (!info.success) throw new Error('資料集已不在政府資料開放平臺。')
  const meta = info.result
  if (String(meta.license) !== '1') throw new Error('授權方式不是政府資料開放授權條款第 1 版。')
  const resource = meta.distribution.find((d) => d.resourceFormat === source.format)
  if (!resource) throw new Error(`資料集沒有 ${source.format} 檔。`)
  const url = new URL(resource.resourceDownloadUrl)
  if (url.protocol !== 'https:' || url.hostname !== source.host) throw new Error(`下載主機改為 ${url.origin}，請先確認是官方網站。`)
  const r = await request(url)
  const disposition = r.headers.get('content-disposition') ?? ''
  const named = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1] ?? /filename="?([^";]+)/i.exec(disposition)?.[1]
  return {
    bytes: new Uint8Array(await r.arrayBuffer()),
    meta: { title: meta.title, notes: meta.notes ?? '', modifiedDate: meta.modifiedDate, coverageStartedDate: meta.coverageStartedDate, coverageEndedDate: meta.coverageEndedDate },
    resource: { resourceDescription: resource.resourceDescription },
    fileName: decodeURIComponent(named ?? url.pathname.split('/').at(-1)),
    lastModified: r.headers.get('last-modified'),
  }
}

/** @param {{ output?: string, keep?: string[], sources?: any[], get?: typeof fetch, now?: Date, villages?: string, report?: string }} [options] */
export async function update({ output = OUTPUT, keep = [], sources = SOURCES, get = fetch, now = new Date(), villages, report } = {}) {
  /** @type {AirRaidFile | null} */
  const old = await readFile(output, 'utf8').then(JSON.parse, (e) => {
    if (e.code === 'ENOENT') return null
    throw e
  })
  const official = await readVillages(villages)
  const unknown = keep.filter((c) => !old?.counties[c])
  if (unknown.length) throw new Error(`--keep 的縣市沒有舊資料可保留：${unknown.join('、')}`)
  const uncovered = Object.keys(official).filter((c) => !(c in UNAVAILABLE) && !sources.some((s) => s.county === c))
  if (uncovered.length) throw new Error(`這些縣市沒有設定來源，也沒有說明原因：${uncovered.join('、')}`)

  const today = taipeiDate(now)
  /** @type {(import('./report.mjs').Problem & { dataset: number })[]} */
  const problems = []
  const results = await Promise.all(
    sources.map(async (s) => {
      if (keep.includes(s.county)) return { county: s.county, list: old?.counties[s.county] }
      try {
        return { county: s.county, list: buildCounty(s, await download(s, get), today, official, old?.counties[s.county]?.count, problems) }
      } catch (e) {
        return { county: s.county, error: `${s.county}（資料集 ${s.id}）：${e.cause?.code ?? ''}${e.message}` }
      }
    }),
  )
  const errors = results.flatMap((r) => r.error ?? [])
  if (errors.length) throw new Error(`\n${errors.join('\n')}`)

  const counties = Object.fromEntries(results.map((r) => [r.county, r.list]))
  /** @type {AirRaidFile} */
  const file = {
    count: Object.values(counties).reduce((n, c) => n + c.count, 0),
    // 有縣市沿用舊資料時，那些座標是上次檢查的
    checkedOn: keep.length && old ? old.checkedOn : today,
    issues: countIssues(official, rowsOf(counties)),
    unavailable: UNAVAILABLE,
    counties,
  }
  const text = serialize(file)
  // 行動電話，以及區碼加七、八碼的市話
  const phone = /(?<!\d)09\d{2}-?\d{3}-?\d{3}(?!\d)|\(?(?<!\d)0\d{1,2}\)?-\d{7,8}/.exec(text.replace(/"(date|downloadedOn)":"[^"]*"/g, ''))
  if (phone) throw new Error(`輸出內容疑似有電話號碼（${phone[0].slice(0, 4)}…），已中止。`)
  if (report) await writeReport(report, '防空避難處所', null, problems, official, today)
  // 先寫暫存檔再改名：中途失敗也不會留下半份資料
  const temp = `${output}.tmp`
  try {
    await writeFile(temp, text, 'utf8')
    await rename(temp, output)
  } finally {
    await rm(temp, { force: true })
  }
  return file
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const keep = args.flatMap((a, i) => (args[i - 1] === '--keep' ? [a] : []))
  const report = args[args.indexOf('--report') + 1 || args.length]
  if (args.length !== keep.length * 2 + (report ? 2 : 0)) {
    console.error('用法：npm run update:air-raid -- [--keep 縣市]… [--report 資料夾]')
    process.exit(1)
  }
  update({ keep, report }).then(
    (f) => {
      console.log(describeIssues(f.issues))
      for (const [c, x] of Object.entries(f.counties)) console.log(`${c}\t${x.count} 筆\t${x.date}（${x.basis}）\t座標 ${((x.located / x.count) * 100).toFixed(1)}%\t隱藏 ${x.hidden} 個疑似姓名\t資料集 ${x.dataset}${keep.includes(c) ? '\t沿用舊資料' : ''}`)
      console.log(`已更新：共 ${f.count} 筆。未收錄：${Object.keys(f.unavailable).join('、')}。請檢查 git diff 後再提交。`)
    },
    (e) => {
      console.error(`沒有更新，舊資料不變。原因：${e.message}`)
      process.exitCode = 1
    },
  )
}
