import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { t, type Key } from '../i18n'
import { byDistance, locate, POOR_ACCURACY, roughly, type LocateError, type Located, type Position, type Issue } from '../nearby'

const PAGE = 20
const ERRORS: Record<LocateError, Key> = {
  unsupported: '這個瀏覽器或裝置不支援定位。請改用縣市選單。',
  denied: '沒有取得定位權限。想使用的話，請到瀏覽器設定允許這個網站使用位置，或改用縣市選單。',
  timeout: '等太久還沒取得位置。請再試一次，或改用縣市選單。',
  unavailable: '裝置目前無法取得位置。請確認定位功能已開啟，或改用縣市選單。',
  outside: '取得的位置不在台灣範圍內，無法排序。請改用縣市選單。',
}

type State = { kind: 'idle' } | { kind: 'asking' } | { kind: 'failed'; error: LocateError } | { kind: 'ready'; at: Position }
export interface LocationControl {
  state: State
  ask: () => void
  clear: () => void
}

/** 位置只放在這個 state：離開這一步、重新整理或按清除就消失，不進卡片資料。 */
export function useLocation(): LocationControl {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const turn = useRef(0)
  useEffect(() => () => void turn.current++, [])
  return {
    state,
    ask: () => {
      const mine = ++turn.current
      setState({ kind: 'asking' })
      void locate().then((r) => {
        // 等待期間已清除或離開，就丟掉結果
        if (mine === turn.current) setState(typeof r === 'string' ? { kind: 'failed', error: r } : { kind: 'ready', at: r })
      })
    },
    clear: () => {
      turn.current++
      setState({ kind: 'idle' })
    },
  }
}

const distanceText = (m: number) => {
  const { value, unit } = roughly(m)
  return unit === 'm' ? t('直線約 {0} 公尺', value) : t('直線約 {0} 公里', value)
}

/** 定位說明、按鈕與結果狀態。說明一定在按鈕前面，按之前就看得到。 */
export function LocationPanel({ location }: { location: LocationControl }) {
  const { state, ask, clear } = location
  const ready = state.kind === 'ready'
  return (
    <div className="notice">
      <p>
        {t('也可以依直線距離排序。定位的是你現在的位置，不一定是家裡；要找家附近的，請在家裡按。位置只在這台裝置上計算，不上傳、不保存。')}
      </p>
      <button
        type="button"
        data-testid="locate"
        aria-disabled={state.kind === 'asking'}
        onClick={() => {
          if (ready) clear()
          else if (state.kind !== 'asking') ask()
        }}
      >
        {ready ? t('清除位置，回到縣市選單') : t('用我現在的位置排序')}
      </button>
      <div role="status">
        {state.kind === 'asking' && <p>{t('正在取得位置…瀏覽器可能會詢問你是否允許。')}</p>}
        {state.kind === 'failed' && <p className="field-warning" data-testid="locate-error">{t('注意：{0}', t(ERRORS[state.error]))}</p>}
        {ready && (
          <>
            <p>{t('已依目前位置排序，定位誤差約 {0}。', accuracyText(state.at.accuracy))}</p>
            {state.at.accuracy > POOR_ACCURACY && (
              <p className="field-warning">{t('注意：定位誤差很大，下面的順序可能不準。電腦常有這種情形，可以改用手機，或用縣市選單。')}</p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
const accuracyText = (m: number) => {
  const { value, unit } = roughly(m)
  return unit === 'm' ? t('{0} 公尺', value) : t('{0} 公里', value)
}

/** 移到清單的第 n 筆。選滿後核取方塊不能操作，改把焦點放在那一筆本身，不讓焦點掉回頁首。 */
export function focusItem(list: HTMLUListElement | null, n: number) {
  const li = list?.children[n] as HTMLElement | undefined
  const input = li?.querySelector('input')
  if (input && !input.disabled) return input.focus()
  if (li) li.tabIndex = -1
  li?.focus()
}

/** 跨縣市的距離排序清單。每次只畫一部分，清單有數萬筆也不會卡住。 */
export function NearbyList<T>(props: {
  at: Position
  items: readonly Located<T>[]
  /** 沒有可用座標、所以排不進來的筆數 */
  issues: Record<Issue, number>
  /** 哪些縣市不會出現 */
  absent?: ReactNode
  testId: string
  itemKey: (item: T) => string
  picked: ReadonlySet<string>
  full: boolean
  onToggle: (item: T, on: boolean) => void
  children: (item: T) => ReactNode
}) {
  const { at, items, itemKey, picked, full, issues: n } = props
  const doubtful = n.malformed + n.town + n.village
  const [limit, setLimit] = useState(PAGE)
  const list = useRef<HTMLUListElement>(null)
  const focusRow = useRef<number | null>(null)
  useEffect(() => {
    if (focusRow.current === null) return
    focusItem(list.current, focusRow.current)
    focusRow.current = null
  }, [limit])
  const sorted = useMemo(() => byDistance(at, items), [at, items])
  const shown = sorted.slice(0, limit)
  return (
    <>
      <p>{t('距離是直線距離，不是步行距離，也不代表能走到、安全或有開放。')} {t('官方座標可能有誤，請核對地址。')}</p>
      {props.absent && <p className="field-warning">{props.absent}</p>}
      {n.missing > 0 && <p className="hint">{t('官方沒有提供座標的有 {0} 筆，沒有列入排序，請用縣市查找。', n.missing)}</p>}
      {doubtful > 0 && <p className="hint">{t('官方座標可能有誤的有 {0} 筆，沒有列入排序，請用縣市查找。', doubtful)}</p>}
      {n.withheld > 0 && <p className="hint">{t('官方不公開位置的有 {0} 筆，沒有列入排序。', n.withheld)}</p>}
      <p role="status">{t('共 {0} 處，目前列出 {1} 處。', sorted.length, shown.length)}</p>
      <ul className="shelter-list" data-testid={props.testId} ref={list}>
        {shown.map(({ item, meters }) => {
          const key = itemKey(item)
          const on = picked.has(key)
          return (
            <li key={key}>
              <label className="check">
                <input type="checkbox" checked={on} disabled={full && !on} onChange={(e) => props.onToggle(item, e.target.checked)} />
                <span className="shelter-text">
                  {props.children(item)}
                  <span className="small">{distanceText(meters)}</span>
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {sorted.length > shown.length && (
        <button
          type="button"
          onClick={() => {
            focusRow.current = shown.length
            setLimit(limit + PAGE)
          }}
        >
          {t('再顯示 {0} 處', Math.min(PAGE, sorted.length - shown.length))}
        </button>
      )}
    </>
  )
}
