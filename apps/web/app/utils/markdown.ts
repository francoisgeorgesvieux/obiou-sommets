import MarkdownIt from 'markdown-it'

// Raw HTML is escaped, not rendered: the texts come from the admin, and an AI agent may draft them.
const md = new MarkdownIt({ html: false, linkify: true, typographer: false, breaks: false })

// External links open elsewhere and give nothing away about this page.
const defaultLink = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]!
  if (/^https?:\/\//.test(token.attrGet('href') ?? '')) {
    token.attrSet('rel', 'noopener noreferrer')
    token.attrSet('target', '_blank')
  }
  return defaultLink(tokens, idx, options, env, self)
}

/** Markdown from the admin as HTML, safe to put in `v-html`. */
export function markdown(text: string | null | undefined): string {
  return text ? md.render(text) : ''
}

/** Markdown reduced to plain text, for a meta description. */
export function texteBrut(text: string | null | undefined, max = 160): string {
  const plain = (text ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain
}
