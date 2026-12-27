import { useEffect, useId, useRef, type ReactNode } from 'react'
import { t } from '../i18n'
import { STEP_TITLES } from '../steps'
import { OfficialGuidance } from './OfficialGuidance'
import { SourceBox } from './Sources'

/** 一個步驟的內容。標題可接收焦點，切換步驟後由 App 把焦點移過來。 */
export function Panel(props: { step: number; intro?: string; children: ReactNode; /** 官方建議以外的來源 */ sources?: ReactNode }) {
  return (
    <section className="panel" aria-labelledby="step-title">
      <h2 id="step-title" tabIndex={-1}>
        {t(STEP_TITLES[props.step])}
      </h2>
      {props.intro && <p className="intro">{props.intro}</p>}
      <OfficialGuidance step={props.step} />
      {props.children}
      <SourceBox step={props.step} openData={!!props.sources}>
        {props.sources}
      </SourceBox>
    </section>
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
          {t('注意：已達 {0} 字上限，超出的文字不會被存入。', max)}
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

export function Row(props: { id: string; legend: string; inline?: boolean; onRemove: () => void; children: ReactNode }) {
  return (
    <fieldset className={props.inline ? 'row row-inline' : 'row'} data-row={props.id} tabIndex={-1}>
      <legend>{props.legend}</legend>
      <div className="row-body">
        {props.children}
        <button type="button" className="remove" aria-label={t('刪除{0}', props.legend)} onClick={props.onRemove}>
          {props.inline ? t('刪除') : t('刪除{0}', props.legend)}
        </button>
      </div>
    </fieldset>
  )
}

export function AddButton(props: { label: string; count: number; max: number; onAdd: () => void }) {
  const full = props.count >= props.max
  return (
    <>
      <button type="button" data-add className="add" aria-disabled={full} onClick={() => !full && props.onAdd()}>
        ＋ {props.label}
      </button>
      {full && <p className="hint">{t('已達 {0} 筆上限。', props.max)}</p>}
    </>
  )
}

export const replace = <T extends { id: string }>(items: T[], id: string, patch: Partial<T>): T[] =>
  items.map((x) => (x.id === id ? { ...x, ...patch } : x))

/**
 * 清單的焦點管理。新增後移到新項目的第一個欄位（跳過標了 data-skip-focus 的選填捷徑）；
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
        ? row.querySelector<HTMLElement>('input:not([type=checkbox]), select:not([data-skip-focus]), textarea')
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
