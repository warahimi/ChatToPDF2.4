const paperSizes = { A4: [210, 297], Letter: [215.9, 279.4], Legal: [215.9, 355.6], A5: [148, 210] }
const margins = { Narrow: 10, Normal: 16, Wide: 23 }
export const defaults = {
  size: 'A4',
  margin: 'Normal',
  pt: 11.5,
  theme: 'classic',
  title: true,
  prompts: true,
  numbers: true,
  highlight: true,
  diagrams: true,
}

export function pageSpec(settings) {
  const [wMM, hMM] = paperSizes[settings.size]
  const px = (mm) => Math.round((mm * 96) / 25.4)
  const width = px(wMM),
    height = px(hMM),
    inset = px(margins[settings.margin])
  const bottom = Math.max(inset, settings.numbers ? 50 : 0)
  const inner = width - 2 * inset
  const room = height - inset - bottom
  return {
    width,
    height,
    wMM,
    hMM,
    inset,
    inner,
    room,
    css: `--pw:${width}px;--ph:${height}px;--inset:${inset}px;--room:${room}px;--body-size:${settings.pt}pt`,
  }
}

// Search for a cut that won't cross a line of text or separate a heading
// from what follows. A short code block stays together. A very long one
// can still be broken at a real line boundary, including wrapped lines.
export function pageCuts(total, room, zones, repeatedHeaders = new Map()) {
  const cuts = [0]
  zones.sort((a, b) => a.top - b.top)
  let first = 0
  while (true) {
    const start = cuts.at(-1)
    const space = room - (repeatedHeaders.get(start) || 0)
    if (total - start <= space + 0.1) break
    while (first < zones.length && zones[first].bottom <= start) first++
    let end = start + space
    for (let pass = 0; pass < 100; pass++) {
      let next = end
      for (let i = first; i < zones.length && zones[i].top < end; i++) {
        const { top, bottom, soft } = zones[i]
        if (bottom <= end || top <= start + 1) continue
        if (soft && top - start < room * 0.27) continue
        next = Math.min(next, top)
      }
      if (end - next < 0.01) break
      end = next
    }
    if (end <= start + 1) end = start + space
    cuts.push(end)
  }
  cuts.push(total)
  return cuts
}

// A shared border is a legal break. Padding both sides of every row makes
// the no-break ranges overlap, forcing the cut back through the whole table.
function measureTables(flow, y, room, zones) {
  const tables = new Map(),
    repeatedHeaders = new Map()
  for (const table of flow.querySelectorAll('table')) {
    const bounds = table.getBoundingClientRect()
    const body = table.tBodies[0]
    const rows = [...(body?.rows || [])].map((node) => {
      const r = node.getBoundingClientRect()
      return { node, top: r.top - y, bottom: r.bottom - y }
    })
    if (!rows.length) continue
    const top = bounds.top - y,
      bottom = bounds.bottom - y
    const header = rows[0].top - top
    const canRepeat =
      table.parentElement.matches('.prose-chat') &&
      table.tHead &&
      table.tBodies.length === 1 &&
      !table.tFoot &&
      !table.querySelector('[rowspan]') &&
      header > 0 &&
      header < room * 0.45 &&
      rows.every((r) => r.bottom - r.top + header + 1 < room)
    for (const [i, row] of rows.entries()) {
      const end = rows[i + 1]?.top ?? bottom
      const start = i === 0 && end - top < room ? top : row.top
      if (end - start < room) zones.push({ top: start, bottom: end })
      if (canRepeat && i) repeatedHeaders.set(row.top, header)
    }
    if (canRepeat) {
      tables.set(table, { rows, body })
      // Keep the heading with two rows, and avoid a single last row when
      // the last two fit comfortably below a repeated header.
      if (rows.length >= 4) {
        if (rows[2].top - top < room * 0.65) zones.push({ top, bottom: rows[2].top })
        const lastTwo = rows.at(-2).top
        if (bottom - lastTwo + header < room * 0.65) zones.push({ top: lastTwo, bottom })
      }
    }
  }
  return { tables, repeatedHeaders }
}

function protectedZones(flow, y, room) {
  const zones = []
  const add = (rect, soft = false, extra = 0, gap = 0.2) => {
    const top = Math.max(0, rect.top - y - gap)
    const bottom = rect.bottom - y + gap + extra
    if (bottom - top < room && bottom > top) zones.push({ top, bottom, soft })
  }
  const range = document.createRange()
  const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.textContent.trim() || node.parentElement.closest('.katex, svg')) continue
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) if (rect.height) add(rect)
  }
  for (const el of flow.querySelectorAll('img,.chart,.katex,.avatar'))
    add(el.getBoundingClientRect(), false, 0, 1)
  for (const el of flow.querySelectorAll('h1,h2,h3,h4,h5,h6,.speaker,.code-lang')) {
    add(el.getBoundingClientRect(), false, el.classList.contains('doc-title') ? 65 : 34, 1)
  }
  for (const el of flow.querySelectorAll('.person,.code-box,blockquote,p,table,li')) {
    const rect = el.getBoundingClientRect()
    if (rect.height < 0.73 * room) add(rect, true, 0, 2)
  }
  // Keep a diagram and its short section together when they fit on one sheet.
  // This prevents a figure from being stranded immediately after a page break.
  for (const chart of flow.querySelectorAll('.prose-chat > .chart')) {
    const bottom = chart.getBoundingClientRect().bottom
    let cursor = chart.previousElementSibling
    while (cursor && cursor.tagName !== 'HR' && !cursor.classList.contains('chart')) {
      const top = cursor.getBoundingClientRect().top
      if (bottom - top > room * 0.94) break
      if (/^H[1-4]$/.test(cursor.tagName)) {
        add({ top, bottom }, true, 0, 1)
        const previous = cursor.previousElementSibling
        if (previous && /^H[1-4]$/.test(previous.tagName)) {
          add({ top: previous.getBoundingClientRect().top, bottom }, true, 0, 1)
        }
        break
      }
      cursor = cursor.previousElementSibling
    }
  }
  // Leave room for the start of the reply. Short exchanges can move as a unit.
  for (const prompt of flow.querySelectorAll('article.person')) {
    const reply = prompt.nextElementSibling
    if (!reply?.matches('article.bot')) continue
    const { top } = prompt.getBoundingClientRect()
    const answer = reply.getBoundingClientRect()
    const bottom =
      answer.bottom - top < room * 0.46 ? answer.bottom : Math.min(answer.bottom, answer.top + 95)
    if (bottom - top < room * 0.6) add({ top, bottom }, true, 0, 2)
  }
  for (const el of flow.querySelectorAll('article')) {
    const r = el.getBoundingClientRect()
    add({ top: r.top, bottom: Math.min(r.top + 85, r.bottom) }, false, 0, 1)
    add({ top: Math.max(r.top, r.bottom - 40), bottom: r.bottom }, false, 0, 1)
  }
  return zones
}

export function layoutPages(flow, spec) {
  const rect = flow.getBoundingClientRect()
  const zones = protectedZones(flow, rect.top, spec.room)
  const { tables, repeatedHeaders } = measureTables(flow, rect.top, spec.room, zones)
  const cuts = pageCuts(rect.height, spec.room, zones, repeatedHeaders)
  const blocks = [...flow.children].map((element) => {
    const r = element.getBoundingClientRect()
    // A long answer can span dozens of pages. Keep only its visible
    // paragraphs, tables, code and figures in each page's exported markup.
    const pieces = [...element.querySelectorAll(':scope > .prose-chat > *')].map((child) => {
      const segment = child.getBoundingClientRect()
      return {
        node: child,
        top: segment.top - rect.top,
        bottom: segment.bottom - rect.top,
        height: segment.height,
      }
    })
    return { element, pieces, top: r.top - rect.top, bottom: r.bottom - rect.top }
  })
  const pages = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i],
      end = cuts[i + 1]
    const clip = document.createElement('div')
    clip.className = 'page-window'
    const header = repeatedHeaders.get(start) || 0
    // A collapsed table border straddles a row boundary by half a pixel.
    const border = repeatedHeaders.has(end) ? 1 : 0
    clip.style.height = Math.min(spec.room, end - start + header + border) + 'px'
    for (const block of blocks) {
      if (block.top >= end || block.bottom <= start) continue
      let copy,
        skippedRows = 0
      if (!block.pieces.length || (block.top >= start && block.bottom <= end)) {
        copy = block.element.cloneNode(true)
      } else {
        copy = block.element.cloneNode(false)
        copy.append(block.element.querySelector('.speaker').cloneNode(true))
        const body = block.element.querySelector('.prose-chat').cloneNode(false)
        for (const piece of block.pieces) {
          const include = piece.bottom > start && piece.top < end
          const table = include && tables.get(piece.node)
          const child = piece.node.cloneNode(include && !table)
          if (table) {
            // Clone only this page's rows. Each real thead is printable and
            // searchable, with the same column widths as the full table.
            const rows = table.rows.filter((row) => row.bottom > start && row.top < end)
            if (rows.length && rows[0] !== table.rows[0]) skippedRows = rows[0].top - table.rows[0].top
            const section = table.body.cloneNode(false)
            section.append(...rows.map((row) => row.node.cloneNode(true)))
            for (const part of piece.node.children)
              child.append(part === table.body ? section : part.cloneNode(true))
          }
          if (!include) {
            // Preserve adjacent sibling selectors and measured margins without
            // duplicating base64 images, off-page links or selectable text.
            child.setAttribute('aria-hidden', 'true')
            child.style.cssText +=
              ';display:block;visibility:hidden;height:' + piece.height + 'px;overflow:hidden;'
          }
          body.append(child)
        }
        copy.append(body)
      }
      copy.style.top = block.top - start + header + skippedRows + 'px'
      clip.append(copy)
    }
    pages.push(clip.outerHTML)
  }
  return pages
}
