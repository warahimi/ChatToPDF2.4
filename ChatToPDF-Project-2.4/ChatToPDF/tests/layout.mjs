import assert from 'node:assert/strict'
import { resolve } from 'node:path'

// This path has no fill declaration. A style from its browser tab is not
// available in a standalone export. A second path has a real shadow filter.
const chart = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 155">
<defs>
<marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="#fafafa"/></marker>
<filter id="shadow"><feDropShadow dx="4" dy="6" stdDeviation="3" flood-color="#222" flood-opacity=".85"/></filter></defs>
<rect x="15" y="48" width="168" height="58" rx="8" fill="#c7f0e5"/>
<text x="99" y="83" text-anchor="middle" fill="#134e45">Load balancer</text>
<rect x="385" y="8" width="148" height="54" rx="8" fill="#dce9fa"/>
<text x="459" y="40" fill="#234576" text-anchor="middle">Zone A</text>
<rect x="385" y="93" width="148" height="54" rx="8" fill="#dce9fa"/>
<text x="459" y="125" fill="#234576" text-anchor="middle">Zone B</text>
<path id="top-edge" class="routing" d="M183 77 H260 Q270 77 270 67 V45 Q270 35 280 35 H378" stroke="#f2f2f2" stroke-width="2" marker-end="url(#tip)"/>
<g filter="url(#shadow)"><path id="bottom-edge" d="M183 77 H260 Q270 77 270 87 V110 Q270 120 280 120 H378" stroke="#465c72" fill="none" stroke-width="2" marker-end="url(#tip)"/></g>
<path id="closed" d="M4 6 L8 6 L8 10 Z" fill="#123456"/>
</svg>`
const header = ['Row', 'Example component', 'Deployment option', 'Example notes']
const items = Array.from({ length: 42 }, (_, i) => [
  'Item ' + String(i + 1).padStart(2, '0'),
  'Service ' + (i + 1),
  'Two zones',
  i % 3 ? 'Short example' : 'A longer entry with several lines of text in the last column.',
])
const heading = '14. AWS services High Availability cheat sheet'
const question = 'Can you show how requests reach each zone?'
const trailing = 'End of this test.'
export const layoutText =
  'You:\n' +
  question +
  '\nChatGPT:\n## Request routing\n\n' +
  chart +
  '\n\n## ' +
  heading +
  '\n\n' +
  [header, header.map(() => '---'), ...items].map((r) => '| ' + r.join(' | ') + ' |').join('\n') +
  '\n\n' +
  trailing

export function darkPage() {
  return `<!doctype html><title>Routing test</title>
  <style>body{color:#eee;background:#141920}main{width:740px;margin:auto}.routing{fill:none;stroke:#fafafa}td{padding:8px}table{width:100%}</style>
  <main><article data-turn="user" data-testid="conversation-turn-1">${question}</article>
  <article data-turn="assistant" data-testid="conversation-turn-2"><div class="markdown">
  <h2>Request routing</h2>${chart}<h2>${heading}</h2><table><thead><tr><th>${header.join('</th><th>')}</th></tr></thead>
  <tbody>${items.map((r) => '<tr><td>' + r.join('</td><td>') + '</td></tr>').join('')}</tbody></table>
  <p>${trailing}</p></div></article></main>`
}

export async function checkRows(page) {
  await page.locator('.save-btn:enabled').waitFor({ timeout: 40000 })
  const result = await page.locator('.page-slot .page-window').evaluateAll((clips) =>
    clips.map((clip) => {
      const pageBox = clip.getBoundingClientRect()
      const rows = [...clip.querySelectorAll('tbody tr')]
      const within = (el) => {
        const r = el.getBoundingClientRect()
        return r.top >= pageBox.top - 1 && r.bottom <= pageBox.bottom + 1 && r.height > 0
      }
      const th = clip.querySelector('thead')
      return {
        visible: rows.every(within) && (!th || within(th)),
        header: th && th.innerText,
        items: rows.map((row) => row.cells[0].innerText.trim()),
      }
    }),
  )
  const parts = result.filter((r) => r.items.length)
  assert.ok(parts.length > 1 && parts.length <= 16, JSON.stringify(result))
  assert.deepEqual(
    parts.flatMap((r) => r.items),
    items.map((row) => row[0]),
  )
  for (const part of parts) {
    assert.ok(part.visible, 'Clipped row: ' + JSON.stringify(part))
    assert.ok(part.items.length > 1, 'Single-row fragment: ' + JSON.stringify(part))
    assert.match(part.header, /Example component/)
  }
  assert.equal(await page.locator('.page-slot').getByText(trailing, { exact: true }).count(), 1)
  return parts.map((p) => p.items.length)
}

export async function checkDrawing(page) {
  const result = await page
    .locator('.page-slot .chart img')
    .first()
    .evaluate(async (img) => {
      await img.decode()
      const xml = new DOMParser().parseFromString(
        decodeURIComponent(img.src.split(',').slice(1).join(',')),
        'image/svg+xml',
      )
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.canvas.width = 540
      ctx.canvas.height = 155
      ctx.drawImage(img, 0, 0)
      const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
      const edge = xml.getElementById('top-edge')
      return {
        fill: edge.getAttribute('fill'),
        stroke: edge.getAttribute('stroke'),
        triangle: alpha(240, 72),
        shadow: alpha(320, 126),
        tip: alpha(373, 35),
        ink: alpha(320, 35),
        shape: xml.getElementById('closed').getAttribute('fill'),
        filter: xml.querySelector('g').getAttribute('filter'),
      }
    })
  assert.equal(result.fill, 'none')
  assert.notEqual(result.stroke, '#f2f2f2')
  assert.equal(result.filter, null)
  assert.equal(result.shape, '#123456')
  assert.equal(result.triangle, 0)
  assert.equal(result.shadow, 0)
  assert.ok(result.tip > 150 && result.ink > 150, JSON.stringify(result))
}

export async function checkLayout(page, dir, name) {
  await page.getByText(heading, { exact: true }).first().waitFor({ timeout: 40000 })
  const rows = await checkRows(page)
  await checkDrawing(page)
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 75000 }),
    page.locator('.save-btn').click(),
  ])
  await dl.saveAs(resolve(dir, name + '-layout.pdf'))
  console.log(name, 'clean arrows, repeated headings, ordered data rows', rows.join('/'))
  return rows
}
