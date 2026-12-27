import type { ReactNode } from 'react'
import { GUIDANCE, handbookUrl, type Source } from '../guidance'
import { getLang, t } from '../i18n'
import { openSources } from './Sources'

/** 連到官方網站。不帶任何填寫內容，也不送出來源網址。 */
export function ExternalLink({ s, className, children }: { s: Source; className?: string; children?: ReactNode }) {
  return (
    <a className={className} href={s.url} target="_blank" rel="noopener noreferrer">
      {children ?? t(s.name)}
      <span className="sr-only">{t('（另開新分頁）')}</span>
    </a>
  )
}

export function OfficialGuidance({ step }: { step: number }) {
  const g = GUIDANCE[step]
  const agencies = [...new Set(g.sources.map((s) => t(s.agency)))].join(t('、'))
  return (
    <aside className="guidance" aria-labelledby="guidance-title">
      <h3 id="guidance-title">{t('官方怎麼建議')}</h3>
      <p>{t(g.key)}</p>
      {g.tools && (
        <div className="guidance-tools">
          {g.tools.map((tool) => (
            <ExternalLink key={tool.url} s={tool} className="link-button" />
          ))}
        </div>
      )}
      {getLang() !== 'zh' && (
        <p className="hint">
          {t('翻譯尚未經母語人士校對，不是官方譯文。看不懂或不確定時，請看官方手冊。')}{' '}
          <ExternalLink s={{ name: '官方手冊（PDF）', url: handbookUrl(getLang()) }} />
        </p>
      )}
      <details>
        <summary>{t('看詳細建議')}</summary>
        {g.groups.map((group) => (
          <div key={group.heading}>
            <h4>{t(group.heading)}</h4>
            <ul>
              {group.lines.map((l) => (
                <li key={l}>{t(l)}</li>
              ))}
            </ul>
          </div>
        ))}
      </details>
      <p className="origin">
        {t('{0}：', t('出處'))}
        {agencies}{' '}
        <button type="button" onClick={openSources}>
          {t('看資料來源與授權')}
        </button>
      </p>
    </aside>
  )
}
