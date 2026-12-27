import test from 'node:test'
import assert from 'node:assert/strict'
import { isSvgSource, normalizeFigures, isMermaid, svgFromData, diagramSource } from '../src/diagrams.js'
import { imageMarkdown } from '../src/images.js'

const svg = '<svg viewBox="0 0 120 60">\n<text x="20" y="15">Queue</text>\n</svg>'
const escaped = svg.replaceAll('<', '&lt;').replaceAll('>', '&gt;')

test('detect the whole drawing even with a generic code toolbar', () => {
  assert.ok(diagramSource('CodeCopy code' + svg, 'plaintext').svg)
  const flow = 'flowchart TD\nOrders --> Worker'
  assert.deepEqual(diagramSource(flow, 'text'), { source: flow, svg: false })
  assert.equal(diagramSource(flow, 'java'), null)
  assert.equal(diagramSource('ordinary notes', 'text'), null)
})

test('only accept complete, locally encoded SVG data', () => {
  const drawing = svg.replace('Queue', 'پیام')
  assert.equal(svgFromData('data:image/svg+xml;utf8,' + encodeURIComponent(drawing)), drawing)
  assert.equal(svgFromData('data:image/svg+xml;base64,' + Buffer.from(drawing).toString('base64')), drawing)
  for (const url of [
    'https://example.invalid/diagram.svg',
    'data:image/svg+xml,%3Csvg%3E',
    'data:image/svg+xml;base64,!!',
    'data:text/html,<script></script>',
  ])
    assert.equal(svgFromData(url), '')
})

test('recognize a copied SVG, including a Code header, escaped XML, or XML prolog', () => {
  for (const source of [svg, escaped, '<?xml version="1.0"?>\n' + svg]) {
    assert.ok(isSvgSource(source))
    const formatted = normalizeFigures('Queue diagram\nCode\n\n' + source + '\n\nSee below.')
    assert.match(formatted, /Queue diagram\n\n```svg\n/)
    assert.match(formatted, /```\n+\s*See below\.$/)
    assert.equal(normalizeFigures(formatted), formatted)
  }
  assert.ok(isSvgSource('Code\nSVG\n' + svg))
  assert.equal(isSvgSource('A sentence containing ' + svg), false)
})

test('leave JavaScript and incomplete XML alone', () => {
  const code = '```javascript\nconst tpl = `\n' + svg + '\n`;\n```'
  assert.equal(normalizeFigures(code), code)
  assert.equal(isSvgSource('const tpl = "' + svg + '";'), false)
  assert.equal(normalizeFigures('<svg viewBox="0 0 20 20">'), '<svg viewBox="0 0 20 20">')
})

test('detect diagram grammar in an untagged block and common pasted graphs', () => {
  for (const graph of [
    'graph LR\nA --> B',
    'flowchart TD\nA --> B',
    'sequenceDiagram\nA->>B: Order',
    'classDiagram\nOrder --> Item',
  ]) {
    assert.ok(isMermaid(graph))
    assert.equal(normalizeFigures('Mermaid\n' + graph).trim(), '```mermaid\n' + graph + '\n```')
  }
  assert.ok(!isMermaid('An ordinary email about a flowchart'))
})

test('the image picker sends SVG through the same diagram pipeline', async () => {
  const file = { type: 'image/svg+xml', name: 'diagram.svg', size: svg.length, text: async () => svg }
  assert.equal((await imageMarkdown(file)).trim(), '```svg\n' + svg + '\n```')
  await assert.rejects(imageMarkdown({ ...file, text: async () => '<svg>' }), /complete SVG/)
})
