import type { ReactNode } from 'react'
import { CHECKED_ON, GUIDANCE, handbookUrl, MND_POLICY, type Source } from '../guidance'
import { getLang, t } from '../i18n'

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
  const fromMnd = g.sources.filter((s) => new URL(s.url).host === new URL(MND_POLICY.url).host).length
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
        <summary>{t('看詳細建議與出處')}</summary>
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
        <h4>{t('資料來源（{0} 查核）', CHECKED_ON)}</h4>
        <ul>
          {g.sources.map((s) => (
            <li key={s.url}>
              <ExternalLink s={s} />
            </li>
          ))}
        </ul>
        {fromMnd > 0 && (
          <p className="hint">
            {t('{0}：', t('國防部網站文字的授權'))}
            <ExternalLink s={MND_POLICY} />
          </p>
        )}
        {fromMnd < g.sources.length && <p className="hint">{t(fromMnd ? '其他來源的授權，請見各官方網站。' : '授權請見各官方網站。')}</p>}
        <p className="hint">
          {t('以上為摘錄，內容可能更新，請以官方最新公告為準。本工具不是官方製作，也未經官方認可。')}
        </p>
      </details>
    </aside>
  )
}
