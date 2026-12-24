// A Handout's Note HTML (#273, #319), cut down to plain formatting so nothing in a Note can run script on the Table View window.

/** Elements kept (an empty `<p>` left out), with no attributes but an image's `data-image` (and an empty `alt`) and the classes below. Others are unwrapped to their content. */
const KEPT = new Set(
  'div p br hr h1 h2 h3 h4 h5 h6 ul ol li blockquote pre code em strong del s b i u sup sub span table thead tbody tr th td img'.split(' '),
)
/** Classes kept, so an Embed shows framed under its name as on the DM Screen (#334). */
const CLASSES = new Set(['note-embed', 'note-embed-title'])
/** Elements dropped with everything in them. */
const DROPPED = new Set('script style iframe object embed template svg math link meta base form input button textarea select noscript'.split(' '))

/**
 * Keeps only plain formatting of `html`, with no attributes (but an Embed's frame and title classes), links or scripts. An image gets an empty `alt` (an Embed's
 * alt is its file path, which players never get) and
 * `data-image`: the number `image` gives for its `data-file` (on the DM Screen, which reads the files), or its own
 * whole-number `data-image` when `image` is left out (on the Table View window); an image with neither, or null from
 * `image`, is dropped.
 */
export function sanitizeHandoutHtml(html: string, image?: (file: string) => number | null): string {
  const source = new DOMParser().parseFromString(html, 'text/html').body
  const out = document.createElement('div')
  const copy = (from: Node, to: Node) => {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) to.appendChild(document.createTextNode(node.textContent ?? ''))
      if (node.nodeType !== Node.ELEMENT_NODE) continue
      const el = node as Element
      const tag = el.tagName.toLowerCase()
      if (DROPPED.has(tag)) continue
      if (!KEPT.has(tag)) {
        copy(el, to)
        continue
      }
      const kept = document.createElement(tag)
      const classes = [...el.classList].filter((c) => CLASSES.has(c))
      if (classes.length) kept.className = classes.join(' ')
      if (tag === 'img') {
        const file = el.getAttribute('data-file')
        const own = el.getAttribute('data-image') ?? ''
        const index = image ? (file === null ? null : image(file)) : /^\d+$/.test(own) ? Number(own) : null
        if (index === null) continue
        kept.setAttribute('data-image', String(index))
        kept.setAttribute('alt', '')
      }
      copy(el, kept)
      // An Embed's `<div>` inside a Markdown paragraph splits it, leaving empty `<p>`s around the frame.
      if (tag === 'p' && !kept.childNodes.length) continue
      to.appendChild(kept)
    }
  }
  copy(source, out)
  return out.innerHTML
}
