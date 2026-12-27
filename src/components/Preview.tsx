import { useMemo } from 'react'
import { buildSections, type Variant } from '../cardView'
import { buildOfflineHtml, downloadText } from '../exportHtml'
import { getLang, t } from '../i18n'
import { careHasContent, hasShelters, localDate, type CardData } from '../model'
import { paginate } from '../paginate'
import { CardDocument } from './CardDocument'
import { CheckField } from './Fields'

interface OutputProps {
  data: CardData
  variant: Variant
  setVariant: (v: Variant) => void
  announce: (msg: string) => void
}

/** 版本、列印與下載排成一列，固定在預覽面板頂端；寬度不足時自動換行。 */
export function OutputControls({ data, variant, setVariant, announce }: OutputProps) {
  const compact = variant === 'compact'
  return (
    <div className="output">
      <fieldset>
        <legend className="sr-only">{t('選擇版本')}</legend>
        <label className="check">
          <input type="radio" name="variant" checked={!compact} onChange={() => setVariant('full')} />
          <span>{t('完整版')}</span>
        </label>
        <label className="check">
          <input type="radio" name="variant" checked={compact} onChange={() => setVariant('compact')} />
          <span>{t('精簡版')}</span>
        </label>
      </fieldset>
      <button type="button" className="primary" onClick={() => window.print()}>
        {t('列印／另存 PDF')}
      </button>
      <button
        type="button"
        onClick={() => {
          downloadText(
            `${t('家庭應變卡')}-${t(compact ? '精簡版' : '完整版')}-${localDate()}.html`,
            buildOfflineHtml(data, variant),
            'text/html',
          )
          announce(t('已交給瀏覽器下載離線卡片'))
        }}
      >
        {t('下載離線 HTML')}
      </button>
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
  const lang = getLang()
  const careKey = compact ? 'careInCompact' : 'careInFull'
  const hasCare = data.care.some(careHasContent)
  const pocketCount = useMemo(
    () => (compact ? paginate(buildSections(data, 'compact'), data.title.trim() || t('家庭應變卡')).length : 0),
    // 語言會影響文字長度，張數要重算
    [data, compact, lang],
  )
  return (
    <>
      <div className="no-print">
        <details className="explain">
          <summary>{t('不知道選哪個？看差別')}</summary>
          <dl>
            <dt>{t('完整版')}</dt>
            <dd>{t('印成 A4，適合放在家裡或避難包。包含成員、聯絡人與備註、集合地點、失聯約定、避難地點和準備清單。')}</dd>
            <dt>{t('精簡版')}</dt>
            <dd>
              {t('印在 A4 後沿虛線裁成約 90 × 65 公釐的小卡，適合放皮夾或書包。只有勾選的聯絡人電話、集合地點和失聯約定。')}
            </dd>
            <dt>{t('列印／另存 PDF')}</dt>
            <dd>{t('印在紙上隨身帶。能不能另存成 PDF，取決於你的裝置與瀏覽器。')}</dd>
            <dt>{t('下載離線 HTML')}</dt>
            <dd>{t('把卡片存成檔案，沒有網路也能打開看。這個網站本身沒有網路時不一定打得開。')}</dd>
          </dl>
        </details>
        <CheckField
          label={compact ? t('在精簡版放入照護需求') : t('在完整版放入照護需求')}
          checked={data[careKey]}
          hint={hasCare && !data[careKey] ? t('你填寫的照護需求目前不會出現在這個版本。') : undefined}
          onChange={(v) => update((d) => ({ ...d, [careKey]: v }))}
        />
        {compact && (
          <CheckField
            label={t('在精簡版放入避難地點')}
            checked={data.sheltersInCompact}
            hint={hasShelters(data) && !data.sheltersInCompact ? t('你填寫的避難地點目前不會出現在這個版本。') : undefined}
            onChange={(sheltersInCompact) => update((d) => ({ ...d, sheltersInCompact }))}
          />
        )}
        {pocketCount > 1 && (
          <p className="notice" data-testid="pocket-notice">
            {t('內容已分成 {0} 張小卡，文字不會被裁掉。想減少張數，可以縮短說明或少放幾位聯絡人。', pocketCount)}
          </p>
        )}
        <p className="hint">{t('卡片可能含個資，而且沒有加密，請自行妥善保管。')}</p>
      </div>
      <div className="print-area" data-testid="card">
        <CardDocument data={data} variant={variant} />
      </div>
    </>
  )
}
