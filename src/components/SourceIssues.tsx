import { Fragment, type ReactNode } from 'react'
import { t, type Key } from '../i18n'
import type { Issue, IssueCounts } from '../nearby'
import { otherArea, type OfficialShelter } from '../shelters'
import { ZH } from './SelectField'

type Place = Pick<OfficialShelter, 'county' | 'town' | 'village' | 'address'>

/** 句子裡的官方地名維持中文並標明語言 */
function withNames(key: Key, ...names: string[]): ReactNode {
  const marks = names.map((_, i) => String.fromCharCode(0xe000 + i))
  return t(key, ...marks)
    .split(/([\ue000-\ue00f])/)
    .map((x, i) => {
      const n = marks.indexOf(x)
      return n < 0 ? <Fragment key={i}>{x}</Fragment> : <span key={i} lang={ZH}>{names[n]}</span>
    })
}

/** 官方座標的問題。沒有座標與不公開位置不是錯誤，不標示。 */
export function PointIssue({ issue, s }: { issue: Issue | null | undefined; s: Place }) {
  if (!issue || issue === 'missing' || issue === 'withheld') return null
  const area = otherArea(s) ?? s
  return (
    <span className="small field-warning">
      {issue === 'malformed' && t('官方座標可能有誤：座標不完整或超出台灣，所以沒有列入距離排序。前往前請核對地址。')}
      {issue === 'town' && withNames('官方座標可能有誤：座標位置不在{0}內，所以沒有列入距離排序。前往前請核對地址。', area.county + area.town)}
      {issue === 'village' && withNames('官方座標離{0}超過 3 公里，所以沒有列入距離排序。可能是座標有誤，也可能是村里登記或界線不同。前往前請核對地址。', s.village)}
    </span>
  )
}

/** 清單所列地區和地址不同。由資料直接看得出來，所以勾選清單、已選清單與距離清單都顯示。 */
export function AreaIssue({ s }: { s: Place }) {
  const other = otherArea(s)
  if (!other) return null
  const [listed, stated] = other.county === s.county ? [s.county + s.town, other.county + other.town] : [s.county, other.county]
  return <span className="small field-warning">{withNames('官方清單列在{0}，但地址寫的是{1}，請向公所確認。', listed, stated)}</span>
}

export function KnownIssues(props: { total: number; counts: IssueCounts; checkedOn: string; children?: ReactNode }) {
  const { counts: n } = props
  return (
    <details className="known-issues" data-testid="known-issues">
      <summary>{t('這份官方資料可能有哪些問題')}</summary>
      <p>{t('檢查方法：用內政部國土測繪中心的村里界線（資料集編號 7438）比對官方座標。超出所屬鄉鎮市區 1 公里以上，或離所屬村里 3 公里以上，就標示出來。')}</p>
      <p>{t('檢查日期：{0}。這份清單共 {1} 筆，其中：', props.checkedOn, props.total)}</p>
      <ul>
        <li>{t('官方沒有提供座標：{0} 筆', n.missing)}</li>
        <li>{t('官方座標不完整或超出台灣：{0} 筆', n.malformed)}</li>
        <li>{t('官方座標不在所屬鄉鎮市區內：{0} 筆', n.town)}</li>
        <li>{t('官方座標離所屬村里較遠（也可能是村里登記或界線不同）：{0} 筆', n.village)}</li>
        <li>{t('官方清單所列地區和地址不同：{0} 筆', n.area)}</li>
        {n.withheld > 0 && <li>{t('官方不公開位置：{0} 筆', n.withheld)}</li>}
      </ul>
      {props.children}
      <p>{t('我們沒有逐筆到現場查證。沒有被標示的，也不代表資料正確。')}</p>
    </details>
  )
}
