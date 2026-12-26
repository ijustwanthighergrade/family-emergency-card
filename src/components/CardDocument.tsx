import { createElement } from 'react'
import { buildSections, MISSING, type Entry, type Field, type Section, type Variant } from '../cardView'
import type { CardData } from '../model'
import { paginate } from '../paginate'

interface Props {
  data: CardData
  variant: Variant
  /** 卡片標題的層級：預覽中是 h3，獨立 HTML 檔中是 h1 */
  level?: 1 | 3
}

function FieldRow({ f }: { f: Field }) {
  return (
    <p className={f.missing ? 'field missing' : 'field'}>
      {f.label && <span className="label">{f.label}：</span>}
      <span className={f.phone && !f.missing ? 'phone' : undefined}>{f.value}</span>
    </p>
  )
}

function SectionBlock({ section, level }: { section: Section; level: number }) {
  return (
    <section>
      {createElement(`h${level}`, { className: 'section-title' }, section.title)}
      {section.entries.map((e: Entry, i) => (
        <div className="entry" key={i}>
          {e.heading && <p className="entry-heading">{e.heading}</p>}
          {e.fields.map((f, j) => (
            <FieldRow f={f} key={j} />
          ))}
        </div>
      ))}
      {section.note && <p className="note">{section.note}</p>}
    </section>
  )
}

export function CardDocument({ data, variant, level = 3 }: Props) {
  const title = data.title.trim() || '家庭應變卡'
  const date = `最後確認：${data.confirmedOn || MISSING}`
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
        <p className="note foot">本卡由家庭自行填寫，不是官方文件。內含個人資料，請妥善保管。</p>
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
            {cards.length > 1 && `　第 ${i + 1}／${cards.length} 張`}
          </p>
          {card.map((s, j) => (
            <SectionBlock section={s} level={level + 1} key={j} />
          ))}
        </div>
      ))}
    </div>
  )
}
