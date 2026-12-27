// Compare the same copied conversation in the packaged extension interface,
// portable HTML, and optionally the development server. No user data needed.
import { chromium } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { checkLayout, checkRows, checkDrawing, layoutText } from './layout.mjs'

const dest = resolve('test-output')
await mkdir(dest, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const base = 'https://preview.test/'
const extensionFile = (name) => readFile(resolve('extension', name), 'utf8')
const manifest = JSON.parse(await extensionFile('manifest.json'))
const sources = [
  ['extension', base + 'index.html'],
  ['portable', pathToFileURL(resolve('ChatToPDF.html')).href],
]
if (process.env.VITE_TEST_URL) sources.push(['dev', process.env.VITE_TEST_URL])

const svg = `<svg viewBox="0 0 390 94" xmlns="http://www.w3.org/2000/svg">
  <rect x="1" y="8" width="133" height="65" rx="8" fill="#def4ea" stroke="#19866d"/>
  <text x="67" y="46" text-anchor="middle" font-size="13" fill="currentColor">Order service</text>
  <path d="M134 40 H256 M250 35 L256 40 L250 45" fill="none" stroke="#455877" stroke-width="1.6"/>
  <rect x="256" y="8" width="133" height="65" rx="8" fill="#e7f0ff" stroke="#4873c6"/>
  <text x="322" y="46" text-anchor="middle" font-size="13" fill="currentColor">Order queue</text>
</svg>`
const graph = 'flowchart LR\nQueue --> Worker\nWorker -->|Success| Done\nWorker -->|Failure| Retry'
const escaped = svg.replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const embedded = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
const cases = [
  ['Raw SVG', '', 'ChatGPT:\n\n```svg\n' + svg + '\n```'],
  ['Raw Mermaid', '', 'ChatGPT:\n\n```mermaid\n' + graph + '\n```'],
  ['Inline SVG', '<p>Queue</p>' + svg, 'Queue'],
  ['SVG data image', '<p>Queue</p><img src="' + embedded + '">', 'Queue'],
  ['SVG in Markdown', '', 'Queue\n\n![Flow](' + embedded + ')'],
  ['SVG text and HTML', '<p>Queue</p><p>' + escaped + '</p>', 'Queue\n' + svg],
  [
    'SVG code toolbar',
    '<p>Queue</p><pre><div>Code<button>Copy code</button></div><div>' + escaped + '</div></pre>',
    'Queue\nCode\n' + svg,
  ],
  [
    'Mermaid generic label',
    '<p>Delivery</p><pre><code class="language-text">' + graph + '</code></pre>',
    'Delivery\n' + graph,
  ],
  [
    'Mermaid editor lines',
    '<p>Delivery</p><div class="cm-content">' +
      graph
        .split('\n')
        .map((x) => '<div class="cm-line">' + x + '</div>')
        .join('') +
      '</div>',
    'Delivery\n' + graph,
  ],
  [
    'Mermaid HTML code',
    '<p>Delivery</p><pre><code class="language-mermaid">' + graph + '</code></pre>',
    'Delivery\n' + graph,
  ],
]
const html = `<section data-message-author-role="user">How does an order reach the worker?</section>
<section data-message-author-role="assistant"><div class="markdown">
<h2>Order delivery</h2><p>The producer sends an event to the queue.</p>
<img src="${embedded}" alt="Order flow">
<pre><code class="language-java">public record OrderCreated(String orderId) {}</code></pre>
<h3>Worker outcomes</h3>
<div class="cm-content">${graph
  .split('\n')
  .map((x) => '<div class="cm-line">' + x + '</div>')
  .join('')}</div>
</div></section>`
async function compare([name, url]) {
  const page = await browser.newPage({ viewport: { width: 1410, height: 940 }, acceptDownloads: true })
  page.setDefaultTimeout(15000)
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 200))
  })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  if (name === 'extension') {
    await page.route(base + '**', async (route) => {
      const resource = new URL(route.request().url()).pathname.slice(1)
      if (!['index.html', 'app.js'].includes(resource)) return route.fulfill({ status: 404 })
      return route.fulfill({
        contentType: resource.endsWith('js') ? 'text/javascript' : 'text/html',
        headers: { 'content-security-policy': manifest.content_security_policy.extension_pages },
        body: await extensionFile(resource),
      })
    })
    await page.addInitScript((base) => {
      Object.assign(window.chrome || (window.chrome = {}), {
        runtime: { id: 'test', getURL: (file) => base + file },
        tabs: { sendMessage() {}, query: async () => [] },
        permissions: { contains: async () => false },
      })
    }, base)
  }
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const ready = () => page.locator('.save-btn:enabled').waitFor({ timeout: 35000 })
  async function paste(rich, plain, atLink = false) {
    await button(atLink ? 'Chat link' : 'Import chat').click()
    const input = page.getByLabel(atLink ? 'ChatGPT conversation URL' : 'Conversation text')
    if (rich)
      await input.evaluate(
        (input, { rich, plain }) => {
          const data = new DataTransfer()
          data.setData('text/html', rich)
          data.setData('text/plain', plain)
          input.dispatchEvent(
            new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
          )
        },
        { rich, plain },
      )
    else await input.fill(plain)
    await button('Preview chat').click()
    await ready()
  }
  await page.goto(url, { timeout: 60000 })
  await ready()
  if (name === 'extension') {
    await button('How to use').click()
    await button('Check setup').click()
    await page.getByText(/Under Site access/).waitFor()
    await page.getByText(/SVG and Mermaid diagrams rendered successfully/).waitFor()
    await button('Close dialog').click()
  }
  for (const [label, rich, plain] of cases) {
    await paste(rich, plain)
    assert.equal(await page.locator('.page-slot .chart img').count(), 1, name + ': ' + label)
  }
  await paste(
    '<main><article><div data-message-author-role="user">Question one</div><div class="markdown"><p>Reply one</p></div></article>' +
      '<div class="whitespace-pre-wrap">Question two</div><div class="markdown"><p>Reply two</p></div></main>',
    'Question one\nReply one\nQuestion two\nReply two',
  )
  assert.deepEqual(
    await page
      .locator('.page-slot .prose-chat')
      .allTextContents()
      .then((rows) => rows.map((x) => x.trim())),
    ['Question one', 'Reply one', 'Question two', 'Reply two'],
  )
  await paste(html, 'How does an order reach the worker?\nHere is how.', true)
  const charts = page.locator('.page-slot .chart img')
  assert.equal(await charts.count(), 2)
  assert.equal(await page.locator('.page-slot .person').count(), 1)
  assert.equal(await page.locator('.page-slot .code-box').count(), 1)
  assert.ok(await page.locator('.page-slot pre .hljs-keyword').count())
  const sizes = await charts.evaluateAll((imgs) => imgs.map((i) => [i.naturalWidth, i.naturalHeight]))
  await page.screenshot({ path: resolve(dest, name + '-paste.png') })
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 55000 }),
    button('Download PDF').click(),
  ])
  await dl.saveAs(resolve(dest, name + '-paste.pdf'))
  await paste('', layoutText)
  await checkLayout(page, dest, name)
  if (name === 'portable') {
    for (const size of ['A5', 'Legal', 'Letter', 'A4']) {
      await page.getByRole('combobox', { name: 'Page size' }).selectOption(size)
      await ready()
      console.log(size, (await checkRows(page)).join('/'))
    }
    await button('Dark theme').click()
    await ready()
    await checkDrawing(page)
    await checkRows(page)
    await button('Reset').click()
    await ready()
    const earlier = Array.from(
      { length: 24 },
      (_, i) =>
        '### Example ' +
        (i + 1) +
        '\n\n<svg viewBox="0 0 520 520"><rect width="520" height="520" fill="#ddeaff"/><text x="40" y="120">Example ' +
        (i + 1) +
        '</text></svg>\n\n',
    ).join('')
    await paste('', layoutText.replace('## Request routing', earlier + '## Request routing'))
    await checkRows(page)
    const tablePage = await page
      .locator('.page-slot')
      .evaluateAll((els) => els.findIndex((el) => el.querySelector('tbody tr')) + 1)
    assert.equal(tablePage, 25)
    console.log('Long thread table starts on page', tablePage)
  }
  assert.deepEqual(errors, [])
  await page.close()
  console.log(name, cases.length, 'diagram inputs and copied chat passed', sizes)
  return sizes
}
try {
  let reference
  for (const source of sources) {
    const sizes = await compare(source)
    if (reference) assert.deepEqual(sizes, reference)
    reference = sizes
  }
} finally {
  await browser.close()
}
