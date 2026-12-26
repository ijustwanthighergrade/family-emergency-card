import { useId, type ReactNode } from 'react'
import {
  CARE_FIELDS,
  careHasContent,
  contactHasContent,
  COUNT_LIMITS,
  HOUSEHOLD,
  localDate,
  memberLabel,
  newCare,
  newChecklistItem,
  newContact,
  newMember,
  removeContact,
  removeMember,
  TEXT_LIMITS as L,
  type CardData,
  type CareNeed,
  type Contact,
  type Place,
} from '../model'
import type { ConfirmRequest } from './ConfirmDialog'
import { CheckField, Panel, TextField, useListFocus } from './Fields'

const filled = (s: string) => s.trim() !== ''
const countStatus = (n: number, unit: string) => (n ? `已填 ${n} ${unit}` : '尚未填寫')

interface Props {
  data: CardData
  update: (fn: (d: CardData) => CardData) => void
  confirm: (r: ConfirmRequest) => void
  announce: (msg: string) => void
}

function Row(props: { id: string; legend: string; inline?: boolean; onRemove: () => void; children: ReactNode }) {
  return (
    <fieldset className={props.inline ? 'row row-inline' : 'row'} data-row={props.id} tabIndex={-1}>
      <legend>{props.legend}</legend>
      <div className="row-body">
        {props.children}
        <button type="button" className="remove" aria-label={`刪除${props.legend}`} onClick={props.onRemove}>
          刪除{!props.inline && props.legend}
        </button>
      </div>
    </fieldset>
  )
}

function AddButton(props: { label: string; count: number; max: number; onAdd: () => void }) {
  const full = props.count >= props.max
  return (
    <>
      <button type="button" data-add className="add" aria-disabled={full} onClick={() => !full && props.onAdd()}>
        ＋ {props.label}
      </button>
      {full && <p className="hint">已達 {props.max} 筆上限。</p>}
    </>
  )
}

const replace = <T extends { id: string }>(items: T[], id: string, patch: Partial<T>): T[] =>
  items.map((x) => (x.id === id ? { ...x, ...patch } : x))

function Basics({ data, update, confirm, announce }: Props) {
  const focus = useListFocus()
  const dateId = useId()
  const remove = (id: string, legend: string) => {
    const run = () => {
      focus.afterRemove(data.members, id)
      update((d) => removeMember(d, id))
      announce(`已刪除${legend}`)
    }
    const linked = data.care.filter((c) => c.memberId === id && careHasContent(c)).length
    const name = data.members.find((m) => m.id === id)?.name.trim()
    if (linked || name) {
      confirm({
        title: `刪除${name ? `「${name}」` : legend}？`,
        body: linked ? `這位成員的 ${linked} 筆照護需求也會一起刪除。` : '刪除後無法復原。',
        confirmLabel: '刪除',
        onConfirm: run,
      })
    } else run()
  }
  return (
    <Panel
      title="1. 家庭基本資訊"
      status={countStatus(data.members.filter((m) => filled(m.name)).length, '位成員')}
      startOpen
      intro="可以只填暱稱。不需要身分證字號、生日或完整住址。"
    >
      <TextField
        label="卡片名稱"
        value={data.title}
        max={L.title}
        onChange={(title) => update((d) => ({ ...d, title }))}
      />
      <div className="field-block">
        <label htmlFor={dateId}>最後確認日期</label>
        <div className="inline">
          <input
            id={dateId}
            type="date"
            max="9999-12-31"
            value={data.confirmedOn}
            onChange={(e) => {
              const confirmedOn = e.target.value
              update((d) => ({ ...d, confirmedOn }))
            }}
          />
          <button type="button" onClick={() => update((d) => ({ ...d, confirmedOn: localDate() }))}>
            填入今天
          </button>
        </div>
      </div>
      <div ref={focus.ref}>
        {data.members.map((m, i) => (
          <Row key={m.id} id={m.id} inline legend={`成員 ${i + 1}`} onRemove={() => remove(m.id, `成員 ${i + 1}`)}>
            <TextField
              label="姓名或暱稱"
              value={m.name}
              max={L.name}
              onChange={(name) => update((d) => ({ ...d, members: replace(d.members, m.id, { name }) }))}
            />
          </Row>
        ))}
        <AddButton
          label="新增成員"
          count={data.members.length}
          max={COUNT_LIMITS.members}
          onAdd={() => {
            const m = newMember()
            focus.afterAdd(m.id)
            update((d) => ({ ...d, members: [...d.members, m] }))
          }}
        />
      </div>
    </Panel>
  )
}

function Contacts({ data, update, confirm, announce }: Props) {
  const focus = useListFocus()
  const set = (id: string, patch: Partial<Contact>) =>
    update((d) => ({ ...d, contacts: replace(d.contacts, id, patch) }))
  const remove = (c: Contact, legend: string) => {
    const run = () => {
      focus.afterRemove(data.contacts, c.id)
      update((d) => removeContact(d, c.id))
      announce(`已刪除${legend}`)
    }
    if (contactHasContent(c)) {
      confirm({
        title: `刪除${c.name.trim() ? `「${c.name.trim()}」` : legend}？`,
        body: '刪除後無法復原。',
        confirmLabel: '刪除',
        onConfirm: run,
      })
    } else run()
  }
  return (
    <Panel
      title="2. 緊急聯絡人"
      status={countStatus(data.contacts.filter(contactHasContent).length, '位')}
      startOpen
      intro="手機沒電時就查不到通訊錄，請把重要的電話寫下來。"
    >
      <p className="notice">
        <strong>外地聯絡人</strong>：住在其他縣市或國外、可以幫家人互相轉達消息的人。請從下面選一位標示。
      </p>
      <div ref={focus.ref}>
        {data.contacts.map((c, i) => {
          const legend = `聯絡人 ${i + 1}`
          return (
            <Row key={c.id} id={c.id} legend={legend} onRemove={() => remove(c, legend)}>
              <TextField label="姓名或稱呼" value={c.name} max={L.name} onChange={(name) => set(c.id, { name })} />
              <TextField
                label="關係"
                value={c.relation}
                max={L.relation}
                onChange={(relation) => set(c.id, { relation })}
              />
              <TextField
                label="電話"
                type="tel"
                value={c.phone}
                max={L.phone}
                hint="可以包含國碼、空格、連字號與分機。"
                onChange={(phone) => set(c.id, { phone })}
              />
              <TextField
                label="備註（選填）"
                multiline
                value={c.note}
                max={L.note}
                onChange={(note) => set(c.id, { note })}
              />
              <CheckField
                label="設為外地聯絡人"
                checked={data.outOfAreaContactId === c.id}
                hint={
                  data.outOfAreaContactId && data.outOfAreaContactId !== c.id
                    ? '只能設一位，改選會取代原本的人。'
                    : undefined
                }
                onChange={(on) => update((d) => ({ ...d, outOfAreaContactId: on ? c.id : null }))}
              />
              <CheckField
                label="放進隨身精簡卡"
                checked={c.inCompact}
                onChange={(inCompact) => set(c.id, { inCompact })}
              />
            </Row>
          )
        })}
        <AddButton
          label="新增聯絡人"
          count={data.contacts.length}
          max={COUNT_LIMITS.contacts}
          onAdd={() => {
            const c = newContact()
            focus.afterAdd(c.id)
            update((d) => ({ ...d, contacts: [...d.contacts, c] }))
          }}
        />
      </div>
    </Panel>
  )
}

function PlaceFields(props: { legend: string; hint: string; place: Place; onChange: (p: Place) => void }) {
  return (
    <fieldset className="row">
      <legend>{props.legend}</legend>
      <TextField
        label="地點"
        value={props.place.name}
        max={L.place}
        hint={props.hint}
        onChange={(name) => props.onChange({ ...props.place, name })}
      />
      <TextField
        label="補充說明（選填）"
        multiline
        value={props.place.detail}
        max={L.placeDetail}
        hint="例如哪個入口、附近地標、輪椅或推車怎麼進出。"
        onChange={(detail) => props.onChange({ ...props.place, detail })}
      />
    </fieldset>
  )
}

function Meeting({ data, update }: Props) {
  return (
    <Panel
      title="3. 集合與失聯計畫"
      status={filled(data.primaryPlace.name) ? '已填集合地點' : '尚未填寫'}
      startOpen
    >
      <p className="notice">
        集合地點與路線請先和家人一起確認、實際走過。真正需要移動時，仍以現場安全狀況與官方指示為準。這個工具不會推薦避難地點，也不會判斷路線是否安全。
      </p>
      <PlaceFields
        legend="第一集合地點"
        hint="全家都知道、走得到的地方。"
        place={data.primaryPlace}
        onChange={(primaryPlace) => update((d) => ({ ...d, primaryPlace }))}
      />
      <PlaceFields
        legend="備用集合地點"
        hint="第一地點到不了時改去這裡。"
        place={data.backupPlace}
        onChange={(backupPlace) => update((d) => ({ ...d, backupPlace }))}
      />
      <TextField
        label="聯絡不到彼此時，我們約定怎麼做"
        multiline
        value={data.lostContactPlan}
        max={L.plan}
        hint="例如先傳訊息給誰、在集合地點等多久、誰去接孩子。"
        onChange={(lostContactPlan) => update((d) => ({ ...d, lostContactPlan }))}
      />
    </Panel>
  )
}

function Care({ data, update, confirm, announce }: Props) {
  const focus = useListFocus()
  const base = useId()
  const set = (id: string, patch: Partial<CareNeed>) => update((d) => ({ ...d, care: replace(d.care, id, patch) }))
  const remove = (c: CareNeed, legend: string) => {
    const run = () => {
      focus.afterRemove(data.care, c.id)
      update((d) => ({ ...d, care: d.care.filter((x) => x.id !== c.id) }))
      announce(`已刪除${legend}`)
    }
    if (careHasContent(c)) {
      confirm({ title: `刪除${legend}？`, body: '刪除後無法復原。', confirmLabel: '刪除', onConfirm: run })
    } else run()
  }
  return (
    <Panel
      title="4. 個別照護需求"
      status={`選填・${countStatus(data.care.filter(careHasContent).length, '筆')}`}
      intro="請依醫師、藥師或照護者給你的資訊填寫。這個工具不提供診斷、劑量或醫療建議。"
    >
      <div ref={focus.ref}>
        {data.care.map((c, i) => {
          const legend = `照護需求 ${i + 1}`
          const sel = `${base}-${c.id}`
          const unassigned = c.memberId === '' && careHasContent(c)
          return (
            <Row key={c.id} id={c.id} legend={legend} onRemove={() => remove(c, legend)}>
              <div className="field-block">
                <label htmlFor={sel}>這是誰的需求</label>
                <select
                  id={sel}
                  value={c.memberId}
                  aria-describedby={unassigned ? `${sel}-warn` : undefined}
                  onChange={(e) => set(c.id, { memberId: e.target.value })}
                >
                  <option value="">請選擇</option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {memberLabel(data, m.id)}
                    </option>
                  ))}
                  <option value={HOUSEHOLD}>{memberLabel(data, HOUSEHOLD)}</option>
                </select>
                {unassigned && (
                  <p className="field-warning" id={`${sel}-warn`}>
                    注意：還沒選擇是誰，卡片上會顯示「尚未指定成員」。
                  </p>
                )}
              </div>
              {CARE_FIELDS.map(({ key, label }) => (
                <TextField
                  key={key}
                  label={label}
                  multiline
                  value={c[key]}
                  max={L.care}
                  onChange={(v) => set(c.id, { [key]: v })}
                />
              ))}
            </Row>
          )
        })}
        <AddButton
          label="新增照護需求"
          count={data.care.length}
          max={COUNT_LIMITS.care}
          onAdd={() => {
            const c = newCare()
            focus.afterAdd(c.id)
            update((d) => ({ ...d, care: [...d.care, c] }))
          }}
        />
      </div>
      <fieldset className="row">
        <legend>要不要印在卡片上</legend>
        <p className="hint">卡片遺失時，撿到的人看得到這些內容。預設都不放入。</p>
        <CheckField
          label="放進家庭完整版"
          checked={data.careInFull}
          onChange={(careInFull) => update((d) => ({ ...d, careInFull }))}
        />
        <CheckField
          label="放進隨身精簡卡"
          checked={data.careInCompact}
          onChange={(careInCompact) => update((d) => ({ ...d, careInCompact }))}
        />
      </fieldset>
    </Panel>
  )
}

function Checklist({ data, update, announce }: Props) {
  const focus = useListFocus()
  return (
    <Panel
      title="5. 準備清單"
      status={`已準備 ${data.checklist.filter((i) => i.checked).length}／${data.checklist.length} 項`}
      intro="用來提醒準備進度，不代表勾滿就能確保安全。需要的數量請依家庭狀況與官方指引決定。"
    >
      <div ref={focus.ref}>
        <ul className="checklist">
          {data.checklist.map((item, i) => {
            const name = item.text.trim() || `項目 ${i + 1}`
            return (
              <li key={item.id} data-row={item.id} tabIndex={-1} aria-label={name}>
                <label className="box">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    aria-label={`已準備：${name}`}
                    onChange={(e) => {
                      const checked = e.target.checked
                      update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { checked }) }))
                    }}
                  />
                </label>
                <TextField
                  label={`項目 ${i + 1}`}
                  value={item.text}
                  max={L.checklist}
                  onChange={(text) => update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { text }) }))}
                />
                <button
                  type="button"
                  className="remove"
                  aria-label={`刪除${name}`}
                  onClick={() => {
                    focus.afterRemove(data.checklist, item.id)
                    update((d) => ({ ...d, checklist: d.checklist.filter((x) => x.id !== item.id) }))
                    announce(`已刪除${name}`)
                  }}
                >
                  刪除
                </button>
              </li>
            )
          })}
        </ul>
        <AddButton
          label="新增項目"
          count={data.checklist.length}
          max={COUNT_LIMITS.checklist}
          onAdd={() => {
            const item = newChecklistItem()
            focus.afterAdd(item.id)
            update((d) => ({ ...d, checklist: [...d.checklist, item] }))
          }}
        />
      </div>
    </Panel>
  )
}

export function Editor(props: Props) {
  return (
    <>
      <Basics {...props} />
      <Contacts {...props} />
      <Meeting {...props} />
      <Care {...props} />
      <Checklist {...props} />
    </>
  )
}
