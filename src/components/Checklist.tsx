import { useEffect, useId, useRef, useState } from 'react'
import {
  byCategory,
  CATEGORIES,
  CATEGORY_IDS,
  checklistText,
  isCategory,
  SUGGESTION_KEYS,
  suggestion,
  suggestionText,
  type Category,
  type ChecklistItem,
  type SuggestionKey,
} from '../checklist'
import { t, type Key } from '../i18n'
import { COUNT_LIMITS, newChecklistItem, newSuggestedItem, TEXT_LIMITS } from '../model'
import type { EditorProps } from './Editor'
import { Panel, replace, TextField, useListFocus } from './Fields'
import { SelectField } from './SelectField'

/** 整格都能點的勾選方塊，文字可換行 */
function Tick({ id, text, label, checked, onChange }: { id?: string; text: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <li data-row={id}>
      <label className="tick">
        <input type="checkbox" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
        <span>{text}</span>
      </label>
    </li>
  )
}

/**
 * 修改一個自訂品項。換類別要按按鈕才移動，不在選單改變時就動作：
 * 鍵盤上下鍵瀏覽選項時，部分瀏覽器會立刻觸發 change，品項會一路跳走。
 */
function CustomItem(props: {
  item: ChecklistItem
  n: number
  onText: (text: string) => void
  /** 選單選到的類別，還沒按按鈕 */
  onChoose: (to: Category) => void
  onMove: (to: Category) => void
  onRemove: (name: string) => void
}) {
  const { item, n } = props
  const [to, setTo] = useState<Category>(item.category)
  const name = item.text.trim() || t('項目 {0}', n)
  return (
    <li className="custom" data-row={item.id} tabIndex={-1} aria-label={name}>
      <TextField label={t('項目 {0}', n)} value={item.text} max={TEXT_LIMITS.checklist} onChange={props.onText} />
      <SelectField
        label={t('項目 {0} 的類別', n)}
        value={to}
        options={CATEGORY_IDS.map((value) => ({ value, label: t(CATEGORIES[value]) }))}
        onChange={(v) => {
          if (!isCategory(v)) return
          setTo(v)
          props.onChoose(v)
        }}
      />
      <div className="inline">
        {to !== item.category && checklistText(item) && (
          <button type="button" onClick={() => props.onMove(to)}>
            {t('移到這一類')}
          </button>
        )}
        <button type="button" className="remove" aria-label={t('刪除{0}', name)} onClick={() => props.onRemove(name)}>
          {t('刪除')}
        </button>
      </div>
    </li>
  )
}

type Move = [item: ChecklistItem, to: Category]

interface GroupProps extends Pick<EditorProps, 'data' | 'update' | 'announce'> {
  id: Category
  /** 有內容的品項，建議的在前、自訂的在後 */
  items: ChecklistItem[]
  open: boolean
  onOpen: (open: boolean) => void
  /** focus：移動後焦點跟著品項 */
  onMove: (moves: Move[], focus?: boolean) => void
}

/** 還能加入的建議品項分三種，各有寫明內容的按鈕，按下前就知道會出現什麼 */
type Kind = 'home' | 'family' | 'bag'
const KINDS = {
  home: { add: '加入放在家裡的物品（{0} 項）', title: '放在家裡的物品', close: '收起放在家裡的物品' },
  family: { add: '加入依家人需求準備的物品（{0} 項）', title: '依家人需求準備的物品', close: '收起依家人需求準備的物品' },
  // 使用者拿掉的，或舊版清單原本就沒有的
  bag: { add: '加入清單裡沒有的避難包物品（{0} 項）', title: '清單裡沒有的避難包物品', close: '收起清單裡沒有的避難包物品' },
} as const satisfies Record<Kind, Record<'add' | 'title' | 'close', Key>>
const kindOf = (k: SuggestionKey): Kind => (suggestion(k).home ? 'home' : suggestion(k).optional ? 'family' : 'bag')

/** 平常只有「已準備」一種勾選。編輯與加入一次只開一個，開著的期間列出的品項固定，勾選時畫面不會跳動。 */
function Group({ id, items, data, update, announce, open, onOpen, onMove }: GroupProps) {
  const hintId = useId()
  const fullId = useId()
  const titleId = useId()
  const focus = useListFocus()
  const [panel, setPanel] = useState<{ mode: 'edit' | Kind; keys: SuggestionKey[] } | null>(null)
  // 這次操作期間拿掉的品項，勾回來時恢復原本的已準備狀態。只在記憶體，收起或離開這一步就清掉
  const removed = useRef(new Map<string, ChecklistItem>())
  // 選單選了別的類別、但還沒按「移到這一類」的品項。編輯完成或離開這一步時一併套用，不默默遺失
  const pending = useRef(new Map<string, Category>())
  const takePending = (): Move[] => {
    const moves = data.checklist.flatMap((i): Move[] => {
      const to = pending.current.get(i.id)
      return to && to !== i.category && checklistText(i) ? [[i, to]] : []
    })
    pending.current.clear()
    return moves
  }
  const leave = useRef(() => {})
  useEffect(() => {
    leave.current = () => onMove(takePending())
  })
  useEffect(() => () => leave.current(), [])
  const chosen = new Set(data.checklist.map((i) => i.key))
  const suggestions = SUGGESTION_KEYS.filter((k) => suggestion(k).category === id)
  const missing = (kind: Kind) => suggestions.filter((k) => !chosen.has(k) && kindOf(k) === kind)
  const ready = items.filter((i) => i.checked).length
  const custom = data.checklist.filter((i) => !i.key && i.category === id)
  const blank = custom.filter((i) => !checklistText(i)).length
  const full = data.checklist.filter((i) => !i.key).length >= COUNT_LIMITS.checklist
  const editing = panel?.mode === 'edit'
  const adding = panel && panel.mode !== 'edit' ? panel.mode : null
  const edit = () => setPanel({ mode: 'edit', keys: suggestions.filter((k) => chosen.has(k)) })
  const add = () => {
    if (full) return
    const item = newChecklistItem(id)
    if (!editing) {
      removed.current.clear()
      edit()
    }
    focus.afterAdd(item.id)
    update((d) => ({ ...d, checklist: [...d.checklist, item] }))
  }
  const close = () => {
    removed.current.clear()
    const moves = takePending()
    // 沒填文字的不留在清單裡佔名額
    if (editing && blank) update((d) => ({ ...d, checklist: d.checklist.filter((i) => i.category !== id || checklistText(i)) }))
    // 關閉後按鈕會消失時（全部加入，或清單空了），焦點移到新增按鈕
    if (adding ? !missing(adding).length : items.length === moves.length) focus.afterRemove([], '')
    onMove(moves)
    setPanel(null)
  }
  const choose = (k: SuggestionKey, label: string) => (
    <Tick
      key={k}
      text={suggestionText(k)}
      label={label}
      checked={chosen.has(k)}
      onChange={(on) => {
        const old = data.checklist.find((i) => i.key === k)
        if (!on && old) removed.current.set(k, old)
        const item = removed.current.get(k) ?? newSuggestedItem(k)
        update((d) => {
          const rest = d.checklist.filter((i) => i.key !== k)
          return { ...d, checklist: on ? [...rest, item] : rest }
        })
      }}
    />
  )
  const shown = adding ? items.filter((i) => !i.key || !panel?.keys.includes(i.key)) : items
  const kinds = adding ? [adding] : editing ? [] : (Object.keys(KINDS) as Kind[]).filter((k) => missing(k).length)
  return (
    <details className="category" data-category={id} open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary>
        <span>{t(CATEGORIES[id])}</span>{' '}
        <span className="count">{items.length ? t('已準備 {0}／{1}', ready, items.length) : t('還沒選品項')}</span>
      </summary>
      <div role="group" aria-label={t(CATEGORIES[id])} ref={focus.ref}>
        {(editing || shown.length > 0) && (
          <>
            <p className="hint" id={hintId}>
              {editing ? t('不需要的就取消勾選，按「編輯完成」前可以再勾回來。自訂品項可以改文字、換類別或刪除。') : t('準備好了就打勾。')}
            </p>
            <ul className="ticks" aria-describedby={hintId}>
              {editing ? (
                <>
                  {panel.keys.map((k) => choose(k, t('留在清單：{0}', suggestionText(k))))}
                  {custom.map((item, i) => (
                    <CustomItem
                      key={item.id}
                      item={item}
                      n={i + 1}
                      onText={(text) => update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { text }) }))}
                      onChoose={(to) => pending.current.set(item.id, to)}
                      onMove={(to) => {
                        pending.current.delete(item.id)
                        onMove([[item, to]], true)
                      }}
                      onRemove={(name) => {
                        focus.afterRemove(custom, item.id)
                        update((d) => ({ ...d, checklist: d.checklist.filter((x) => x.id !== item.id) }))
                        announce(t('已刪除{0}', name))
                      }}
                    />
                  ))}
                </>
              ) : (
                shown.map((i) => (
                  <Tick
                    key={i.id}
                    id={i.id}
                    text={checklistText(i)}
                    label={t('已準備：{0}', checklistText(i))}
                    checked={i.checked}
                    onChange={(checked) => update((d) => ({ ...d, checklist: replace(d.checklist, i.id, { checked }) }))}
                  />
                ))
              )}
            </ul>
          </>
        )}
        {adding && (
          <div className="adding">
            <h3 id={titleId}>{t(KINDS[adding].title)}</h3>
            <p className="hint">{t('需要的就打勾。收起後會排進上面的清單。')}</p>
            <ul className="ticks" aria-labelledby={titleId}>
              {panel?.keys.map((k) => choose(k, t('加入清單：{0}', suggestionText(k))))}
            </ul>
          </div>
        )}
        <div className="inline">
          {(editing || (!adding && (items.length > 0 || custom.length > 0))) && (
            <button key="edit" type="button" aria-expanded={editing} onClick={editing ? close : edit}>
              {editing ? t('編輯完成') : t('編輯清單')}
            </button>
          )}
          {kinds.map((k) => (
            <button key={k} type="button" aria-expanded={adding === k} onClick={adding ? close : () => setPanel({ mode: k, keys: missing(k) })}>
              {adding ? t(KINDS[k].close) : t(KINDS[k].add, missing(k).length)}
            </button>
          ))}
          <button key="add" type="button" data-add className="add" aria-disabled={full} aria-describedby={full ? fullId : undefined} onClick={add}>
            ＋ {t('新增自訂品項')}
          </button>
        </div>
        {full && (
          <p className="hint" id={fullId}>
            {t('自訂品項所有類別合計最多 {0} 項，已經到上限。', COUNT_LIMITS.checklist)}
          </p>
        )}
        {!editing && blank > 0 && <p className="hint">{t('有 {0} 項自訂品項還沒填文字，不會印出來。', blank)}</p>}
      </div>
    </details>
  )
}

export function Checklist({ data, update, announce }: EditorProps) {
  const root = useRef<HTMLDivElement>(null)
  const moved = useRef<string | null>(null)
  // 展開狀態只是畫面狀態，不存進草稿與備份。「其他」裡有東西時一併展開，舊資料歸在那裡才看得到
  const [open, setOpen] = useState<ReadonlySet<Category>>(
    () => new Set([CATEGORY_IDS[0], ...(data.checklist.some((i) => i.category === 'other') ? (['other'] as const) : [])]),
  )
  // 換類別後焦點跟著品項：新類別平常是勾選方塊，正在修改時是那一列
  useEffect(() => {
    if (!moved.current) return
    const row = root.current?.querySelector<HTMLElement>(`[data-row="${moved.current}"]`)
    moved.current = null
    ;(row?.querySelector<HTMLElement>('input[type=checkbox]') ?? row)?.focus()
  })
  const groups = new Map(byCategory(data.checklist).map((g) => [g.id, g.items]))
  const setOne = (id: Category, on: boolean) =>
    setOpen((old) => {
      if (old.has(id) === on) return old
      const next = new Set(old)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  return (
    <Panel step={4} intro={t('用來提醒準備進度，不代表勾滿就能確保安全。需要的數量請依家庭狀況與官方指引決定。')}>
      <p className="hint">{t('分類是我們為了好找而整理的，不是官方分類。')}</p>
      <div className="inline">
        <button type="button" onClick={() => setOpen(new Set(CATEGORY_IDS))}>
          {t('全部展開')}
        </button>
        <button type="button" onClick={() => setOpen(new Set())}>
          {t('全部收合')}
        </button>
      </div>
      <div ref={root}>
        {CATEGORY_IDS.map((id) => (
          <Group
            key={id}
            id={id}
            items={groups.get(id) ?? []}
            data={data}
            update={update}
            announce={announce}
            open={open.has(id)}
            onOpen={(on) => setOne(id, on)}
            onMove={(moves, focus) => {
              if (!moves.length) return
              if (focus) moved.current = moves[0][0].id
              for (const [, to] of moves) setOne(to, true)
              update((d) => ({ ...d, checklist: moves.reduce((all, [item, to]) => replace(all, item.id, { category: to }), d.checklist) }))
              announce(moves.map(([item, to]) => t('已把{0}移到「{1}」', checklistText(item), t(CATEGORIES[to]))).join(t('、')))
            }}
          />
        ))}
      </div>
    </Panel>
  )
}
