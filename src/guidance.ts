import type { Key, Lang } from './i18n'

/**
 * 各步驟的官方建議。文字取自官方頁面原文或僅刪節，不自行增加數字或做法。
 * 更新內容時必須重新打開來源核對，並一併修改 CHECKED_ON。
 */
export const CHECKED_ON = '2026-12-27'

export interface Source {
  name: Key
  url: string
}

/** 官方建議的來源頁面。agency 是「官方怎麼建議」裡那一行簡短出處 */
export interface GuidanceSource extends Source {
  agency: Key
}

/** 國防部全民防衛動員署網站的授權說明，同樣是政府資料開放授權條款第 1 版 */
export const MND_POLICY: Source = { name: '國防部網站的授權說明', url: 'https://prepare.mnd.gov.tw/policies' }

export interface Guidance {
  /** 永遠顯示的重點 */
  key: Key
  groups: { heading: Key; lines: Key[] }[]
  /** 官方查詢工具：以明顯的連結呈現 */
  tools?: Source[]
  sources: GuidanceSource[]
}

const GO_BAG: GuidanceSource = { agency: '國防部全民防衛動員署', name: '國防部全民防衛動員署：緊急避難包', url: 'https://prepare.mnd.gov.tw/emergency-supplies/go-bag' }
const HOME: GuidanceSource = {
  agency: '國防部全民防衛動員署',
  name: '國防部全民防衛動員署：日常居家儲備',
  url: 'https://prepare.mnd.gov.tw/emergency-supplies/household-supplies',
}
const RESPONSES: GuidanceSource = { agency: '國防部全民防衛動員署', name: '國防部全民防衛動員署：緊急應變', url: 'https://prepare.mnd.gov.tw/emergency-responses' }
const NPA: GuidanceSource = { agency: '內政部警政署', name: '內政部警政署：防空疏散避難專區', url: 'https://adr.npa.gov.tw/' }
const MOE: GuidanceSource = {
  agency: '教育部',
  name: '教育部：家庭防災卡使用說明（112 年，Word 檔）',
  url: 'https://disaster.moe.edu.tw/MOE_FILE/daolpU/teachingMaterial/2023/TM20230511120023982/112%E5%AE%B6%E5%BA%AD%E9%98%B2%E7%81%BD%E5%8D%A1%E4%BD%BF%E7%94%A8%E8%AA%AA%E6%98%8E.doc',
}
const NFA_1991: GuidanceSource = {
  agency: '內政部消防署',
  name: '內政部消防署：1991 報平安停用公告',
  url: 'https://www.nfa.gov.tw/cht/index.php?code=list&flag=detail&ids=21&article_id=12719',
}
const NFA_KIN: GuidanceSource = {
  agency: '內政部消防署',
  name: '內政部消防署：災區親友現況查詢平台',
  url: 'https://www.nfa.gov.tw/cht/index.php?code=list&flag=detail&ids=366&article_id=16364',
}

/** 順序與 STEP_TITLES 相同 */
export const GUIDANCE: Guidance[] = [
  {
    key: '緊急避難包裡要放紙本的聯絡資訊，包含與家人約定的會合地點、重要親友聯絡方式、政府重要專線。',
    groups: [
      {
        heading: '建議一起帶的證件',
        lines: [
          '身分證、健保卡、存摺（影本，紙本或數位形式）',
          '紙本用防水夾鏈袋裝好。',
          '少量現金',
        ],
      },
    ],
    sources: [GO_BAG],
  },
  {
    key: '緊急聯絡人以填寫 2 人以上為原則。',
    groups: [
      {
        heading: '先約定用什麼方式聯絡',
        lines: ['如網路暢通時，可採用通訊軟體', '如網路不暢通時，可採簡訊等方式聯繫'],
      },
      {
        heading: '災害時找親友',
        lines: [
          '「災區親友現況查詢平台」僅供災害發生時期使用，平時不一定開放。',
          '1991 報平安留言平台已於 2022 年底停用，請不要再把它寫進計畫。',
        ],
      },
    ],
    sources: [MOE, NFA_KIN, NFA_1991],
  },
  {
    key: '空襲和地震的避難方式不同。空襲時依你所在的位置就近避難；家人約定的集合地點不是防空避難處所。',
    groups: [
      {
        heading: '現在就先做',
        lines: ['請善用手機截圖或地圖標記功能，預先儲存生活圈附近的防空避難處所位置，以利隨時或於網路斷線時查閱。'],
      },
      {
        heading: '空襲：聽到防空警報',
        lines: [
          '室內：進入地下室或離窗戶較遠的房間，不要搭電梯避免受困。',
          '車上：靠邊停車，下車進入附近室內避難。',
          '戶外，附近有建築物：自行進入有「防空避難」標示的地方，或聽從指引避難。',
          '戶外空曠處：找堅固的掩蔽處躲藏，找不到時，選擇附近較低的地方，就地趴下。',
          '等聽到「防空警報解除聲」（持續長聲 90 秒），才能解除防空避難姿勢。',
        ],
      },
      {
        heading: '地震：先就地掩護',
        lines: [
          '室內：躲到堅固的桌下或牆角，不要慌亂跑到戶外增加風險。',
          '戶外：避開掉落物，到空曠處蹲下，不要嘗試跑到室內增加風險。',
          '當住家毀壞，可疏散至避難收容處所暫時居住。',
        ],
      },
      {
        heading: '颱風',
        lines: ['確認物資、在家不外出', '若災情嚴重，帶著緊急避難包，依照救災人員指示疏散前往避難處所。'],
      },
    ],
    tools: [
      { name: '查防空避難處所（空襲用）', url: 'https://adr.npa.gov.tw/' },
      { name: '查避難收容處所（地震、颱風等災害用）', url: 'https://bear.emic.gov.tw/MY2/map' },
    ],
    sources: [RESPONSES, NPA],
  },
  {
    key: '若家中有需照護的成員，請依需求準備用品。放不進同個背包時，可另用方便攜帶的包包收納。',
    groups: [
      { heading: '藥品與眼鏡', lines: ['常用藥物、個人處方藥', '眼鏡、拋棄式隱形眼鏡（如有需要）'] },
      {
        heading: '依需求準備',
        lines: [
          '嬰兒：奶粉、奶瓶、紙尿褲等。',
          '年長者：銀髮友善食品、假牙清潔劑、助聽器電池等。',
          '寵物：寵物食品、排泄用品、牽繩、飼主聯絡資訊等。',
        ],
      },
    ],
    sources: [GO_BAG, HOME],
  },
  {
    key: '家裡以家庭為單位，準備至少 7 天份；緊急避難包以個人為單位，準備至少 1 到 3 天份。',
    groups: [
      {
        heading: '帶著走：緊急避難包',
        lines: [
          '飲用水 2 瓶，每瓶 600 毫升。',
          '不用煮的主食，如罐頭、即食飯、米餅、口糧餅乾等；能量點心',
          '外傷藥膏、基本包紮用品；常用藥物、個人處方藥',
          '口罩、衛生紙、消毒濕紙巾、女性生理用品（如有需要）',
          '手電筒、頭燈（含電池）；哨子；可攜式收音機',
          '充飽的行動電源、充電線、乾電池',
          '輕便的雨衣與外套；輕便保暖毯或小型睡袋',
          '身分證、健保卡、存摺影本；少量現金',
          '以背得動為準；一般建議男性 15 公斤、女性 10 公斤。',
        ],
      },
      {
        heading: '放在家裡：日常居家儲備',
        lines: [
          '飲用水：每人每日至少準備 3 公升。',
          '不用煮的主食、能量點心，以及調理包、米、泡麵等簡單煮的主食',
          '急救箱；常用藥物、個人處方藥',
          '手電筒、LED 手提燈、可攜式收音機、行動電源',
          '卡式爐、卡式瓦斯罐：停電時可簡單烹煮。',
        ],
      },
      { heading: '多久檢查一次', lines: ['每半年檢查，食物快過期的先吃，壞了的東西要換。'] },
    ],
    sources: [GO_BAG, HOME],
  },
  {
    key: '聯絡資訊建議準備紙本，和緊急避難包放在一起。填完後記得印出來。',
    groups: [
      { heading: '避難包放哪裡', lines: ['放在平常容易拿取，逃生時最順手的地方。（如: 住家玄關附近）'] },
      {
        heading: '戰爭時若失去網路，去哪裡得知消息',
        lines: ['請依照所在地區收聽廣播電台，或到附近派出所、村里辦公室獲取資訊。'],
      },
    ],
    sources: [GO_BAG, RESPONSES],
  },
]

/** 國防部《台灣全民安全指引》。目前只找到中文、英文與泰文版，其他語言連到英文版。 */
export const handbookUrl = (lang: Lang) =>
  `https://prepare.mnd.gov.tw/assets/pdf/manual.${lang === 'zh' ? 'zh-Hant' : lang === 'th' ? 'th' : 'en'}.pdf`
