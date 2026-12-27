import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AIR_RAID_MB,
  airRaidKey,
  airRaidPoints,
  airRaidTitle,
  dateText,
  isOld,
  loadAirRaid,
  locatedAirRaid,
  searchAirRaid,
  type AirRaidData,
  type OfficialAirRaid,
} from '../airRaid'
import { t } from '../i18n'
import { COUNT_LIMITS, newId } from '../model'
import { AIR_RAID_LOOKUP, fullAddress, hasMissingChar, own } from '../shelters'
import type { Issue } from '../nearby'
import type { EditorProps } from './Editor'
import { TextField, useListFocus } from './Fields'
import { focusItem, LocationPanel, NearbyList, type LocationControl } from './NearbySort'
import { NO_TOWN, SelectField, ZH } from './SelectField'
import { ExternalLink } from './OfficialGuidance'
import type { useShelterLists } from './NearbyShelters'
import { AreaIssue, PointIssue } from './SourceIssues'

/** 一個鄉鎮市區可能有數千處，一次只畫這麼多，手機才不會卡住 */
const PAGE = 30
const QUERY_MAX = 40

/** 勾選清單與已選清單共用，兩邊看到的內容才會一致。沒有名稱時照實顯示類別或地址。 */
function AirRaidText({ s, issue }: { s: OfficialAirRaid; issue?: Issue | null }) {
  const title = airRaidTitle(s)
  return (
    <span className="shelter-text">
      <strong lang={title ? ZH : undefined}>{title || t('官方資料沒有地址')}</strong>
      {s.name && s.kind && (
        <span className="small" lang={ZH}>
          {s.kind}
        </span>
      )}
      {s.address ? (
        <span className="small" lang={ZH}>
          {fullAddress(s)}
        </span>
      ) : (
        <span className="small">{t('官方資料沒有地址')}</span>
      )}
      {s.note && (
        <span className="small field-warning">
          {t('{0}：', t('官方備註'))}
          <span lang={ZH}>{s.note}</span>
        </span>
      )}
      <AreaIssue s={s} />
      <PointIssue issue={issue} s={s} />
    </span>
  )
}

/** 單一縣市清單上方的來源機關與資料日期。日期不明或較舊時要看得出來。 */
function Source({ s }: { s: Pick<OfficialAirRaid, 'agency' | 'dataset' | 'date' | 'basis' | 'downloadedOn'> }) {
  return (
    <>
      <span className="small">
        {t('{0}：', t('來源機關'))}
        <span lang={ZH}>{s.agency}</span>
      </span>
      <span className="small">
        {t('{0}：', t('資料日期'))}
        {dateText(s)}
      </span>
      {isOld(s) && <span className="small field-warning">{t('注意：這份資料較舊，場所可能已經改變，請到警政署網站再確認。')}</span>}
    </>
  )
}

/** 混合各縣市的清單裡，每一筆只留縣市與資料日期；較舊時要看得出來 */
function ItemSource({ s }: { s: OfficialAirRaid }) {
  return (
    <span className={isOld(s) ? 'small field-warning' : 'small'}>
      <span lang={ZH}>{s.county}</span>
      {t('、')}
      {t('{0}：', t('資料日期'))}
      {isOld(s) ? t('{0}（較舊，請再確認）', dateText(s)) : dateText(s)}
    </span>
  )
}

/** 官方清單整份沒有座標的縣市 */
function NoCoordinates({ list }: { list: AirRaidData }) {
  const counties = Object.keys(list.counties).filter((c) => !list.counties[c].located)
  if (!counties.length) return null
  return (
    <p className="hint">
      {t('{0}：', t('這些縣市的官方清單整份沒有座標，請用縣市查找'))}
      <span lang={ZH}>{counties.join('、')}</span>
    </p>
  )
}

function Picker({
  list,
  data,
  update,
  location,
  county,
  setCounty,
}: { list: AirRaidData; location: LocationControl; county: string; setCounty: (c: string) => void } & Pick<EditorProps, 'data' | 'update'>) {
  const [town, setTown] = useState('')
  const [village, setVillage] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const listRef = useRef<HTMLUListElement>(null)
  const focusRow = useRef<number | null>(null)
  // 按「再顯示」後移到新出現的第一筆，鍵盤與報讀才接得上
  useEffect(() => {
    if (focusRow.current === null) return
    focusItem(listRef.current, focusRow.current)
    focusRow.current = null
  }, [limit])

  const source = own(list.counties, county)
  const reason = own(list.unavailable, county)
  const townKey = town === NO_TOWN ? '' : town
  const points = town ? airRaidPoints(list, county, townKey, village || undefined) : []
  const issues = new Map(points.map((p) => [p.item, p.issue]))
  const matched = searchAirRaid(points.map((p) => p.item), query)
  const shown = matched.slice(0, limit)
  const picked = new Set(data.airRaidPicked.map(airRaidKey))
  const full = data.airRaidPicked.length >= COUNT_LIMITS.airRaidPicked
  const choose = { value: '', label: t('請選擇') }
  const zh = (x: string) => ({ value: x, label: x, zh: true })

  const toggle = (s: OfficialAirRaid, on: boolean) =>
    update((d) => {
      const others = d.airRaidPicked.filter((x) => airRaidKey(x) !== airRaidKey(s))
      if (!on) return { ...d, airRaidPicked: others }
      if (others.length >= COUNT_LIMITS.airRaidPicked) return d
      return { ...d, airRaidPicked: [...others, { ...s, id: newId() }] }
    })
  /** 換地區或條件時從頭列起 */
  const change = (run: () => void) => {
    run()
    setLimit(PAGE)
  }

  const located = useMemo(() => locatedAirRaid(list), [list])
  const intro = <LocationPanel location={location} />

  if (location.state.kind === 'ready') {
    return (
      <>
        {intro}
        {full && <p className="field-warning">{t('已達 {0} 筆上限。', COUNT_LIMITS.airRaidPicked)}</p>}
        <NoCoordinates list={list} />
        <NearbyList
          at={location.state.at}
          items={located}
          issues={list.issues}
          absent={
            <>
              {t('{0}：', t('這些縣市沒有可用的清單，不會出現在下面，不代表附近沒有'))}
              <span lang={ZH}>{Object.keys(list.unavailable).join('、')}</span>
            </>
          }
          testId="air-raid-nearby"
          itemKey={airRaidKey}
          picked={picked}
          full={full}
          onToggle={toggle}
        >
          {(s) => (
            <>
              <AirRaidText s={s} />
              <ItemSource s={s} />
            </>
          )}
        </NearbyList>
      </>
    )
  }

  return (
    <>
      {intro}
      <div className="shelter-filters">
        <SelectField
          label={t('縣市')}
          value={county}
          options={[choose, ...[...Object.keys(list.counties), ...Object.keys(list.unavailable)].map(zh)]}
          onChange={(c) =>
            change(() => {
              setCounty(c)
              setTown('')
              setVillage('')
              setQuery('')
            })
          }
        />
        <SelectField
          label={t('鄉鎮市區')}
          value={town}
          disabled={!source}
          options={[
            choose,
            ...Object.keys(source?.towns ?? {}).map((x) => (x ? zh(x) : { value: NO_TOWN, label: t('官方未註明鄉鎮市區') })),
          ]}
          onChange={(x) =>
            change(() => {
              setTown(x)
              setVillage('')
              setQuery('')
            })
          }
        />
        <SelectField
          label={t('村里')}
          value={village}
          disabled={!town}
          options={[{ value: '', label: t('全部') }, ...Object.keys((source && own(source.towns, townKey)) ?? {}).filter(Boolean).map(zh)]}
          onChange={(v) => change(() => setVillage(v))}
        />
      </div>
      {town && (
        <TextField
          label={t('用名稱或路名篩選')}
          value={query}
          max={QUERY_MAX}
          onChange={(q) => change(() => setQuery(q))}
        />
      )}
      {source && (
        <div className="notice shelter-text" data-testid="air-raid-source">
          <Source s={source} />
        </div>
      )}
      <div role="status">
        {reason && (
          <p className="notice">
            {reason === 'blocked'
              ? t('這個縣市沒有找到可用的公開清單：官方有公布，但網站不讓程式下載，所以這裡沒有收錄。請用下方按鈕到警政署網站查詢，再自己填寫。')
              : t('這個縣市沒有找到可用的公開清單。請用下方按鈕到警政署網站查詢，再自己填寫。')}
          </p>
        )}
        {town &&
          (matched.length ? (
            <p>
              {t('符合的有 {0} 處，目前列出 {1} 處。同村里的排在一起，順序不代表遠近或安全程度，也不代表現在有開放。', matched.length, shown.length)}{' '}
              {matched.length > shown.length && t('選村里或輸入路名可以縮小範圍。')}
            </p>
          ) : (
            <p>{t('沒有符合的場所。請換個字，或把村里改成「全部」。')}</p>
          ))}
        {full && <p className="field-warning">{t('已達 {0} 筆上限。', COUNT_LIMITS.airRaidPicked)}</p>}
      </div>
      {reason && (
        <div className="guidance-tools">
          <ExternalLink s={{ name: '到警政署網站查防空避難處所', url: AIR_RAID_LOOKUP }} className="link-button" />
        </div>
      )}
      {town && (source?.hidden ?? 0) > 0 && <p className="hint">{t('官方名稱看起來像個人姓名時，這裡不收錄，只顯示類別或地址。')}</p>}
      {shown.some((s) => hasMissingChar({ ...s, name: s.name + s.kind })) && (
        <p className="hint">{t('名稱或地址裡的「?」是官方資料原本就缺少的字。')}</p>
      )}
      {shown.length > 0 && (
        <ul className="shelter-list" data-testid="air-raid-list" ref={listRef}>
          {shown.map((s) => {
            const key = airRaidKey(s)
            const on = picked.has(key)
            return (
              <li key={key}>
                <label className="check">
                  <input type="checkbox" checked={on} disabled={full && !on} onChange={(e) => toggle(s, e.target.checked)} />
                  <AirRaidText s={s} issue={issues.get(s)} />
                </label>
              </li>
            )
          })}
        </ul>
      )}
      {matched.length > shown.length && (
        <button
          type="button"
          onClick={() => {
            focusRow.current = shown.length
            setLimit(limit + PAGE)
          }}
        >
          {t('再顯示 {0} 處', Math.min(PAGE, matched.length - shown.length))}
        </button>
      )}
    </>
  )
}

export type AirRaidState = { kind: 'closed' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'open'; list: AirRaidData }

/** 從各縣市官方清單勾選防空避難處所 */
export function AirRaidList({ data, update, announce, lists }: Pick<EditorProps, 'data' | 'update' | 'announce'> & { lists: ReturnType<typeof useShelterLists> }) {
  const focus = useListFocus()
  const { airRaid: state, setAirRaid: setState, location, county, setCounty } = lists
  const title = useId()
  const open = () => {
    setState({ kind: 'loading' })
    loadAirRaid().then(
      (list) => setState({ kind: 'open', list }),
      () => setState({ kind: 'failed' }),
    )
  }
  // 座標的問題不存進草稿與備份，清單打開時才查得到
  const inList = useMemo(
    () => new Map(state.kind !== 'open' ? [] : data.airRaidPicked.map((s) => [s.id, airRaidPoints(state.list, s.county, s.town, s.village).find((x) => airRaidKey(x.item) === airRaidKey(s))])),
    [state, data.airRaidPicked],
  )

  return (
    <div ref={focus.ref} role="group" aria-labelledby={title}>
      <h5 id={title}>{t('從官方清單勾選')}</h5>
      <p className="hint">{t('最多 {0} 處。清單由各縣市公布，日期新舊不同，有些沒有場所名稱。', COUNT_LIMITS.airRaidPicked)}</p>
      {data.airRaidPicked.length > 0 && (
        <ul className="shelter-list" data-testid="picked-air-raid" aria-label={t('已選的防空避難處所')}>
          {data.airRaidPicked.map((s) => (
            <li key={s.id} data-row={s.id} tabIndex={-1} aria-label={airRaidTitle(s)}>
              <AirRaidText s={s} issue={inList.get(s.id)?.issue} />
              <span className="shelter-text">
                <ItemSource s={s} />
              </span>
              {state.kind === 'open' && !inList.get(s.id) && (
                <p className="field-warning">{t('注意：這一處和目前的官方清單不一致，可能已更新或移除。請刪除後重新挑選。')}</p>
              )}
              <button
                type="button"
                className="remove"
                aria-label={t('刪除{0}', airRaidTitle(s))}
                onClick={() => {
                  focus.afterRemove(data.airRaidPicked, s.id)
                  update((d) => ({ ...d, airRaidPicked: d.airRaidPicked.filter((x) => x.id !== s.id) }))
                  announce(t('已刪除{0}', airRaidTitle(s)))
                }}
              >
                {t('刪除')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* 同一顆按鈕負責打開、重試與收起，載入前後鍵盤焦點都不會跑掉 */}
      <button
        type="button"
        data-add
        data-testid="air-raid-open"
        aria-expanded={state.kind === 'open'}
        aria-disabled={state.kind === 'loading'}
        onClick={() => {
          if (state.kind === 'open') {
            setState({ kind: 'closed' })
            setCounty('')
          } else if (state.kind !== 'loading') open()
        }}
      >
        {state.kind === 'open'
          ? t('收起防空避難清單')
          : state.kind === 'failed'
            ? t('再試一次')
            : t('載入防空避難清單（約 {0} MB）', AIR_RAID_MB)}
      </button>
      {state.kind === 'closed' && (
        <p className="hint">{t('按下才會下載。一次下載全國資料，所以網站主機看不出你選了哪個縣市。')}</p>
      )}
      <p role="status" className="hint">
        {state.kind === 'loading' && t('正在載入官方清單…')}
      </p>
      {state.kind === 'failed' && (
        <p className="error" role="alert">
          {t(
            '錯誤：{0}',
            t('官方清單沒有載入成功，可能是網路不穩或網站剛更新。你填的內容沒有改變，請再試一次。如果還是不行，先到最後一步匯出備份檔，再重新整理頁面。'),
          )}
        </p>
      )}
      {state.kind === 'open' && <Picker list={state.list} data={data} update={update} location={location} county={county} setCounty={setCounty} />}
    </div>
  )
}
