import type { ReactNode } from 'react'
import { dateText, type AirRaidData } from '../airRaid'
import { CHECKED_ON, GUIDANCE, MND_POLICY } from '../guidance'
import { t, type Key } from '../i18n'
import type { IssueCounts } from '../nearby'
import { BOUNDARY_DATASET, datasetUrl, LICENSE, SHELTER_DATASET, type Dataset } from '../openData'
import { own, type ShelterData } from '../shelters'
import { ExternalLink } from './OfficialGuidance'
import { ZH } from './SelectField'

function Item({ label, children }: { label: Key; children: ReactNode }) {
  return (
    <li>
      {t('{0}：', t(label))}
      {children}
    </li>
  )
}

/** 一份資料集的出處。官方名稱維持中文。 */
function DatasetInfo({ d }: { d: Dataset }) {
  return (
    <ul>
      <Item label="資料名稱">
        <span lang={ZH}>{d.title}</span>
      </Item>
      <Item label="來源機關">
        <span lang={ZH}>{d.agency}</span>
      </Item>
      <Item label="官方頁面">
        <ExternalLink s={{ name: '政府資料開放平臺', url: datasetUrl(d.dataset) }}>{t('資料集編號 {0}', d.dataset)}</ExternalLink>
      </Item>
      <Item label="資料日期">{d.date && d.basis ? dateText({ date: d.date, basis: d.basis }) : t('不知道')}</Item>
      <Item label="下載日期">{d.downloadedOn}</Item>
    </ul>
  )
}

/** 每個用到公開資料的地方只放一個，預設收合 */
function Box({ license, children }: { license: ReactNode; children: ReactNode }) {
  return (
    <details className="open-data" data-testid="open-data">
      <summary>{t('這裡用到的公開資料')}</summary>
      {children}
      <p>
        {t('{0}：', t('授權'))}
        {license}
      </p>
      <p>{t('本工具不是官方製作，也未經官方認可。')}</p>
    </details>
  )
}

const Title = ({ children }: { children: ReactNode }) => <p className="open-data-title">{children}</p>

/** 座標檢查的方法、結果與界線的出處。筆數由資料檔產生。 */
function Issues({ total, counts: n, checkedOn, children }: { total: number; counts: IssueCounts; checkedOn: string; children?: ReactNode }) {
  return (
    <>
      <Title>{t('這份官方資料可能有哪些問題')}</Title>
      <p>{t('檢查方法：用內政部國土測繪中心的村里界線（資料集編號 7438）比對官方座標。超出所屬鄉鎮市區 1 公里以上，或離所屬村里 3 公里以上，就標示出來。')}</p>
      <p>{t('檢查日期：{0}。這份清單共 {1} 筆，其中：', checkedOn, total)}</p>
      <ul>
        <li>{t('官方沒有提供座標：{0} 筆', n.missing)}</li>
        <li>{t('官方座標不完整或超出台灣：{0} 筆', n.malformed)}</li>
        <li>{t('官方座標不在所屬鄉鎮市區內：{0} 筆', n.town)}</li>
        <li>{t('官方座標離所屬村里較遠（也可能是村里登記或界線不同）：{0} 筆', n.village)}</li>
        <li>{t('官方清單所列地區和地址不同：{0} 筆', n.area)}</li>
        {n.withheld > 0 && <li>{t('官方不公開位置：{0} 筆', n.withheld)}</li>}
      </ul>
      {children}
      <p>{t('我們沒有逐筆到現場查證。沒有被標示的，也不代表資料正確。')}</p>
      <Title>{t('距離排序與座標檢查')}</Title>
      <p>{t('距離由這台裝置用官方座標計算，是直線距離。村里界線簡化後只用來檢查座標與辨認地址裡的地區，界線本身不放進網站。')}</p>
      <DatasetInfo d={BOUNDARY_DATASET} />
    </>
  )
}

export function ShelterOpenData({ list }: { list: ShelterData }) {
  return (
    <Box license={<ExternalLink s={LICENSE} />}>
      <DatasetInfo d={{ ...SHELTER_DATASET, downloadedOn: list.downloadedOn }} />
      <p>{t('我們做的處理：只留需要的欄位，不收錄管理人的姓名與電話；去除完全重複的資料；檢查官方座標，但不自行更正。')}</p>
      <Issues total={list.count} counts={list.issues} checkedOn={list.checkedOn} />
    </Box>
  )
}

/** 平常只列目前選到的縣市，另可展開看全部 */
export function AirRaidOpenData({ list, county, children }: { list: AirRaidData; county: string; children?: ReactNode }) {
  const source = own(list.counties, county)
  const all = Object.entries(list.counties)
  return (
    <Box license={<ExternalLink s={LICENSE} />}>
      {source ? (
        <>
          <Title>
            <span lang={ZH}>{county}</span>
          </Title>
          <DatasetInfo d={source} />
        </>
      ) : (
        <p>{t('選了有清單的縣市，這裡會顯示該縣市的來源。')}</p>
      )}
      <details>
        <summary>{t('看全部縣市的來源（{0} 個）', all.length)}</summary>
        {all.map(([c, x]) => (
          <div key={c}>
            <Title>
              <span lang={ZH}>{c}</span>
            </Title>
            <DatasetInfo d={x} />
          </div>
        ))}
      </details>
      <p>
        {t(
          '我們做的處理：統一各縣市的格式；合併重複的資料；{0} 個疑似個人姓名的名稱沒有收錄；檢查官方座標，但不自行更正。',
          all.reduce((n, [, x]) => n + x.hidden, 0),
        )}
      </p>
      <Issues total={list.count} counts={list.issues} checkedOn={list.checkedOn}>
        {children}
      </Issues>
    </Box>
  )
}

/** 準備清單的建議品項。來源是網頁，不是資料集。 */
export function ChecklistOpenData() {
  return (
    <Box license={<ExternalLink s={MND_POLICY} />}>
      <ul>
        {GUIDANCE[4].sources.map((s) => (
          <Item key={s.url} label="官方頁面">
            <ExternalLink s={s} />
          </Item>
        ))}
        <li>{t('來源是網頁內容，沒有資料集編號。')}</li>
        <Item label="資料日期">{t('不知道')}</Item>
        <Item label="查證日期">{CHECKED_ON}</Item>
      </ul>
      <p>{t('我們做的處理：把官方文字拆成一項一項並分類，數量照原文。兩個頁面都有的品項可能只列一次。內容可能更新，請以官方最新公告為準。')}</p>
    </Box>
  )
}
