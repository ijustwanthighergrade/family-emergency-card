import { t } from './i18n'
import type { Entry, Field, Section } from './cardView'

/**
 * 隨身卡分頁。以字寬估算行數，把內容排進固定尺寸的卡片；放不下就換下一張。
 * 估算刻意保守，而且 CSS 用 min-height：就算估錯，卡片只會變高，不會裁掉文字。
 * 尺寸需與 card.css 的 .pocket 一致（單位 em）。
 */
const LINE_EM = 23.5
const CAPACITY = 10.4
const TITLE_COST = 1.3
const GAP_COST = 0.35

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant') : null
const graphemes = (s: string): string[] =>
  segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s)

function charWidth(ch: string): number {
  const c = ch.codePointAt(0) ?? 0
  if (c >= 0x1f000) return 1.4
  if (c >= 0x2000) return 1
  if (/[A-Z@%&]/.test(ch) || ch === 'm' || ch === 'w') return 0.85
  return 0.6
}

/** 切成視覺行。所有片段相接後必定等於原字串（不遺失任何字元）。 */
export function wrapLines(text: string, width = LINE_EM): string[] {
  const tokens: string[] = []
  let word = ''
  const flush = () => {
    if (word) tokens.push(word)
    word = ''
  }
  for (const g of graphemes(text)) {
    if (/\s/.test(g) || (g.codePointAt(0) ?? 0) >= 0x2000) {
      flush()
      tokens.push(g)
    } else word += g
  }
  flush()

  const lines: string[] = []
  let line = ''
  let used = 0
  const push = () => {
    lines.push(line)
    line = ''
    used = 0
  }
  for (const token of tokens) {
    if (token.includes('\n')) {
      line += token
      push()
      continue
    }
    const chars = graphemes(token)
    const w = chars.reduce((n, c) => n + charWidth(c), 0)
    if (used > 0 && used + w > width) push()
    if (w <= width) {
      line += token
      used += w
      continue
    }
    for (const c of chars) {
      if (used > 0 && used + charWidth(c) > width) push()
      line += c
      used += charWidth(c)
    }
  }
  if (line || lines.length === 0) push()
  return lines
}

/** 續卡的欄位標籤加上「續」，已經加過就不重複 */
const continued = (label?: string) => {
  const mark = t('續・{0}', '')
  return label === undefined || label.startsWith(mark) ? label : mark + label
}
const prefixOf = (f: Field) => (f.label ? t('{0}：', f.label) : '')
const fieldLines = (f: Field) => wrapLines(prefixOf(f) + f.value)
const headingLines = (e: Entry) => (e.heading ? wrapLines(e.heading).length : 0)
const entryCost = (e: Entry) => headingLines(e) + e.fields.reduce((n, f) => n + fieldLines(f).length, 0) + GAP_COST

/** 從 entry 取出最多 room 行，回傳取出的部分與剩餘部分。至少會取出一段內容，保證會結束。 */
function splitEntry(entry: Entry, room: number): [Entry, Entry | null] {
  let left = Math.max(1, Math.floor(room - headingLines(entry)))
  const taken: Field[] = []
  for (let i = 0; i < entry.fields.length; i++) {
    const f = entry.fields[i]
    const lines = fieldLines(f)
    if (lines.length <= left) {
      taken.push(f)
      left -= lines.length
      continue
    }
    const prefix = prefixOf(f)
    let n = left
    let head = lines.slice(0, n).join('').slice(prefix.length)
    while (!head && taken.length === 0 && n < lines.length) head = lines.slice(0, ++n).join('').slice(prefix.length)
    const rest = [...entry.fields.slice(i)]
    if (head) {
      taken.push({ ...f, value: head })
      const tail = f.value.slice(head.length)
      if (tail) rest[0] = { ...f, label: continued(f.label), value: tail }
      else rest.shift()
    }
    // 續卡重複標題，避免「過敏」等資訊看不出是誰的
    return [{ ...entry, fields: taken }, rest.length ? { ...entry, fields: rest } : null]
  }
  return [{ ...entry, fields: taken }, null]
}

export function paginate(sections: Section[], title: string): Section[][] {
  const capacity = Math.max(3, CAPACITY - (wrapLines(title).length - 1))
  const cards: Section[][] = [[]]
  let used = 0
  const nextCard = () => {
    cards.push([])
    used = 0
  }

  for (const section of sections) {
    let started = false
    const queue = [...section.entries]
    while (queue.length) {
      const entry = queue[0]
      const card = cards[cards.length - 1]
      const open = card.length > 0 && card[card.length - 1].title.startsWith(section.title)
      const titleCost = open ? 0 : TITLE_COST
      const cost = entryCost(entry) + titleCost
      const put = (e: Entry, c: number) => {
        if (open) card[card.length - 1].entries.push(e)
        else card.push({ title: started ? t('{0}（續）', section.title) : section.title, entries: [e] })
        started = true
        used += c
      }
      if (used + cost <= capacity) {
        put(entry, cost)
        queue.shift()
      } else if (card.length > 0) {
        nextCard()
      } else {
        const [head, rest] = splitEntry(entry, capacity - titleCost - GAP_COST)
        put(head, entryCost(head) + titleCost)
        queue.shift()
        if (rest) queue.unshift(rest)
      }
    }
  }
  return cards
}
