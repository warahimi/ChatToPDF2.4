import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile, rm, cp } from 'node:fs/promises'
import { replaceScript } from 'vite-plugin-singlefile'

// The extension has an external-script-only CSP. The standalone HTML instead
// carries identical, locally bundled JavaScript in its own script elements.
const entry = 'app.js'
const [file, app] = await Promise.all(['dist/index.html', 'dist/' + entry].map((p) => readFile(p, 'utf8')))
const page = file.replace(/connect-src [^;]+;/, "connect-src 'none';")
if (!page.includes('src="./app.js"')) throw Error('Unexpected entry script')
const portable = replaceScript(page, entry, app).replace(
  "script-src 'self' 'unsafe-inline'",
  "script-src 'unsafe-inline'",
)
const extension = page.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'")
if (
  !portable.includes("connect-src 'none'") ||
  portable.includes('src="./app.js"') ||
  portable.includes('src="./mermaid.min.js"')
)
  throw Error('Check offline build')
await mkdir('extension', { recursive: true })
await Promise.all([
  writeFile('dist/index.html', portable),
  writeFile('ChatToPDF.html', portable),
  writeFile('extension/index.html', extension),
  cp('browser/icons', 'extension/icons', { recursive: true }),
  rm('extension/mermaid.min.js', { force: true }),
  writeFile('extension/' + entry, app),
  build({
    entryPoints: ['browser/capture.js'],
    bundle: true,
    target: 'chrome114',
    format: 'iife',
    outfile: 'extension/capture.js',
  }),
  ...['manifest.json', 'background.js'].map((name) => copyFile('browser/' + name, 'extension/' + name)),
])
const licenses = await readFile('dist/licenses.md', 'utf8')
const extra = await Promise.all(
  [
    'node_modules/mermaid/LICENSE',
    'src/fonts/LICENSE-DejaVu.txt',
    ...['@fontsource-variable/inter', '@fontsource/jetbrains-mono', '@fontsource/noto-sans-arabic'].map(
      (font) => 'node_modules/' + font + '/LICENSE',
    ),
  ].map((file) => readFile(file, 'utf8')),
)
const notices = [licenses, ...extra].join('\n\n---\n\n')
await writeFile('THIRD-PARTY-NOTICES.md', notices)
await writeFile('extension/NOTICE.txt', notices)
