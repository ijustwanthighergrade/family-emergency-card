import { createElement } from 'react'
import { buildSections, missingText, type Entry, type Field, type Section, type Variant } from '../cardView'
import { getLang, t } from '../i18n'
import type { CardData } from '../model'
import { paginate } from '../paginate'

interface Props {
  data: CardData
  variant: Variant
  /** 卡片標題的層級：預覽中是 h3，獨立 HTML 檔中是 h1 */
  level?: 1 | 3
}

/** 說明裡的官方中文名稱（例如機關）在其他語言的卡片上標明是中文 */
const noteText = (s: string) =>
  getLang() === 'zh'
    ? s
    : s.split(/([\u3400-\u9fff]+)/).map((x, i) =>
        i % 2 ? (
          <span lang="zh-Hant-TW" key={i}>
            {x}
          </span>
        ) : (
          x
        ),
      )

function FieldRow({ f }: { f: Field }) {
  // 不用隱藏文字：替代文字不會出現在列印、PDF 或沒有樣式的檔案裡，符號也不會重複報讀
  if (f.checked !== undefined) {
    return (
      <p className="field check-item">
        <span className="mark" role="img" aria-label={f.checked ? t('已準備') : t('未準備')}>
          {f.checked ? '☑' : '☐'}
        </span>
        <span>{f.value}</span>
      </p>
    )
  }
  return (
    <p className={f.missing ? 'field missing' : 'field'}>
      {f.label && <span className="label">{t('{0}：', f.label)}</span>}
      <span className={f.phone && !f.missing ? 'phone' : undefined} lang={f.zh ? 'zh-Hant-TW' : undefined}>{f.note ? noteText(f.value) : f.value}</span>
    </p>
  )
}

function SectionBlock({ section, level }: { section: Section; level: number }) {
  return (
    <section>
      {createElement(`h${level}`, { className: 'section-title' }, section.title)}
      {section.entries.map((e: Entry, i) => (
        <div className={e.columns ? 'entry columns' : 'entry'} key={i}>
          {e.heading && <p className="entry-heading">{e.heading}</p>}
          {e.fields.map((f, j) => (
            <FieldRow f={f} key={j} />
          ))}
        </div>
      ))}
      {section.note && <p className="note">{noteText(section.note)}</p>}
    </section>
  )
}

export function CardDocument({ data, variant, level = 3 }: Props) {
  const title = data.title.trim() || t('家庭應變卡')
  const date = t('最後確認：{0}', data.confirmedOn || missingText())
  const sections = buildSections(data, variant)
  const heading = (text: string, key?: string) => createElement(`h${level}`, { className: 'card-title', key }, text)

  if (variant === 'full') {
    return (
      <div className="card-doc full">
        {heading(title)}
        <p className="meta">{date}</p>
        {sections.map((s) => (
          <SectionBlock section={s} level={level + 1} key={s.title} />
        ))}
        <p className="note foot">{t('本卡由家庭自行填寫，不是官方文件。內含個人資料，請妥善保管。')}</p>
      </div>
    )
  }

  const cards = paginate(sections, title)
  return (
    <div className="card-doc compact">
      {cards.map((card, i) => (
        <div className="pocket" key={i}>
          {heading(title)}
          <p className="meta">
            {date}
            {cards.length > 1 && t('　第 {0}／{1} 張', i + 1, cards.length)}
          </p>
          {card.map((s, j) => (
            <SectionBlock section={s} level={level + 1} key={j} />
          ))}
        </div>
      ))}
    </div>
  )
}
