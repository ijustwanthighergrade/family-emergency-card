import { useId, useState } from 'react'
import {
  CARE_FIELDS,
  careHasContent,
  contactHasContent,
  copyMember,
  COUNT_LIMITS,
  HOUSEHOLD,
  isRole,
  localDate,
  memberLabel,
  memberText,
  newCare,
  newChecklistItem,
  newContact,
  newMember,
  removeContact,
  removeMember,
  ROLES,
  TEXT_LIMITS as L,
  type CardData,
  type CareNeed,
  type Contact,
  type Member,
  type Place,
} from '../model'
import { t } from '../i18n'
import type { ConfirmRequest } from './ConfirmDialog'
import { AddButton, CheckField, Panel, replace, Row, TextField, useListFocus } from './Fields'
import { NearbyShelters } from './NearbyShelters'
import { SelectField } from './SelectField'

export interface EditorProps {
  data: CardData
  update: (fn: (d: CardData) => CardData) => void
  confirm: (r: ConfirmRequest) => void
  announce: (msg: string) => void
}

function Basics({ data, update, confirm, announce }: EditorProps) {
  const focus = useListFocus()
  const dateId = useId()
  const set = (id: string, patch: Partial<Member>) => update((d) => ({ ...d, members: replace(d.members, id, patch) }))
  const remove = (id: string, legend: string) => {
    const run = () => {
      focus.afterRemove(data.members, id)
      update((d) => removeMember(d, id))
      announce(t('已刪除{0}', legend))
    }
    const linked = data.care.filter((c) => c.memberId === id && careHasContent(c)).length
    const m = data.members.find((x) => x.id === id)
    const name = m && memberText(m) && memberLabel(data, id)
    if (linked || name) {
      confirm({
        title: name ? t('刪除「{0}」？', name) : t('刪除{0}？', legend),
        body: linked ? t('這位成員的 {0} 筆照護需求也會一起刪除。', linked) : t('刪除後無法復原。'),
        confirmLabel: t('刪除'),
        onConfirm: run,
      })
    } else run()
  }
  return (
    <Panel
      step={0}
      intro={t('姓名（可用暱稱）或身分填一個即可。不需要身分證字號、生日或完整住址。')}
    >
      <TextField
        label={t('卡片名稱')}
        value={data.title}
        max={L.title}
        onChange={(title) => update((d) => ({ ...d, title }))}
      />
      <div className="field-block">
        <label htmlFor={dateId}>{t('最後確認日期')}</label>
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
            {t('填入今天')}
          </button>
        </div>
      </div>
      <div ref={focus.ref}>
        {data.members.map((m, i) => (
          <Row key={m.id} id={m.id} inline legend={t('成員 {0}', i + 1)} onRemove={() => remove(m.id, t('成員 {0}', i + 1))}>
            <div className="member-fields">
              <TextField label={t('姓名或暱稱')} value={m.name} max={L.name} onChange={(name) => set(m.id, { name })} />
              <SelectField
                label={t('身分（選填）')}
                value={m.role}
                options={[{ value: '', label: t('未選擇') }, ...Object.entries(ROLES).map(([value, label]) => ({ value, label: t(label) }))]}
                onChange={(role) => set(m.id, { role: isRole(role) ? role : '', roleOther: '' })}
              />
              {m.role === 'other' && (
                <TextField
                  label={t('自己填身分')}
                  value={m.roleOther}
                  max={L.roleOther}
                  onChange={(roleOther) => set(m.id, { roleOther })}
                />
              )}
            </div>
          </Row>
        ))}
        <AddButton
          label={t('新增成員')}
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

/**
 * 從家庭成員帶入姓名與關係。用按鈕確認，不在選單改變時就動作：
 * 鍵盤上下鍵瀏覽選項時，部分瀏覽器會立刻觸發 change。
 */
function FromMember({ data, contact, onPick }: { data: CardData; contact: string; onPick: (m: Member) => void }) {
  const id = useId()
  const [picked, setPicked] = useState('')
  const members = data.members.filter((m) => m.role !== 'pet' && memberText(m))
  const member = members.find((m) => m.id === picked)
  if (!members.length) return null
  return (
    <div className="field-block">
      <label htmlFor={id}>{t('從家庭成員帶入（選填）')}</label>
      <p className="hint" id={`${id}-hint`}>
        {t('只會複製一次姓名與關係，之後兩邊各自修改。')}
      </p>
      <div className="inline">
        <select id={id} data-skip-focus value={member ? picked : ''} aria-describedby={`${id}-hint`} onChange={(e) => setPicked(e.target.value)}>
          <option value="">{t('請選擇')}</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {memberLabel(data, m.id)}
            </option>
          ))}
        </select>
        <button type="button" aria-label={t('帶入{0}', contact)} aria-disabled={!member} onClick={() => member && onPick(member)}>
          {t('帶入')}
        </button>
      </div>
    </div>
  )
}

function Contacts({ data, update, confirm, announce }: EditorProps) {
  const focus = useListFocus()
  const set = (id: string, patch: Partial<Contact>) =>
    update((d) => ({ ...d, contacts: replace(d.contacts, id, patch) }))
  const fill = (c: Contact, m: Member) => {
    const { patch, confirm: ask, replaced, added, kept } = copyMember(c, m)
    const labels = { name: t('姓名或稱呼'), relation: t('關係') }
    const run = () => {
      set(c.id, patch)
      // 接著要填的是電話
      focus.ref.current?.querySelector<HTMLElement>(`[data-row="${c.id}"] input[type=tel]`)?.focus()
      announce(t('已帶入「{0}」，請接著填電話。', memberLabel(data, m.id)))
    }
    if (!ask) return run()
    const stays = [c.phone.trim() && t('電話'), c.note.trim() && t('備註'), data.outOfAreaContactId === c.id && t('外地聯絡人')].filter(Boolean)
    confirm({
      title: replaced.length ? t('換掉已經填的內容？') : t('帶入「{0}」？', memberLabel(data, m.id)),
      body: [
        ...replaced.map((k) => t('{0}：「{1}」會換成「{2}」。', labels[k], c[k].trim(), patch[k]!)),
        ...added.map((k) => t('{0}：會填入「{1}」。', labels[k], patch[k]!)),
        ...kept.map((k) => t('{0}：「{1}」不會改變。', labels[k], c[k].trim())),
        ...(stays.length ? [t('會保留原本的：{0}。', stays.join(t('、')))] : []),
        ...(c.phone.trim() ? [t('請核對電話是不是這個人的。')] : []),
      ].join('\n'),
      confirmLabel: replaced.length ? t('換掉') : t('帶入'),
      onConfirm: run,
    })
  }
  const remove = (c: Contact, legend: string) => {
    const run = () => {
      focus.afterRemove(data.contacts, c.id)
      update((d) => removeContact(d, c.id))
      announce(t('已刪除{0}', legend))
    }
    if (contactHasContent(c)) {
      confirm({
        title: c.name.trim() ? t('刪除「{0}」？', c.name.trim()) : t('刪除{0}？', legend),
        body: t('刪除後無法復原。'),
        confirmLabel: t('刪除'),
        onConfirm: run,
      })
    } else run()
  }
  return (
    <Panel
      step={1}
      intro={t('手機沒電時就查不到通訊錄，請把重要的電話寫下來。')}
    >
      <p className="notice">
        <strong>{t('{0}：', t('外地聯絡人'))}</strong>
        {t('住在其他縣市或國外、可以幫家人互相轉達消息的人。請從下面選一位標示。')}{' '}
        {t('同住的家人可能一起受影響，通常不適合。')}
      </p>
      <div ref={focus.ref}>
        {data.contacts.map((c, i) => {
          const legend = t('聯絡人 {0}', i + 1)
          return (
            <Row key={c.id} id={c.id} legend={legend} onRemove={() => remove(c, legend)}>
              <FromMember data={data} contact={legend} onPick={(m) => fill(c, m)} />
              <TextField label={t('姓名或稱呼')} value={c.name} max={L.name} onChange={(name) => set(c.id, { name })} />
              <TextField
                label={t('關係')}
                value={c.relation}
                max={L.relation}
                onChange={(relation) => set(c.id, { relation })}
              />
              <TextField
                label={t('電話')}
                type="tel"
                value={c.phone}
                max={L.phone}
                hint={t('可以包含國碼、空格、連字號與分機。')}
                onChange={(phone) => set(c.id, { phone })}
              />
              <TextField
                label={t('備註（選填）')}
                multiline
                value={c.note}
                max={L.note}
                onChange={(note) => set(c.id, { note })}
              />
              <CheckField
                label={t('設為外地聯絡人')}
                checked={data.outOfAreaContactId === c.id}
                hint={
                  data.outOfAreaContactId && data.outOfAreaContactId !== c.id
                    ? t('只能設一位，改選會取代原本的人。')
                    : undefined
                }
                onChange={(on) => update((d) => ({ ...d, outOfAreaContactId: on ? c.id : null }))}
              />
              <CheckField
                label={t('放進隨身精簡卡')}
                checked={c.inCompact}
                onChange={(inCompact) => set(c.id, { inCompact })}
              />
            </Row>
          )
        })}
        <AddButton
          label={t('新增聯絡人')}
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
        label={t('地點')}
        value={props.place.name}
        max={L.place}
        hint={props.hint}
        onChange={(name) => props.onChange({ ...props.place, name })}
      />
      <TextField
        label={t('補充說明（選填）')}
        multiline
        value={props.place.detail}
        max={L.placeDetail}
        hint={t('例如哪個入口、附近地標、輪椅或推車怎麼進出。')}
        onChange={(detail) => props.onChange({ ...props.place, detail })}
      />
    </fieldset>
  )
}

function Meeting({ data, update, confirm, announce }: EditorProps) {
  return (
    <Panel
      step={2}
    >
      <p className="notice">
        {t('集合地點與路線請先和家人一起確認、實際走過。真正需要移動時，仍以現場安全狀況與官方指示為準。這個工具不會推薦避難地點，也不會判斷路線是否安全。')}
      </p>
      <PlaceFields
        legend={t('第一集合地點')}
        hint={t('全家都知道、走得到的地方。')}
        place={data.primaryPlace}
        onChange={(primaryPlace) => update((d) => ({ ...d, primaryPlace }))}
      />
      <PlaceFields
        legend={t('備用集合地點')}
        hint={t('第一地點到不了時改去這裡。')}
        place={data.backupPlace}
        onChange={(backupPlace) => update((d) => ({ ...d, backupPlace }))}
      />
      <TextField
        label={t('聯絡不到彼此時，我們約定怎麼做')}
        multiline
        value={data.lostContactPlan}
        max={L.plan}
        hint={t('例如先傳訊息給誰、在集合地點等多久、誰去接孩子。')}
        onChange={(lostContactPlan) => update((d) => ({ ...d, lostContactPlan }))}
      />
      <NearbyShelters data={data} update={update} confirm={confirm} announce={announce} />
    </Panel>
  )
}

function Care({ data, update, confirm, announce }: EditorProps) {
  const focus = useListFocus()
  const base = useId()
  const set = (id: string, patch: Partial<CareNeed>) => update((d) => ({ ...d, care: replace(d.care, id, patch) }))
  const remove = (c: CareNeed, legend: string) => {
    const run = () => {
      focus.afterRemove(data.care, c.id)
      update((d) => ({ ...d, care: d.care.filter((x) => x.id !== c.id) }))
      announce(t('已刪除{0}', legend))
    }
    if (careHasContent(c)) {
      confirm({ title: t('刪除{0}？', legend), body: t('刪除後無法復原。'), confirmLabel: t('刪除'), onConfirm: run })
    } else run()
  }
  return (
    <Panel
      step={3}
      intro={t('請依醫師、藥師或照護者給你的資訊填寫。這個工具不提供診斷、劑量或醫療建議。')}
    >
      <div ref={focus.ref}>
        {data.care.map((c, i) => {
          const legend = t('照護需求 {0}', i + 1)
          const sel = `${base}-${c.id}`
          const unassigned = c.memberId === '' && careHasContent(c)
          return (
            <Row key={c.id} id={c.id} legend={legend} onRemove={() => remove(c, legend)}>
              <div className="field-block">
                <label htmlFor={sel}>{t('這是誰的需求')}</label>
                <select
                  id={sel}
                  value={c.memberId}
                  aria-describedby={unassigned ? `${sel}-warn` : undefined}
                  onChange={(e) => set(c.id, { memberId: e.target.value })}
                >
                  <option value="">{t('請選擇')}</option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {memberLabel(data, m.id)}
                    </option>
                  ))}
                  <option value={HOUSEHOLD}>{memberLabel(data, HOUSEHOLD)}</option>
                </select>
                {data.members.some((m) => m.role === 'pet') && (
                  <p className="hint">{t('寵物已經列在成員裡，可以直接選。「全家／寵物」留給全家共用的需求，或沒有列出的寵物。')}</p>
                )}
                {unassigned && (
                  <p className="field-warning" id={`${sel}-warn`}>
                    {t('注意：還沒選擇是誰，卡片上會顯示「尚未指定成員」。')}
                  </p>
                )}
              </div>
              {CARE_FIELDS.map(({ key, label }) => (
                <TextField
                  key={key}
                  label={t(label)}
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
          label={t('新增照護需求')}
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
        <legend>{t('要不要印在卡片上')}</legend>
        <p className="hint">{t('卡片遺失時，撿到的人看得到這些內容。預設都不放入。')}</p>
        <CheckField
          label={t('放進家庭完整版')}
          checked={data.careInFull}
          onChange={(careInFull) => update((d) => ({ ...d, careInFull }))}
        />
        <CheckField
          label={t('放進隨身精簡卡')}
          checked={data.careInCompact}
          onChange={(careInCompact) => update((d) => ({ ...d, careInCompact }))}
        />
      </fieldset>
    </Panel>
  )
}

function Checklist({ data, update, announce }: EditorProps) {
  const focus = useListFocus()
  return (
    <Panel
      step={4}
      intro={t('用來提醒準備進度，不代表勾滿就能確保安全。需要的數量請依家庭狀況與官方指引決定。')}
    >
      <div ref={focus.ref}>
        <ul className="checklist">
          {data.checklist.map((item, i) => {
            const name = item.text.trim() || t('項目 {0}', i + 1)
            return (
              <li key={item.id} data-row={item.id} tabIndex={-1} aria-label={name}>
                <label className="box">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    aria-label={t('已準備：{0}', name)}
                    onChange={(e) => {
                      const checked = e.target.checked
                      update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { checked }) }))
                    }}
                  />
                </label>
                <TextField
                  label={t('項目 {0}', i + 1)}
                  value={item.text}
                  max={L.checklist}
                  onChange={(text) => update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { text }) }))}
                />
                <button
                  type="button"
                  className="remove"
                  aria-label={t('刪除{0}', name)}
                  onClick={() => {
                    focus.afterRemove(data.checklist, item.id)
                    update((d) => ({ ...d, checklist: d.checklist.filter((x) => x.id !== item.id) }))
                    announce(t('已刪除{0}', name))
                  }}
                >
                  {t('刪除')}
                </button>
              </li>
            )
          })}
        </ul>
        <AddButton
          label={t('新增項目')}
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

const STEP_VIEWS = [Basics, Contacts, Meeting, Care, Checklist]

/** 只顯示目前步驟。填寫內容都存在 App，切換步驟不會遺失。 */
export function Editor({ step, ...props }: EditorProps & { step: number }) {
  const View = STEP_VIEWS[step]
  return <View {...props} />
}
