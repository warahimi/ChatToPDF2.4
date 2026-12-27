// SVG closes open paths for filling. Without fill="none" a bent connector
// becomes a solid wedge between its first and last points.
const lineColor = '#465c72'
const markerProperties = ['marker-start', 'marker-mid', 'marker-end']
const localFragment = /^url\(\s*["']?#([\w.:-]+)["']?\s*\)$/i
const inherited = (node, prop) => node.closest('[' + prop + ']')?.getAttribute(prop) || ''

function isPale(value) {
  if (/^white$/i.test(value)) return true
  if (/^#[\da-f]{3,4}$/i.test(value)) value = value.replace(/[\da-f]/gi, (c) => c + c)
  const hex = value.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})(?:[\da-f]{2})?$/i)
  const rgb = hex
    ? hex.slice(1).map((x) => parseInt(x, 16))
    : value
        .match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i)
        ?.slice(1)
        .map(Number)
  return !!rgb && rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 201
}

export function isConnector(node, original) {
  if (
    !['line', 'polyline', 'path'].includes(node.localName) ||
    original.closest('defs,marker,clipPath,mask,symbol,pattern')
  )
    return false
  if (node.localName === 'path' && /[Zz]/.test(node.getAttribute('d') || '')) return false
  if (markerProperties.some((prop) => node.getAttribute(prop)?.match(localFragment))) return true
  const name = original.getAttribute('class') || ''
  if (/(?:^|[ _-])(?:arr|arrow|connector|edge|flowchart-link|messageline\d*|relation)(?:$|[ _-])/i.test(name))
    return true
  const stroke =
    node.getAttribute('stroke') || original.getAttribute('stroke') || inherited(original, 'stroke')
  const fill = node.getAttribute('fill') || inherited(original, 'fill')
  return (
    !!stroke &&
    stroke !== 'none' &&
    (!fill || fill === 'none' || fill === 'transparent' || node.localName === 'line')
  )
}

// Work only on the isolated, sanitized drawing. Keep node fills, closed
// arrowheads, masks and filters on unrelated illustrations intact.
export function cleanArrows(svg, lines) {
  if (!lines.length) return
  const ids = new Map([...svg.querySelectorAll('[id]')].map((node) => [node.id, node]))
  const canvas = svg.querySelector(':scope > rect:first-of-type')
  const w = svg.viewBox.baseVal.width,
    h = svg.viewBox.baseVal.height
  const darkPaper =
    canvas &&
    (canvas.getAttribute('width') === '100%' ||
      (w > 0 && parseFloat(canvas.getAttribute('width')) >= w * 0.95)) &&
    (canvas.getAttribute('height') === '100%' ||
      (h > 0 && parseFloat(canvas.getAttribute('height')) >= h * 0.95)) &&
    /^(?:black|#[0-5][\da-f][0-5][\da-f][0-5][\da-f]|#[0-5]{3})$/i.test(canvas.getAttribute('fill') || '')
  const fallback = darkPaper ? '#d2dbe5' : lineColor
  function noShadow(node) {
    const value = node.getAttribute('filter')
    if (!value) return
    const filter = ids.get(value.match(localFragment)?.[1])
    if (
      /(?:drop-shadow|blur)\s*\(/i.test(value) ||
      filter?.querySelector('feDropShadow,feGaussianBlur,feOffset')
    )
      node.removeAttribute('filter')
  }
  function paint(node, prop, color) {
    let value = inherited(node, prop)
    if (/^currentColor$/i.test(value)) value = inherited(node, 'color')
    if (!value || /^(?:context-stroke|context-fill)$/i.test(value) || (!darkPaper && isPale(value))) {
      node.setAttribute(prop, color)
      return color
    }
    return value
  }
  const markers = new Set()
  for (const edge of lines) {
    edge.setAttribute('fill', 'none')
    const stroke = paint(edge, 'stroke', fallback)
    for (let group = edge; group; group = group.parentElement) noShadow(group)
    for (const prop of markerProperties) {
      const ref = inherited(edge, prop).match(localFragment)
      const marker = ref && ids.get(ref[1])
      if (marker?.localName !== 'marker' || markers.has(marker)) continue
      markers.add(marker)
      noShadow(marker)
      for (const part of marker.querySelectorAll('g,path,line,polygon,polyline,circle,rect,use')) {
        noShadow(part)
        if (part.localName === 'g') continue
        const color = stroke === 'none' ? fallback : stroke
        const outlined = inherited(part, 'stroke') && inherited(part, 'stroke') !== 'none'
        if (outlined) paint(part, 'stroke', color)
        if (
          outlined &&
          !inherited(part, 'fill') &&
          (part.localName === 'polyline' ||
            (part.localName === 'path' && !/[Zz]/.test(part.getAttribute('d') || '')))
        )
          part.setAttribute('fill', 'none')
        else paint(part, 'fill', color)
      }
    }
  }
}
