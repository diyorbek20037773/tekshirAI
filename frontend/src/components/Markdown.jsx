// Minimal, safe markdown renderer for AI replies (Gemini).
// Builds React elements only — no dangerouslySetInnerHTML, so any HTML in the text stays plain text.
// Supports: **bold**, __bold__, *italic*, `code`, # headings, -/*/• bullet lists, 1. numbered lists, line breaks.

// No lookbehind: older iOS WebViews (Telegram) throw a SyntaxError on it at parse time.
const INLINE_RE = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\s][^*\n]*\*)/g

function renderInline(text, keyPrefix) {
  const out = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(INLINE_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const tok = m[0]
    const k = `${keyPrefix}-${i++}`
    if (tok.startsWith('**') || tok.startsWith('__')) {
      out.push(<strong key={k} className="font-semibold">{tok.slice(2, -2)}</strong>)
    } else if (tok.startsWith('`')) {
      out.push(<code key={k} className="px-1 py-0.5 rounded bg-gray-100 text-[0.9em] font-mono">{tok.slice(1, -1)}</code>)
    } else {
      out.push(<em key={k}>{tok.slice(1, -1)}</em>)
    }
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export default function Markdown({ text, className = '' }) {
  if (!text) return null
  const lines = String(text).replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let list = null // { type: 'ul' | 'ol', items: [] }

  const flushList = () => {
    if (!list) return
    const k = `l${blocks.length}`
    const items = list.items.map((it, idx) => <li key={idx}>{renderInline(it, `${k}-${idx}`)}</li>)
    blocks.push(list.type === 'ul'
      ? <ul key={k} className="list-disc pl-5 space-y-0.5">{items}</ul>
      : <ol key={k} className="list-decimal pl-5 space-y-0.5">{items}</ol>)
    list = null
  }

  lines.forEach((raw, idx) => {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*(?:[-*•])\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/)
    if (bullet) {
      if (list?.type !== 'ul') { flushList(); list = { type: 'ul', items: [] } }
      list.items.push(bullet[1])
      return
    }
    if (numbered) {
      if (list?.type !== 'ol') { flushList(); list = { type: 'ol', items: [] } }
      list.items.push(numbered[1])
      return
    }
    flushList()
    if (!line.trim()) {
      blocks.push(<div key={`s${idx}`} className="h-1.5" />)
    } else if (heading) {
      blocks.push(<p key={`h${idx}`} className="font-semibold">{renderInline(heading[1], `h${idx}`)}</p>)
    } else {
      blocks.push(<p key={`p${idx}`}>{renderInline(line, `p${idx}`)}</p>)
    }
  })
  flushList()

  return <div className={`space-y-1 break-words ${className}`}>{blocks}</div>
}
