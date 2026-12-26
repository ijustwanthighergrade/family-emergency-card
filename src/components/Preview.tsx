import { useMemo } from 'react'
import { buildSections, type Variant } from '../cardView'
import { buildOfflineHtml, downloadText } from '../exportHtml'
import { careHasContent, localDate, type CardData } from '../model'
import { paginate } from '../paginate'
import { CardDocument } from './CardDocument'
import { CheckField } from './Fields'

interface OutputProps {
  data: CardData
  variant: Variant
  setVariant: (v: Variant) => void
  announce: (msg: string) => void
}

/** 版本、列印與下載。寬螢幕固定在頁面頂端，窄螢幕固定在預覽面板頂端。 */
export function OutputControls({ data, variant, setVariant, announce }: OutputProps) {
  const compact = variant === 'compact'
  return (
    <div className="output">
      <fieldset className="choices">
        <legend className="sr-only">選擇版本</legend>
        <label className="check">
          <input type="radio" name="variant" checked={!compact} onChange={() => setVariant('full')} />
          <span>家庭完整版</span>
        </label>
        <label className="check">
          <input type="radio" name="variant" checked={compact} onChange={() => setVariant('compact')} />
          <span>隨身精簡版</span>
        </label>
      </fieldset>
      <div className="output-actions">
        <button type="button" className="primary" onClick={() => window.print()}>
          列印／另存 PDF
        </button>
        <button
          type="button"
          onClick={() => {
            downloadText(
              `家庭應變卡-${compact ? '精簡版' : '完整版'}-${localDate()}.html`,
              buildOfflineHtml(data, variant),
              'text/html',
            )
            announce('已交給瀏覽器下載離線卡片')
          }}
        >
          下載離線 HTML
        </button>
      </div>
    </div>
  )
}

interface Props {
  data: CardData
  variant: Variant
  update: (fn: (d: CardData) => CardData) => void
}

export function Preview({ data, variant, update }: Props) {
  const compact = variant === 'compact'
  const careKey = compact ? 'careInCompact' : 'careInFull'
  const hasCare = data.care.some(careHasContent)
  const pocketCount = useMemo(
    () => (compact ? paginate(buildSections(data, 'compact'), data.title.trim() || '家庭應變卡').length : 0),
    [data, compact],
  )
  return (
    <>
      <div className="no-print">
        <CheckField
          label={compact ? '在精簡版放入照護需求' : '在完整版放入照護需求'}
          checked={data[careKey]}
          hint={hasCare && !data[careKey] ? '你填寫的照護需求目前不會出現在這個版本。' : undefined}
          onChange={(v) => update((d) => ({ ...d, [careKey]: v }))}
        />
        {pocketCount > 1 && (
          <p className="notice" data-testid="pocket-notice">
            內容已分成 {pocketCount} 張小卡，文字不會被裁掉。想減少張數，可以縮短說明或少放幾位聯絡人。
          </p>
        )}
      </div>
      <div className="print-area" data-testid="card">
        <CardDocument data={data} variant={variant} />
      </div>
      <ul className="hint no-print">
        {compact && (
          <li>
            包含勾選的聯絡人、集合地點與失聯約定，不含成員名單、聯絡人備註與準備清單。印在 A4 後沿虛線裁切，每張約 90 ×
            65 公釐。
          </li>
        )}
        <li>輸出的卡片可能含個資，而且沒有加密，請自行妥善保管。</li>
        <li>能不能另存成 PDF，取決於你的裝置與瀏覽器的列印功能。</li>
        <li>下載的 HTML 卡片不需要網路就能閱讀；這個網站本身沒有網路時不一定打得開。</li>
      </ul>
    </>
  )
}
