import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/**
 * 可收合的段落。標題列直接顯示填寫狀態，收起來也知道裡面有什麼。
 * reveal 變成 true 時會自動展開，避免錯誤訊息藏在收合的段落裡。
 */
export function Panel(props: {
  title: string
  status: string
  startOpen?: boolean
  reveal?: boolean
  intro?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(props.startOpen || props.reveal || false)
  useEffect(() => {
    if (props.reveal) setOpen(true)
  }, [props.reveal])
  return (
    <details className="panel" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h2>{props.title}</h2>
        <span className="panel-status">{props.status}</span>
      </summary>
      {props.intro && <p className="intro">{props.intro}</p>}
      {props.children}
    </details>
  )
}

interface TextProps {
  label: string
  value: string
  max: number
  onChange: (v: string) => void
  hint?: string
  multiline?: boolean
  type?: 'text' | 'tel'
}

export function TextField({ label, value, max, onChange, hint, multiline, type = 'text' }: TextProps) {
  const id = useId()
  const full = value.length >= max
  const describedBy = [hint && `${id}-hint`, full && `${id}-max`].filter(Boolean).join(' ') || undefined
  const common = {
    id,
    value,
    maxLength: max,
    'aria-describedby': describedBy,
    autoComplete: 'off',
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  }
  return (
    <div className="field-block">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {multiline ? (
        // 外框用同樣的文字撐高，欄位隨內容長高，不必在小框裡捲動
        <div className="grow" data-value={value}>
          <textarea rows={1} {...common} />
        </div>
      ) : (
        <input type={type} {...common} />
      )}
      {full && (
        <p className="field-warning" id={`${id}-max`} role="status">
          注意：已達 {max} 字上限，超出的文字不會被存入。
        </p>
      )}
    </div>
  )
}

export function CheckField(props: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div className="check-block">
      <label className="check" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={props.checked}
          aria-describedby={props.hint ? `${id}-hint` : undefined}
          onChange={(e) => props.onChange(e.target.checked)}
        />
        <span>{props.label}</span>
      </label>
      {props.hint && (
        <p className="hint" id={`${id}-hint`}>
          {props.hint}
        </p>
      )}
    </div>
  )
}

/**
 * 清單的焦點管理。新增後移到新項目的第一個欄位；
 * 刪除後移到相鄰項目的外框（不叫出手機鍵盤），清單空了就移到新增按鈕。
 */
export function useListFocus() {
  const ref = useRef<HTMLDivElement>(null)
  const pending = useRef<{ row: string | null; input: boolean } | null>(null)
  useEffect(() => {
    const p = pending.current
    const root = ref.current
    if (!p || !root) return
    pending.current = null
    const row = p.row && root.querySelector<HTMLElement>(`[data-row="${p.row}"]`)
    const target = row
      ? p.input
        ? row.querySelector<HTMLElement>('input:not([type=checkbox]), select, textarea')
        : row
      : root.querySelector<HTMLElement>('[data-add]')
    target?.focus()
  })
  return {
    ref,
    afterAdd: (id: string) => {
      pending.current = { row: id, input: true }
    },
    afterRemove: (items: { id: string }[], id: string) => {
      const i = items.findIndex((x) => x.id === id)
      pending.current = { row: (items[i + 1] ?? items[i - 1])?.id ?? null, input: false }
    },
  }
}
