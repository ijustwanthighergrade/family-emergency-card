import { useId } from 'react'

/** 官方名稱與地址維持中文，在其他語言的畫面上要標明 */
export const ZH = 'zh-Hant-TW'

export function SelectField(props: {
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
export const NO_TOWN = '-'
