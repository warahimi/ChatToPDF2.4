import { threadFor } from './visible.js'
import { listTurns, omitSelector } from '../src/turns.js'

// An explicit, user-initiated alternative when speaker detection is incomplete.
// Print current live content with its own fonts, diagrams and styles. Do not
// copy page markup into another document or send chat text to a service.
let cleanup
export function printOriginal(path) {
  if (!path || location.pathname !== path) return false
  const first = listTurns(document, { live: true })[0]?.node
  const root = threadFor(first)
  if (!root || !root.contains(first) || root === document.body) return false
  cleanup?.()
  const parents = []
  for (let el = root.parentElement; el; el = el.parentElement) parents.push(el)
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
    @media print {
      @page { margin: 15mm }
      [data-ctp-parent] > :not([data-ctp-parent],[data-ctp-thread]) {display:none!important}
      [data-ctp-parent], [data-ctp-thread] {
        display:block!important; position:static!important; height:auto!important; min-height:0!important;
        max-height:none!important; max-width:none!important; width:auto!important;
        margin:0!important; padding:0!important; overflow:visible!important;
        transform:none!important; contain:none!important;
      }
      [data-ctp-thread], [data-ctp-thread] * {
        content-visibility:visible!important; print-color-adjust:exact; -webkit-print-color-adjust:exact;
        overflow-wrap:anywhere;
      }
      [data-ctp-thread] :is(${omitSelector},.sr-only,header,footer,button,[role=toolbar],[role=dialog],
        [role=menu],[role=navigation],[role=textbox],input,#chat-to-pdf-control,[data-testid*="actions"],
        [data-testid*="disclaimer"],[data-testid*="feedback"]) {display:none!important}
      [data-ctp-thread] :is(article,section,main,div,figure,pre,code) {
        max-height:none!important; height:auto!important; overflow:visible!important; contain:none!important;
        min-height:0!important; max-width:100%!important;
      }
      [data-ctp-thread] :is(img,svg,canvas,figure,tr) {
        max-width:100%!important; break-inside:avoid; page-break-inside:avoid
      }
      [data-ctp-thread] table {max-width:100%!important; break-inside:auto!important; page-break-inside:auto!important}
      [data-ctp-thread] thead {display:table-header-group!important}
      [data-ctp-thread] svg :is([marker-start],[marker-end],.arr,.flowchart-link,.connector) {
        fill:none!important; filter:none!important
      }
      [data-ctp-thread] svg marker {filter:none!important}
      [data-ctp-thread] :is(pre,pre code,pre span) {white-space:pre-wrap!important;word-break:break-word}
      [data-ctp-thread] :is(h1,h2,h3,h4,h5,h6) {break-after:avoid}
      [data-ctp-thread] :is(.sticky,.fixed,[data-scroll-anchor]) {position:static!important}
    }
  `)
  const reset = () => {
    clearTimeout(timer)
    window.removeEventListener('afterprint', reset)
    root.removeAttribute('data-ctp-thread')
    parents.forEach((el) => el.removeAttribute('data-ctp-parent'))
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet)
    cleanup = null
  }
  const timer = setTimeout(reset, 120000)
  cleanup = reset
  window.addEventListener('afterprint', reset, { once: true })
  root.setAttribute('data-ctp-thread', '')
  parents.forEach((el) => el.setAttribute('data-ctp-parent', ''))
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  setTimeout(() => {
    if (path !== location.pathname || !root.isConnected) return reset()
    try {
      window.print()
    } catch {
      reset()
    }
  }, 100)
  return true
}
