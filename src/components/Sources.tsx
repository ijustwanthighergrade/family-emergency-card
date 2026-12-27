import type { ReactNode } from 'react'
import { dateText, type AirRaidData } from '../airRaid'
import { CHECKED_ON, GUIDANCE, MND_POLICY } from '../guidance'
import { t, type Key } from '../i18n'
import type { PickedAirRaid, PickedShelter } from '../model'
import type { IssueCounts } from '../nearby'
import { BOUNDARY_DATASET, datasetUrl, LICENSE, SHELTER_DATASET, type Dataset } from '../openData'
import { own, type ShelterData } from '../shelters'
import { ExternalLink } from './OfficialGuidance'
import { ZH } from './SelectField'

const BOX_ID = 'sources'

/** 頁內連結：展開這一步的來源框，並把焦點移過去 */
export function openSources() {
  const box = document.getElementById(BOX_ID) as HTMLDetailsElement | null
  if (!box) return
  box.open = true
  box.querySelector('summary')?.focus()
}

function Item({ label, children }: { label: Key; children: ReactNode }) {
  return (
    <li>
      {t('{0}：', t(label))}
      {children}
    </li>
  )
}

/** 一份資料集的出處。官方名稱維持中文。草稿只存編號與機關，所以清單沒打開時不知道資料名稱。 */
function DatasetInfo({ d }: { d: Omit<Dataset, 'title'> & { title?: string } }) {
  return (
    <ul>
      <Item label="資料名稱">{d.title ? <span lang={ZH}>{d.title}</span> : t('打開清單後會顯示')}</Item>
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

const County = ({ name }: { name: string }) => (
  <h5>
    <span lang={ZH}>{name}</span>
  </h5>
)

/** 座標檢查的結果，筆數由資料檔產生 */
function Issues({ total, counts: n, checkedOn }: { total: number; counts: IssueCounts; checkedOn: string }) {
  return (
    <>
      <h5>{t('這份官方資料可能有哪些問題')}</h5>
      <p>{t('檢查日期：{0}。這份清單共 {1} 筆，其中：', checkedOn, total)}</p>
      <ul>
        <li>{t('官方沒有提供座標：{0} 筆', n.missing)}</li>
        <li>{t('官方座標不完整或超出台灣：{0} 筆', n.malformed)}</li>
        <li>{t('官方座標不在所屬鄉鎮市區內：{0} 筆', n.town)}</li>
        <li>{t('官方座標離所屬村里較遠（也可能是村里登記或界線不同）：{0} 筆', n.village)}</li>
        <li>{t('官方清單所列地區和地址不同：{0} 筆', n.area)}</li>
        {n.withheld > 0 && <li>{t('官方不公開位置：{0} 筆', n.withheld)}</li>}
      </ul>
    </>
  )
}

/** 目前打開的清單；沒打開的是 undefined */
export interface OpenLists {
  shelters?: ShelterData
  airRaid?: AirRaidData
  /** 防空清單目前選的縣市 */
  county: string
}

/** 平常只列目前選到的縣市，另可展開看其他縣市 */
function AirRaidSources({ list, county }: { list: AirRaidData; county: string }) {
  const source = own(list.counties, county)
  const all = Object.entries(list.counties)
  const others = all.filter(([c]) => c !== county)
  return (
    <>
      {source ? (
        <>
          <County name={county} />
          <DatasetInfo d={source} />
        </>
      ) : (
        <p>{t('選了有清單的縣市，這裡會顯示該縣市的來源。')}</p>
      )}
      <details>
        <summary>{source ? t('看其他縣市的來源（{0} 個）', others.length) : t('看全部縣市的來源（{0} 個）', others.length)}</summary>
        {others.map(([c, x]) => (
          <div key={c}>
            <County name={c} />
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
      <Issues total={list.count} counts={list.issues} checkedOn={list.checkedOn} />
    </>
  )
}

/** 第 3 步用到的清單。清單沒打開但已經選了場所時，用草稿裡存的來源。 */
export function ListSources({ lists, shelters, airRaidPicked }: { lists: OpenLists; shelters: PickedShelter[]; airRaidPicked: PickedAirRaid[] }) {
  // 同一份資料可能分好幾次選，日期合併成一行，編號與連結只列一次
  const saved = [...new Set(airRaidPicked.map((s) => s.dataset))].map((n) => airRaidPicked.filter((s) => s.dataset === n))
  const downloaded = lists.shelters?.downloadedOn ?? [...new Set(shelters.map((s) => s.downloadedOn))].sort().join(t('、'))
  return (
    <>
      {downloaded && (
        <>
          <h4>{t('避難收容處所（地震、水災等用）')}</h4>
          <DatasetInfo d={{ ...SHELTER_DATASET, downloadedOn: downloaded }} />
          <p>{t('我們做的處理：只留需要的欄位，不收錄管理人的姓名與電話；去除完全重複的資料；檢查官方座標，但不自行更正。')}</p>
          {lists.shelters && <Issues total={lists.shelters.count} counts={lists.shelters.issues} checkedOn={lists.shelters.checkedOn} />}
        </>
      )}
      {(lists.airRaid || saved.length > 0) && <h4>{t('防空避難處所（空襲用）')}</h4>}
      {lists.airRaid ? (
        <AirRaidSources list={lists.airRaid} county={lists.county} />
      ) : (
        saved.map((same) => {
          const { dataset, agency } = same[0]
          const join = (all: string[]) => [...new Set(all)].sort().join(t('、'))
          return (
            <div key={dataset}>
              <County name={join(same.map((s) => s.county))} />
              <ul>
                <Item label="資料名稱">{t('打開清單後會顯示')}</Item>
                <Item label="來源機關">
                  <span lang={ZH}>{agency}</span>
                </Item>
                <Item label="官方頁面">
                  <ExternalLink s={{ name: '政府資料開放平臺', url: datasetUrl(dataset) }}>{t('資料集編號 {0}', dataset)}</ExternalLink>
                </Item>
                <Item label="資料日期">{join(same.map(dateText))}</Item>
                <Item label="下載日期">{join(same.map((s) => s.downloadedOn))}</Item>
              </ul>
            </div>
          )
        })
      )}
      {(lists.shelters || lists.airRaid) && (
        <>
          <h4>{t('座標檢查用的村里界線')}</h4>
          <DatasetInfo d={BOUNDARY_DATASET} />
          <p>{t('檢查方法：用內政部國土測繪中心的村里界線比對官方座標。超出所屬鄉鎮市區 1 公里以上，或離所屬村里 3 公里以上，就標示出來。')}</p>
          <p>{t('我們做的處理：村里界線簡化後只用來檢查座標與辨認地址裡的地區，界線本身不放進網站。')}</p>
          <p>{t('我們沒有逐筆到現場查證。沒有被標示的，也不代表資料正確。')}</p>
        </>
      )}
    </>
  )
}

const fromMnd = (url: string) => new URL(url).host === new URL(MND_POLICY.url).host

/**
 * 每一步唯一的來源框，放在最下方，預設收合。
 * 同一份資料、網址、授權與聲明在同一步只出現一次，其他地方不要再寫。
 */
export function SourceBox({ step, openData, children }: { step: number; openData?: boolean; children?: ReactNode }) {
  const { sources } = GUIDANCE[step]
  const mnd = sources.some((s) => fromMnd(s.url))
  const others = sources.some((s) => !fromMnd(s.url))
  return (
    <details className="sources" id={BOX_ID} data-testid="sources">
      <summary>{t('資料來源與授權')}</summary>
      <h4>{t('官方建議')}</h4>
      <ul>
        {sources.map((s) => (
          <li key={s.url}>
            <ExternalLink s={s} />
          </li>
        ))}
        <Item label="查核日期">{CHECKED_ON}</Item>
      </ul>
      <p>{t('官方建議來自網頁，沒有資料集編號，也不知道資料日期。')}</p>
      <p>
        {step === 4
          ? t('我們做的處理：把官方文字拆成一項一項並分類，數量照原文。兩個頁面都有的品項可能只列一次。內容可能更新，請以官方最新公告為準。')
          : t('我們做的處理：摘錄官方文字。內容可能更新，請以官方最新公告為準。')}
      </p>
      {children}
      <h4>{t('授權')}</h4>
      {(mnd || openData) && (
        <>
          <p>{t('政府資料開放授權條款第 1 版')}</p>
          <ul>
            {mnd && (
              <li>
                <ExternalLink s={MND_POLICY} />
              </li>
            )}
            {openData && (
              <li>
                <ExternalLink s={LICENSE} />
              </li>
            )}
          </ul>
        </>
      )}
      {others && <p>{t(mnd || openData ? '其他來源的授權，請見各官方網站。' : '授權請見各官方網站。')}</p>}
      <p>{t('本工具不是官方製作，也未經官方認可。')}</p>
    </details>
  )
}
