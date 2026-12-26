import { CHECKED_ON, GUIDANCE, type Source } from '../guidance'

/** 連到官方網站。不帶任何填寫內容，也不送出來源網址。 */
function ExternalLink({ s, className }: { s: Source; className?: string }) {
  return (
    <a className={className} href={s.url} target="_blank" rel="noopener noreferrer">
      {s.name}
      <span className="sr-only">（另開新分頁）</span>
    </a>
  )
}

export function OfficialGuidance({ step }: { step: number }) {
  const g = GUIDANCE[step]
  return (
    <aside className="guidance" aria-labelledby="guidance-title">
      <h3 id="guidance-title">官方怎麼建議</h3>
      <p>{g.key}</p>
      {g.tools && (
        <div className="guidance-tools">
          {g.tools.map((t) => (
            <ExternalLink key={t.url} s={t} className="link-button" />
          ))}
        </div>
      )}
      <details>
        <summary>看詳細建議與出處</summary>
        {g.groups.map((group) => (
          <div key={group.heading}>
            <h4>{group.heading}</h4>
            <ul>
              {group.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        ))}
        <h4>資料來源（{CHECKED_ON} 查核）</h4>
        <ul>
          {g.sources.map((s) => (
            <li key={s.url}>
              <ExternalLink s={s} />
            </li>
          ))}
        </ul>
        <p className="hint">
          以上為摘錄，內容可能更新，請以官方最新公告為準。本工具不是官方製作，也未經官方認可。
        </p>
      </details>
    </aside>
  )
}
