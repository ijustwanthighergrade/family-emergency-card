import { useId, useMemo, useState } from 'react'
import { getLang, t } from '../i18n'
import {
  airRaidHasContent,
  COUNT_LIMITS,
  newAirRaidShelter,
  newId,
  TEXT_LIMITS as L,
  type AirRaidShelter,
} from '../model'
import {
  allShelterPoints,
  fullAddress,
  hasMissingChar,
  HAZARDS,
  loadShelters,
  shelterKey,
  shelterPoints,
  type Hazard,
  type OfficialShelter,
  type ShelterData,
  own,
} from '../shelters'
import { ISSUES, type Issue } from '../nearby'
import { SHELTER_DATASET } from '../openData'
import { AirRaidList, type AirRaidState } from './AirRaidList'
import type { EditorProps } from './Editor'
import { AddButton, replace, Row, TextField, useListFocus } from './Fields'
import type { OpenLists } from './Sources'
import { LocationPanel, NearbyList, useLocation, type LocationControl } from './NearbySort'
import { NO_TOWN, SelectField, ZH } from './SelectField'
import { AreaIssue, PointIssue } from './SourceIssues'

/** 場所的名稱、地址與適用災害。勾選清單與已選清單共用，兩邊看到的內容才會一致。 */
function ShelterText({ s, issue }: { s: OfficialShelter; issue?: Issue | null }) {
  return (
    <span className="shelter-text">
      <strong lang={ZH}>{s.name}</strong>
      {s.address ? (
        <span className="small" lang={ZH}>
          {fullAddress(s)}
        </span>
      ) : (
        <span className="small">{t('官方資料沒有地址')}</span>
      )}
      <span className="small">
        {t('{0}：', t('適用災害'))}
        {s.hazards.map((h) => t(h)).join(t('、')) || t('官方資料未註明')}
      </span>
      <AreaIssue s={s} />
      <PointIssue issue={issue} s={s} />
    </span>
  )
}

function Picker({ list, data, update, location }: { list: ShelterData; location: LocationControl } & Pick<EditorProps, 'data' | 'update'>) {
  const [county, setCounty] = useState('')
  const [town, setTown] = useState('')
  const [hazard, setHazard] = useState<Hazard | ''>('')

  const points = county && town ? shelterPoints(list, county, town === NO_TOWN ? '' : town) : []
  const issues = new Map(points.map((p) => [p.item, p.issue]))
  const all = points.map((p) => p.item)
  const shown = hazard ? all.filter((s) => s.hazards.includes(hazard)) : all
  const unlabelled = hazard ? all.filter((s) => s.hazards.length === 0).length : 0
  const picked = new Set(data.shelters.map(shelterKey))
  const full = data.shelters.length >= COUNT_LIMITS.shelters
  const choose = { value: '', label: t('請選擇') }

  const toggle = (s: OfficialShelter, on: boolean) =>
    update((d) => {
      const others = d.shelters.filter((x) => shelterKey(x) !== shelterKey(s))
      if (!on) return { ...d, shelters: others }
      if (others.length >= COUNT_LIMITS.shelters) return d
      return { ...d, shelters: [...others, { ...s, id: newId(), downloadedOn: list.downloadedOn }] }
    })

  const everything = useMemo(() => allShelterPoints(list), [list])
  // 篩選災害類別時，沒列入排序的筆數也只算符合的
  const nearby = useMemo(() => {
    const matched = hazard ? everything.filter((x) => x.item.hazards.includes(hazard)) : everything
    const issues = Object.fromEntries(ISSUES.map((k) => [k, matched.filter((x) => x.issue === k).length])) as Record<Issue, number>
    return { items: matched.filter((x) => !x.issue), issues }
  }, [everything, hazard])
  const intro = <LocationPanel location={location} />
  const hazardField = (
    <SelectField
      label={t('災害類別')}
      value={hazard}
      options={[{ value: '', label: t('全部') }, ...HAZARDS.map((h) => ({ value: h, label: t(h) }))]}
      onChange={(h) => setHazard(h as Hazard | '')}
    />
  )

  if (location.state.kind === 'ready') {
    return (
      <>
        {intro}
        <div className="shelter-filters">{hazardField}</div>
        {hazard && <p className="hint">{t('官方資料未註明災害類別的場所，選「全部」才會列出。')}</p>}
        {full && <p className="field-warning">{t('已達 {0} 筆上限。', COUNT_LIMITS.shelters)}</p>}
        <NearbyList
          key={hazard}
          at={location.state.at}
          items={nearby.items}
          issues={nearby.issues}
          testId="shelter-nearby"
          itemKey={shelterKey}
          picked={picked}
          full={full}
          onToggle={toggle}
        >
          {(s) => <ShelterText s={s} />}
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
          options={[choose, ...Object.keys(list.counties).map((c) => ({ value: c, label: c, zh: true }))]}
          onChange={(c) => {
            setCounty(c)
            setTown('')
          }}
        />
        <SelectField
          label={t('鄉鎮市區')}
          value={town}
          disabled={!county}
          options={[
            choose,
            ...Object.keys(own(list.counties, county) ?? {}).map((x) =>
              x ? { value: x, label: x, zh: true } : { value: NO_TOWN, label: t('官方未註明鄉鎮市區') },
            ),
          ]}
          onChange={setTown}
        />
        {hazardField}
      </div>
      <div role="status">
        {town && <p>{t('共 {0} 處，同村里的排在一起。順序不代表遠近或安全程度，也不代表現在有開放。', shown.length)}</p>}
        {unlabelled > 0 && <p>{t('另有 {0} 處官方資料未註明災害類別，選「全部」才會列出。', unlabelled)}</p>}
        {full && <p className="field-warning">{t('已達 {0} 筆上限。', COUNT_LIMITS.shelters)}</p>}
      </div>
      {shown.some(hasMissingChar) && (
        <p className="hint">{t('名稱或地址裡的「?」是官方資料原本就缺少的字。')}</p>
      )}
      {shown.length > 0 && (
        <ul className="shelter-list" data-testid="shelter-list">
          {shown.map((s) => {
            const key = shelterKey(s)
            const on = picked.has(key)
            return (
              <li key={key}>
                <label className="check">
                  <input type="checkbox" checked={on} disabled={full && !on} onChange={(e) => toggle(s, e.target.checked)} />
                  <ShelterText s={s} issue={issues.get(s)} />
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

type LoadState = { kind: 'closed' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'open'; list: ShelterData }

/** 兩份清單的載入狀態與目前縣市。放在步驟這一層，步驟最下方的來源框才知道要列什麼。只在記憶體。 */
export function useShelterLists() {
  const location = useLocation()
  const [shelters, setShelters] = useState<LoadState>({ kind: 'closed' })
  const [airRaid, setAirRaid] = useState<AirRaidState>({ kind: 'closed' })
  const [county, setCounty] = useState('')
  const open: OpenLists = {
    shelters: shelters.kind === 'open' ? shelters.list : undefined,
    airRaid: airRaid.kind === 'open' ? airRaid.list : undefined,
    // 依距離排序時不分縣市
    county: location.state.kind === 'ready' ? '' : county,
  }
  return { location, shelters, setShelters, airRaid, setAirRaid, county, setCounty, open }
}

type SectionProps = EditorProps & { lists: ReturnType<typeof useShelterLists> }

function OfficialShelters({ data, update, announce, lists }: SectionProps) {
  const focus = useListFocus()
  const { shelters: state, setShelters: setState, location } = lists
  const title = useId()
  const open = () => {
    setState({ kind: 'loading' })
    loadShelters().then(
      (list) => setState({ kind: 'open', list }),
      () => setState({ kind: 'failed' }),
    )
  }
  // 座標的問題不存進草稿與備份，清單打開時才查得到
  const inList = useMemo(
    () => new Map(state.kind !== 'open' ? [] : data.shelters.map((s) => [s.id, shelterPoints(state.list, s.county, s.town).find((x) => shelterKey(x.item) === shelterKey(s))])),
    [state, data.shelters],
  )

  return (
    <section className="row" aria-labelledby={title} ref={focus.ref}>
      <h4 id={title}>{t('避難收容處所（地震、水災等用）')}</h4>
      <p className="hint">{t('從官方清單勾選要印在卡片上的場所，最多 {0} 處。每一處適用的災害不同，請一起確認。', COUNT_LIMITS.shelters)}</p>
      {(state.kind === 'open' || data.shelters.length > 0) && (
        <p className="hint" data-testid="shelter-source">
          {t('{0}：', t('來源機關'))}
          <span lang={ZH}>{SHELTER_DATASET.agency}</span>
          {t('、')}
          {t('{0}：', t('資料日期'))}
          {t('不知道')}
        </p>
      )}
      {data.shelters.length > 0 && (
        <>
          <h5>{t('已選的收容處所')}</h5>
          <ul className="shelter-list" data-testid="picked-shelters">
            {data.shelters.map((s) => (
              <li key={s.id} data-row={s.id} tabIndex={-1} aria-label={s.name}>
                <ShelterText s={s} issue={inList.get(s.id)?.issue} />
                {state.kind === 'open' && !inList.get(s.id) && (
                  <p className="field-warning">{t('注意：這一處和目前的官方清單不一致，可能已更新或移除。請刪除後重新挑選。')}</p>
                )}
                <button
                  type="button"
                  className="remove"
                  aria-label={t('刪除{0}', s.name)}
                  onClick={() => {
                    focus.afterRemove(data.shelters, s.id)
                    update((d) => ({ ...d, shelters: d.shelters.filter((x) => x.id !== s.id) }))
                    announce(t('已刪除{0}', s.name))
                  }}
                >
                  {t('刪除')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {/* 同一顆按鈕負責打開、重試與收起，載入前後鍵盤焦點都不會跑掉 */}
      <button
        type="button"
        data-add
        aria-expanded={state.kind === 'open'}
        aria-disabled={state.kind === 'loading'}
        onClick={() => {
          if (state.kind === 'open') setState({ kind: 'closed' })
          else if (state.kind !== 'loading') open()
        }}
      >
        {state.kind === 'open' ? t('收起官方清單') : state.kind === 'failed' ? t('再試一次') : t('打開官方清單')}
      </button>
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
      {state.kind === 'open' && <Picker list={state.list} data={data} update={update} location={location} />}
    </section>
  )
}

function AirRaidShelters({ data, update, confirm, announce, lists }: SectionProps) {
  const focus = useListFocus()
  const title = useId()
  const set = (id: string, patch: Partial<AirRaidShelter>) =>
    update((d) => ({ ...d, airRaidShelters: replace(d.airRaidShelters, id, patch) }))
  const remove = (a: AirRaidShelter, legend: string) => {
    const run = () => {
      focus.afterRemove(data.airRaidShelters, a.id)
      update((d) => ({ ...d, airRaidShelters: d.airRaidShelters.filter((x) => x.id !== a.id) }))
      announce(t('已刪除{0}', legend))
    }
    if (airRaidHasContent(a)) {
      confirm({ title: t('刪除{0}？', legend), body: t('刪除後無法復原。'), confirmLabel: t('刪除'), onConfirm: run })
    } else run()
  }
  return (
    <section className="row" aria-labelledby={title}>
      <h4 id={title}>{t('防空避難處所（空襲用）')}</h4>
      <AirRaidList data={data} update={update} announce={announce} lists={lists} />
      <h5>{t('自己查、自己填')}</h5>
      <p className="hint">
        {t(
          '清單裡找不到，或你的縣市沒有清單時，請到警政署網站查詢，再把名稱和地址填回這裡，最多 {0} 處。請填避難處所的地址，不要填你家的住址。',
          COUNT_LIMITS.airRaidShelters,
        )}{' '}
        {t('查詢按鈕在這一步最上面的「官方怎麼建議」。')}
      </p>
      <div ref={focus.ref}>
        {data.airRaidShelters.map((a, i) => {
          const legend = t('防空避難處所 {0}', i + 1)
          return (
            <Row key={a.id} id={a.id} legend={legend} onRemove={() => remove(a, legend)}>
              <TextField label={t('名稱')} value={a.name} max={L.shelterName} onChange={(name) => set(a.id, { name })} />
              <TextField
                label={t('地址')}
                multiline
                value={a.address}
                max={L.shelterAddress}
                onChange={(address) => set(a.id, { address })}
              />
            </Row>
          )
        })}
        <AddButton
          label={t('新增防空避難處所')}
          count={data.airRaidShelters.length}
          max={COUNT_LIMITS.airRaidShelters}
          onAdd={() => {
            const a = newAirRaidShelter()
            focus.afterAdd(a.id)
            update((d) => ({ ...d, airRaidShelters: [...d.airRaidShelters, a] }))
          }}
        />
      </div>
      <p className="hint">{t('由家人自行查詢填寫，不是官方確認的資料。')}</p>
    </section>
  )
}

export function NearbyShelters(props: SectionProps) {
  return (
    <>
      <h3>{t('我家附近的避難地點（選填）')}</h3>
      <p className="hint">{t('空襲和地震、水災要去的地方不同，卡片上會分開列。這裡不需要你家的住址；只有你按下「用我現在的位置排序」，才會取得位置。')}</p>
      <p className="hint">
        {t(props.data.sheltersInCompact ? '避難地點目前兩個版本都會印。' : '避難地點目前會印在完整版，不會印在精簡版。')}{' '}
        {t('要改的話，請在「預覽、列印與下載」裡勾選。')}
      </p>
      {/* 兩份清單共用的提醒只寫在這裡，不在各清單重複 */}
      <ul className="notice reminders">
        <li>{t('場所不一定開放，以政府當時公告為準。')}</li>
        <li>{t('座標可能有誤，前往前請核對地址。')}</li>
        <li>{t('距離是直線距離，不是步行距離，也不代表能走到、安全或有開放。')}</li>
        <li>{t('也可以依直線距離排序。定位的是你現在的位置，不一定是家裡；要找家附近的，請在家裡按。位置只在這台裝置上計算，不上傳、不保存。')}</li>
        {getLang() !== 'zh' && <li>{t('地名、場所名稱與地址以官方中文顯示，可以對照門牌或信件上的地址。')}</li>}
      </ul>
      <OfficialShelters {...props} />
      <AirRaidShelters {...props} />
    </>
  )
}
