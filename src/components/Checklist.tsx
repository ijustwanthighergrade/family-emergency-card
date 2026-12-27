import { useId, useRef, useState } from 'react'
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
import { AddButton, Panel, replace, TextField, useListFocus } from './Fields'
import { ChecklistOpenData } from './OpenData'
import { SelectField } from './SelectField'

/** 整格都能點的勾選方塊，文字可換行 */
function Tick({ text, label, checked, onChange }: { text: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <li>
      <label className="tick">
        <input type="checkbox" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
        <span>{text}</span>
      </label>
    </li>
  )
}

interface GroupProps extends Pick<EditorProps, 'data' | 'update'> {
  id: Category
  items: ChecklistItem[]
  open: boolean
  onOpen: (open: boolean) => void
}

/** 平常只有「已準備」一種勾選；要增減品項時才換成「放進清單」，兩種勾選不同時出現。 */
function Group({ id, items, data, update, open, onOpen }: GroupProps) {
  const hintId = useId()
  const [choosing, setChoosing] = useState(false)
  // 這次選擇期間拿掉的品項，勾回來時恢復原本的已準備狀態。只在記憶體，選好了或離開這一步就清掉
  const removed = useRef(new Map<string, ChecklistItem>())
  const suggestions = SUGGESTION_KEYS.filter((k) => suggestion(k).category === id)
  const chosen = new Set(data.checklist.map((i) => i.key))
  const more = suggestions.filter((k) => !chosen.has(k)).length
  const ready = items.filter((i) => i.checked).length
  return (
    <details className="category" data-category={id} open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary>
        <span>{t(CATEGORIES[id])}</span>{' '}
        <span className="count">{items.length ? t('已準備 {0}／{1}', ready, items.length) : t('還沒選品項')}</span>
      </summary>
      <p className="hint" id={hintId}>
        {choosing
          ? t('勾選要放進清單的品項，不需要的就取消勾選。')
          : items.length
            ? t('準備好了就打勾。')
            : t('需要的話，按下面的按鈕選品項。')}
      </p>
      {(choosing || items.length > 0) && (
        <ul className="ticks" aria-describedby={hintId}>
          {choosing
            ? suggestions.map((k) => (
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
              ))
            : items.map((i) => (
                <Tick
                  key={i.id}
                  text={checklistText(i)}
                  label={t('已準備：{0}', checklistText(i))}
                  checked={i.checked}
                  onChange={(checked) => update((d) => ({ ...d, checklist: replace(d.checklist, i.id, { checked }) }))}
                />
              ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={choosing}
            onClick={() => {
              removed.current.clear()
              setChoosing(!choosing)
            }}
          >
            {choosing ? t('選好了') : t('選擇需要的品項')}
          </button>
          {!choosing && more > 0 && <p className="hint">{t('還有 {0} 項建議品項沒放進清單。', more)}</p>}
        </>
      )}
    </details>
  )
}

export function Checklist({ data, update, announce }: EditorProps) {
  const focus = useListFocus()
  // 展開狀態只是畫面狀態，不存進草稿與備份
  const [open, setOpen] = useState<ReadonlySet<Category>>(new Set([CATEGORY_IDS[0]]))
  const groups = new Map(byCategory(data.checklist).map((g) => [g.id, g.items]))
  const custom = data.checklist.filter((i) => !i.key)
  // 沒有建議品項的類別（其他），有自訂品項才出現
  const shown = CATEGORY_IDS.filter((id) => groups.has(id) || SUGGESTION_KEYS.some((k) => suggestion(k).category === id))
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
      {shown.map((id) => (
        <Group
          key={id}
          id={id}
          items={groups.get(id) ?? []}
          data={data}
          update={update}
          open={open.has(id)}
          onOpen={(on) =>
            setOpen((old) => {
              if (old.has(id) === on) return old
              const next = new Set(old)
              if (on) next.add(id)
              else next.delete(id)
              return next
            })
          }
        />
      ))}
      <h3>{t('自訂品項')}</h3>
      <p className="hint">{t('自己加的品項在這裡修改文字、換類別或刪除，會出現在上面所選的類別裡。')}</p>
      <div ref={focus.ref}>
        <ul className="custom-items">
          {custom.map((item, i) => {
            const name = item.text.trim() || t('項目 {0}', i + 1)
            return (
              <li key={item.id} data-row={item.id} tabIndex={-1} aria-label={name}>
                <TextField
                  label={t('項目 {0}', i + 1)}
                  value={item.text}
                  max={TEXT_LIMITS.checklist}
                  onChange={(text) => update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { text }) }))}
                />
                <SelectField
                  label={t('項目 {0} 的類別', i + 1)}
                  value={item.category}
                  options={CATEGORY_IDS.map((value) => ({ value, label: t(CATEGORIES[value]) }))}
                  onChange={(category) =>
                    isCategory(category) && update((d) => ({ ...d, checklist: replace(d.checklist, item.id, { category }) }))
                  }
                />
                <button
                  type="button"
                  className="remove"
                  aria-label={t('刪除{0}', name)}
                  onClick={() => {
                    focus.afterRemove(custom, item.id)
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
          count={custom.length}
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
