import { useId, useState } from 'react'
import { getLang, t } from '../i18n'
import {
  airRaidHasContent,
  COUNT_LIMITS,
  newAirRaidShelter,
  newId,
  TEXT_LIMITS as L,
  type AirRaidShelter,
  type CardData,
} from '../model'
import {
  AIR_RAID_LOOKUP,
  fullAddress,
  hasMissingChar,
  HAZARDS,
  loadShelters,
  shelterKey,
  sheltersIn,
  type Hazard,
  type OfficialShelter,
  type ShelterData,
} from '../shelters'
import type { EditorProps } from './Editor'
import { AddButton, CheckField, replace, Row, TextField, useListFocus } from './Fields'
import { ExternalLink } from './OfficialGuidance'

const ZH = 'zh-Hant-TW'

/** 場所的名稱、地址與適用災害。勾選清單與已選清單共用，兩邊看到的內容才會一致。 */
function ShelterText({ s }: { s: OfficialShelter }) {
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
    </span>
  )
}

function SelectField(props: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string; zh?: boolean }[]
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="field-block">
      <label htmlFor={id}>{props.label}</label>
      <select id={id} value={props.value} disabled={props.disabled} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value} lang={o.zh ? ZH : undefined}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** select 的空值代表尚未選擇，所以官方沒註明的鄉鎮市區另用一個值 */
const NO_TOWN = '-'

function Picker({ list, data, update }: { list: ShelterData } & Pick<EditorProps, 'data' | 'update'>) {
  const [county, setCounty] = useState('')
  const [town, setTown] = useState('')
  const [hazard, setHazard] = useState<Hazard | ''>('')

  const all = county && town ? sheltersIn(list, county, town === NO_TOWN ? '' : town) : []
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

  return (
    <>
      {getLang() !== 'zh' && (
        <p className="hint">{t('地名、場所名稱與地址以官方中文顯示，可以對照門牌或信件上的地址。')}</p>
      )}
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
            ...Object.keys(list.counties[county] ?? {}).map((x) =>
              x ? { value: x, label: x, zh: true } : { value: NO_TOWN, label: t('官方未註明鄉鎮市區') },
            ),
          ]}
          onChange={setTown}
        />
        <SelectField
          label={t('災害類別')}
          value={hazard}
          options={[{ value: '', label: t('全部') }, ...HAZARDS.map((h) => ({ value: h, label: t(h) }))]}
          onChange={(h) => setHazard(h as Hazard | '')}
        />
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
                  <ShelterText s={s} />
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

function OfficialShelters({ data, update, announce }: EditorProps) {
  const focus = useListFocus()
  const [state, setState] = useState<LoadState>({ kind: 'closed' })
  const title = useId()
  const open = () => {
    setState({ kind: 'loading' })
    loadShelters().then(
      (list) => setState({ kind: 'open', list }),
      () => setState({ kind: 'failed' }),
    )
  }
  const outdated = (s: CardData['shelters'][number]) =>
    state.kind === 'open' && !sheltersIn(state.list, s.county, s.town).some((x) => shelterKey(x) === shelterKey(s))
  const dates = [...new Set(data.shelters.map((s) => s.downloadedOn))].sort()
  const source = state.kind === 'open' ? state.list.downloadedOn : dates.join(t('、'))

  return (
    <section className="row" aria-labelledby={title} ref={focus.ref}>
      <h4 id={title}>{t('避難收容處所（地震、水災等用）')}</h4>
      <p className="hint">{t('從官方清單勾選要印在卡片上的場所，最多 {0} 處。每一處適用的災害不同，請一起確認。', COUNT_LIMITS.shelters)}</p>
      {data.shelters.length > 0 && (
        <>
          <h5>{t('已選的收容處所')}</h5>
          <ul className="shelter-list" data-testid="picked-shelters">
            {data.shelters.map((s) => (
              <li key={s.id} data-row={s.id} tabIndex={-1} aria-label={s.name}>
                <ShelterText s={s} />
                {outdated(s) && (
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
      {state.kind === 'open' && <Picker list={state.list} data={data} update={update} />}
      {source && (
        <p className="hint">
          {t('資料來源：內政部消防署「避難收容處所點位檔」，{0} 下載，依政府資料開放授權條款第 1 版使用。', source)}{' '}
          {t('場所不一定開放，以政府當時公告為準。')}
        </p>
      )}
    </section>
  )
}

function AirRaidShelters({ data, update, confirm, announce }: EditorProps) {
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
      <p className="hint">
        {t(
          '這一種沒有可以直接挑選的清單。請到警政署網站查詢，再把名稱和地址填回這裡，最多 {0} 處。請填避難處所的地址，不要填你家的住址。',
          COUNT_LIMITS.airRaidShelters,
        )}
      </p>
      <div className="guidance-tools">
        <ExternalLink s={{ name: '到警政署網站查防空避難處所', url: AIR_RAID_LOOKUP }} className="link-button" />
      </div>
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

export function NearbyShelters(props: EditorProps) {
  const { data, update } = props
  return (
    <>
      <h3>{t('我家附近的避難地點（選填）')}</h3>
      <p className="hint">{t('空襲和地震、水災要去的地方不同，卡片上會分開列。這裡不需要你家的住址，也不會取得你的位置。')}</p>
      <OfficialShelters {...props} />
      <AirRaidShelters {...props} />
      <CheckField
        label={t('把避難地點放進隨身精簡卡')}
        checked={data.sheltersInCompact}
        hint={t('完整版一定會印。放進小卡會增加張數。')}
        onChange={(sheltersInCompact) => update((d) => ({ ...d, sheltersInCompact }))}
      />
    </>
  )
}
