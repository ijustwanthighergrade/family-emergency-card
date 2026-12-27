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
} from '../checklist'
import { t } from '../i18n'
import { COUNT_LIMITS, newChecklistItem, newSuggestedItem, TEXT_LIMITS } from '../model'
import type { EditorProps } from './Editor'
import { Panel, replace, TextField, useListFocus } from './Fields'
import { ChecklistOpenData } from './OpenData'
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
        onChange={(v) => isCategory(v) && setTo(v)}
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

interface GroupProps extends Pick<EditorProps, 'data' | 'update' | 'announce'> {
  id: Category
  /** 有內容的品項，建議的在前、自訂的在後 */
  items: ChecklistItem[]
  open: boolean
  onOpen: (open: boolean) => void
  onMove: (item: ChecklistItem, to: Category) => void
}

/** 平常只有「已準備」一種勾選；要增減或修改品項時才換成「放進清單」，兩種勾選不同時出現。 */
function Group({ id, items, data, update, announce, open, onOpen, onMove }: GroupProps) {
  const hintId = useId()
  const fullId = useId()
  const focus = useListFocus()
  const [choosing, setChoosing] = useState(false)
  // 這次選擇期間拿掉的品項，勾回來時恢復原本的已準備狀態。只在記憶體，選好了或離開這一步就清掉
  const removed = useRef(new Map<string, ChecklistItem>())
  const suggestions = SUGGESTION_KEYS.filter((k) => suggestion(k).category === id)
  const chosen = new Set(data.checklist.map((i) => i.key))
  const more = suggestions.filter((k) => !chosen.has(k)).length
  const ready = items.filter((i) => i.checked).length
  const custom = data.checklist.filter((i) => !i.key && i.category === id)
  const blank = custom.filter((i) => !checklistText(i)).length
  const full = data.checklist.filter((i) => !i.key).length >= COUNT_LIMITS.checklist
  const add = () => {
    if (full) return
    const item = newChecklistItem(id)
    setChoosing(true)
    focus.afterAdd(item.id)
    update((d) => ({ ...d, checklist: [...d.checklist, item] }))
  }
  const toggle = () => {
    removed.current.clear()
    // 沒填文字的不留在清單裡佔名額
    if (choosing && blank) update((d) => ({ ...d, checklist: d.checklist.filter((i) => i.category !== id || checklistText(i)) }))
    setChoosing(!choosing)
  }
  return (
    <details className="category" data-category={id} open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary>
        <span>{t(CATEGORIES[id])}</span>{' '}
        <span className="count">{items.length ? t('已準備 {0}／{1}', ready, items.length) : t('還沒選品項')}</span>
      </summary>
      <div role="group" aria-label={t(CATEGORIES[id])} ref={focus.ref}>
        <p className="hint" id={hintId}>
          {choosing
            ? suggestions.length
              ? t('勾選要放進清單的品項，不需要的就取消勾選。')
              : t('在這裡修改文字、換類別或刪除。')
            : items.length
              ? t('準備好了就打勾。')
              : t('需要的話，按下面的按鈕加入品項。')}
        </p>
        {(choosing || items.length > 0) && (
          <ul className="ticks" aria-describedby={hintId}>
            {choosing ? (
              <>
                {suggestions.map((k) => (
                  <Tick
                    key={k}
                    text={suggestionText(k)}
                    label={t('放進清單：{0}', suggestionText(k))}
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
                ))}
                {custom.map((item, i) => (
                  <CustomItem
                    key={item.id}
                    item={item}
                    n={i + 1}
                    onText={(text) => update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { text }) }))}
                    onMove={(to) => onMove(item, to)}
                    onRemove={(name) => {
                      focus.afterRemove(custom, item.id)
                      update((d) => ({ ...d, checklist: d.checklist.filter((x) => x.id !== item.id) }))
                      announce(t('已刪除{0}', name))
                    }}
                  />
                ))}
              </>
            ) : (
              items.map((i) => (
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
        )}
        <div className="inline">
          {(suggestions.length > 0 || custom.length > 0 || choosing) && (
            <button type="button" aria-expanded={choosing} onClick={toggle}>
              {choosing
                ? t('選好了')
                : !custom.length
                  ? t('選擇需要的品項')
                  : suggestions.length
                    ? t('選擇或修改品項')
                    : t('修改自訂品項')}
            </button>
          )}
          <button type="button" data-add className="add" aria-disabled={full} aria-describedby={full ? fullId : undefined} onClick={add}>
            ＋ {t('新增自訂品項')}
          </button>
        </div>
        {full && (
          <p className="hint" id={fullId}>
            {t('自訂品項所有類別合計最多 {0} 項，已經到上限。', COUNT_LIMITS.checklist)}
          </p>
        )}
        {!choosing && blank > 0 && <p className="hint">{t('有 {0} 項自訂品項還沒填文字，不會印出來。', blank)}</p>}
        {!choosing && more > 0 && <p className="hint">{t('還有 {0} 項建議品項沒放進清單。', more)}</p>}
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
      <p className="hint">{t('建議品項與數量取自國防部。分類是我們為了好找而整理的，不是官方分類。')}</p>
      <ChecklistOpenData />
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
            onMove={(item, to) => {
              moved.current = item.id
              setOne(to, true)
              update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { category: to }) }))
              announce(t('已把{0}移到「{1}」', checklistText(item), t(CATEGORIES[to])))
            }}
          />
        ))}
      </div>
    </Panel>
  )
}
