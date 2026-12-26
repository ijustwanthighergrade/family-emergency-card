import { renderToStaticMarkup } from 'react-dom/server'
import cardCss from './card.css?inline'
import type { Variant } from './cardView'
import { CardDocument } from './components/CardDocument'
import { langTag, t } from './i18n'
import type { CardData } from './model'

const PAGE_CSS = `
html{font-size:112.5%;-webkit-text-size-adjust:100%;color-scheme:light}
body{margin:0;padding:16px;background:#fff}
.page{max-width:48em;margin:0 auto}
.keep{font:1rem/1.6 system-ui,sans-serif;margin:0 0 16px;padding:12px;border:1px solid #111}
@media print{body{padding:0}.page{max-width:none}.keep{display:none}}
`

/**
 * 產生獨立的離線 HTML。所有使用者輸入都經由 React 輸出並跳脫；
 * 檔案內另有 CSP 禁止任何 script 與外部資源，作為第二層防護。
 */
export function buildOfflineHtml(data: CardData, variant: Variant): string {
  const markup = renderToStaticMarkup(
    <html lang={langTag()}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{t('家庭應變卡')}</title>
        <style dangerouslySetInnerHTML={{ __html: cardCss + PAGE_CSS }} />
      </head>
      <body>
        <div className="page">
          <p className="keep">{t('這個檔案可離線閱讀，沒有加密，可能含個人資料，請自行妥善保管。')}</p>
          <CardDocument data={data} variant={variant} level={1} />
        </div>
      </body>
    </html>,
  )
  return `<!doctype html>\n${markup}`
}

export function downloadText(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  // 部分手機瀏覽器會延後讀取 blob，太早釋放會讓下載失敗
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
