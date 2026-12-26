import { useMemo } from 'react'
import { buildSections, type Variant } from '../cardView'
import { buildOfflineHtml, downloadText } from '../exportHtml'
import { careHasContent, localDate, type CardData } from '../model'
import { paginate } from '../paginate'
import { CardDocument } from './CardDocument'
import { CheckField } from './Fields'

const VERSIONS: { variant: Variant; name: string; about: string }[] = [
  {
    variant: 'full',
    name: '家庭完整版',
    about: '印成 A4，適合放在家裡或避難包。包含成員、聯絡人與備註、集合地點、失聯約定和準備清單。',
  },
  {
    variant: 'compact',
    name: '隨身精簡版',
    about: '裁成約 90 × 65 公釐的小卡，適合放皮夾或書包。只有勾選的聯絡人電話、集合地點和失聯約定。',
  },
]

interface Props {
  data: CardData
  variant: Variant
  setVariant: (v: Variant) => void
  update: (fn: (d: CardData) => CardData) => void
  announce: (msg: string) => void
}

export function Preview({ data, variant, setVariant, update, announce }: Props) {
  const compact = variant === 'compact'
  const careKey = compact ? 'careInCompact' : 'careInFull'
  const hasCare = data.care.some(careHasContent)
  const pocketCount = useMemo(
    () => (compact ? paginate(buildSections(data, 'compact'), data.title.trim() || '家庭應變卡').length : 0),
    [data, compact],
  )
  return (
    <>
      <div className="panel no-print">
        <fieldset className="versions">
          <legend>1. 選擇版本</legend>
          {VERSIONS.map((v) => (
            <div key={v.variant}>
              <label className="check">
                <input
                  type="radio"
                  name="variant"
                  checked={variant === v.variant}
                  aria-describedby={`about-${v.variant}`}
                  onChange={() => setVariant(v.variant)}
                />
                <span>{v.name}</span>
              </label>
              <p className="hint" id={`about-${v.variant}`}>
                {v.about}
              </p>
            </div>
          ))}
        </fieldset>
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
        <h3>2. 列印或下載</h3>
        <div className="output-actions">
          <div>
            <button type="button" className="primary" aria-describedby="about-print" onClick={() => window.print()}>
              列印／另存 PDF
            </button>
            <p className="hint" id="about-print">
              印在紙上隨身帶。能不能另存成 PDF，取決於你的裝置與瀏覽器。
            </p>
          </div>
          <div>
            <button
              type="button"
              aria-describedby="about-download"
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
            <p className="hint" id="about-download">
              把卡片存成檔案，沒有網路也能打開看。這個網站本身沒有網路時不一定打得開。
            </p>
          </div>
        </div>
        <p className="notice">卡片可能含個資，而且沒有加密，請自行妥善保管。</p>
      </div>
      <div className="print-area" data-testid="card">
        <CardDocument data={data} variant={variant} />
      </div>
    </>
  )
}
