import { readHistory } from './history.js'
import { printOriginal } from './print.js'
import { omitSelector, turnSelector } from '../src/turns.js'
// Kept in the extension's isolated world. No scripts or authentication
// material are read from ChatGPT. Never attach in a child frame.
;(() => {
  if (window.top !== window || location.origin !== 'https://chatgpt.com') return
  if (globalThis.__chatToPdfV24) {
    globalThis.__chatToPdfV24.refresh()
    return
  }
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const onChat = () =>
    /\/(?:c|share)\/[^/]+/.test(location.pathname) ||
    !!document.querySelector(turnSelector + ',main article .markdown,[role=main] article .markdown')
  let jobInProgress = null
  function isBusy() {
    return !!document.querySelector(
      '[data-testid="stop-button"],[data-testid="stop-generation-button"],[data-is-streaming=true]',
    )
  }

  const hostId = 'chat-to-pdf-control'
  const label = 'Convert chat to PDF'
  const host = document.createElement('div')
  host.id = hostId
  host.dataset.chatToPdf = '2.4'
  // A fixed, independent control avoids hidden mobile headers, clipped Share
  // menus, and React swapping out the header while a reply streams.
  const shadow = host.attachShadow({ mode: 'closed' })
  const css = `:host{all:initial!important;display:block!important;position:fixed!important;top:74px!important;right:20px!important;z-index:2147483600!important;width:max-content!important;height:auto!important;pointer-events:auto!important;direction:ltr!important}
    :host([hidden]){display:none!important}
    button{box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:22px;background:#087e69;color:white;border:1px solid #05614f;box-shadow:0 2px 8px #082d282b,0 0 0 2px #ffffffd6;white-space:nowrap;padding:10px 16px;cursor:pointer;font:600 13px/18px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
    button:hover{background:#056652}button:focus-visible{outline:3px solid #72d9c5;outline-offset:3px}
    button:disabled{opacity:.86;cursor:wait}
    @media(max-width:970px){:host{top:auto!important;right:14px!important;bottom:116px!important}button{padding:8px 12px;font-size:12px}}
    @media print{:host{display:none!important}}`
  const style = new CSSStyleSheet()
  style.replaceSync(css)
  shadow.adoptedStyleSheets = [style]
  const button = document.createElement('button')
  button.type = 'button'
  button.title = label
  button.setAttribute('aria-label', label)
  const ns = 'http://www.w3.org/2000/svg'
  const icon = document.createElementNS(ns, 'svg')
  for (const [k, v] of Object.entries({
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.9,
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
  }))
    icon.setAttribute(k, v)
  const path = document.createElementNS(ns, 'path')
  path.setAttribute(
    'd',
    'M13 2H5a1 1 0 0 0-1 1v18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9l-7-7Zm0 0v7h7m-8 2v7m-3-3 3 3 3-3',
  )
  icon.append(path)
  const span = document.createElement('span')
  span.textContent = label
  button.append(icon, span)
  button.addEventListener('click', async (event) => {
    if (!event.isTrusted) return
    if (jobInProgress) {
      jobInProgress.controller.abort()
      span.textContent = 'Stopping…'
      return
    }
    if (button.disabled) return
    button.disabled = true
    span.textContent = 'Opening preview…'
    try {
      if (!(await chrome.runtime.sendMessage({ type: 'open-conversation-preview' }))) throw Error()
    } catch {
      span.textContent = 'Refresh this tab to retry'
    }
    await delay(1600)
    if (!jobInProgress) {
      button.disabled = false
      span.textContent = label
    }
  })
  shadow.append(button)
  let job
  function place() {
    if (!chrome.runtime?.id) {
      host.remove()
      observer.disconnect()
      window.removeEventListener('popstate', schedule)
      window.navigation?.removeEventListener('currententrychange', schedule)
      return
    }
    if (!document.body) return
    if (!host.isConnected) {
      const old = document.getElementById(hostId)
      // An extension update leaves behind a host from the deleted execution context.
      if (old && old !== host && (old.dataset.chatToPdf || !old.childNodes.length)) old.remove()
      document.body.append(host)
    }
    host.hidden = !onChat()
  }
  function schedule() {
    if (job) return
    job = setTimeout(() => {
      job = null
      place()
    }, 150)
  }
  const observer = new MutationObserver(schedule)
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-turn', 'data-message-author-role', 'data-testid'],
  })
  window.addEventListener('popstate', schedule)
  window.navigation?.addEventListener('currententrychange', schedule)
  globalThis.__chatToPdfV24 = { refresh: place }
  place()

  // Images are copied only from already-loaded pixels. A cross-origin or
  // protected surface stays private and is reported explicitly in the preview.
  async function localImage(node) {
    if (node.localName === 'img') {
      if (node.currentSrc?.startsWith('data:image/') && !node.currentSrc.includes('svg'))
        return node.currentSrc
      if (!node.complete || !node.naturalWidth)
        await Promise.race([node.decode().catch(() => {}), delay(2200)])
    }
    const w = node.naturalWidth || node.width,
      h = node.naturalHeight || node.height
    if (!w || !h) return ''
    const scale = Math.min(1, 2200 / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')
    ctx.drawImage(node, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL(node.localName === 'canvas' || w * h < 600000 ? 'image/png' : 'image/jpeg', 0.94)
  }

  // Preserve class-driven colors on charts. Raw currentColor drawings get
  // the document text color during rendering, even in ChatGPT dark mode.
  function copySvg(source, copy) {
    const vb = source.viewBox?.baseVal
    const box = source.getBoundingClientRect()
    if (
      source.closest('nav,.katex,.lucide,[data-icon]') ||
      (!source.querySelector('text,foreignObject') && Math.max(vb?.width || 0, box.width) < 58)
    ) {
      copy.remove()
      return
    }
    if (!vb?.width && box.width > 0 && box.height > 0)
      copy.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
    if (
      source.querySelector(
        '[class], [style*="var("], [marker-start], [marker-end], [stroke*="var("], [fill*="var("]',
      )
    ) {
      const all = source.querySelectorAll('path,text,rect,g,line,ellipse,circle,tspan,polyline,polygon')
      const dest = copy.querySelectorAll('path,text,rect,g,line,ellipse,circle,tspan,polyline,polygon')
      for (let i = 0; i < Math.min(all.length, 8000); i++) {
        const a = all[i],
          b = dest[i],
          s = getComputedStyle(a)
        if (!b) continue
        for (const key of [
          'fill',
          'stroke',
          'stroke-width',
          'stroke-dasharray',
          'font-size',
          'font-weight',
          'text-anchor',
          'opacity',
          'marker-end',
          'marker-start',
        ]) {
          let v = s.getPropertyValue(key).trim()
          // A stylesheet may be the only thing keeping an edge unfilled.
          // Losing that value turns the default SVG fill black on export.
          if (key === 'fill' && v === 'none') {
            b.setAttribute('fill', 'none')
            b.style.removeProperty('fill')
            continue
          }
          if (b.hasAttribute(key) && !b.getAttribute(key).includes('var(')) continue
          if (!v || v === 'normal' || v === 'none' || v.includes('://')) continue
          if (
            key === 'fill' &&
            ['text', 'tspan'].includes(a.localName) &&
            /^rgb\(2[3-5]\d, 2[3-5]\d, 2[3-5]\d\)$/.test(v)
          )
            v = '#263445'
          if (b.style.getPropertyValue(key).includes('var(')) b.style.removeProperty(key)
          b.setAttribute(key, v)
        }
      }
    }
  }

  async function copyTurn({ node, role, parts }, stats) {
    if (!parts) return copyBlock(node, role, stats)
    const html = [],
      plain = []
    for (const part of parts) {
      const item = await copyBlock(part, role, stats, true)
      if (item.html.trim()) html.push(item.html)
      if (item.plain) plain.push(item.plain)
    }
    return { role, html: html.join('\n'), plain: plain.join('\n\n') }
  }
  async function copyBlock(node, role, stats, outer = false) {
    const copy = outer ? document.createElement('div') : node.cloneNode(true)
    if (outer) copy.append(node.cloneNode(true))
    // Mark visually hidden branches in the detached copy, without removing
    // SVG definitions or the MathML annotation that provides formula source.
    const descendants = outer ? [node, ...node.querySelectorAll('*')] : node.querySelectorAll('*')
    const equivalents = copy.querySelectorAll('*')
    const ignore = []
    for (let i = 0; i < descendants.length; i++) {
      const child = descendants[i]
      if (child.closest('svg,.katex,pre,code')) continue
      if (
        child.matches(omitSelector) ||
        child.matches('.sr-only,.author,[data-testid*="turn-actions"],[data-testid*="message-actions"]') ||
        (child.matches('[style],[data-message-author-role],.hidden') &&
          getComputedStyle(child).display === 'none')
      )
        ignore.push(equivalents[i])
    }
    const originals =
      outer && node.matches('svg,img,canvas,iframe')
        ? [node, ...node.querySelectorAll('svg,img,canvas,iframe')]
        : node.querySelectorAll('svg,img,canvas,iframe')
    const clones = copy.querySelectorAll('svg,img,canvas,iframe')
    for (const element of ignore) element.remove()
    for (let i = 0; i < originals.length; i++) {
      const a = originals[i],
        b = clones[i]
      if (!copy.contains(b) || a.parentElement?.closest('svg')) continue
      if (a.localName === 'svg') {
        copySvg(a, b)
        continue
      }
      if (
        a.closest('nav,.sr-only') ||
        (a.localName === 'img' && a.naturalWidth > 0 && a.naturalWidth < 40 && a.naturalHeight < 40)
      ) {
        b.remove()
        continue
      }
      const alt = (a.getAttribute('alt') || a.title || 'Image').slice(0, 140)
      if (a.localName === 'img' && /^data:image\/svg\+xml[;,]/i.test(a.currentSrc || a.src)) {
        b.setAttribute('src', a.currentSrc || a.src)
        b.removeAttribute('srcset')
        continue
      }
      const data = a.localName === 'iframe' ? '' : await localImage(a).catch(() => '')
      if (!data || data.length + stats.imageSize > 26000000) {
        stats.missing++
        b.replaceWith(document.createTextNode('[Figure unavailable · ' + alt + ']'))
      } else {
        stats.imageSize += data.length
        const img = document.createElement('img')
        img.setAttribute('src', data)
        img.setAttribute('alt', alt)
        b.replaceWith(img)
      }
    }
    for (const el of copy.querySelectorAll(
      'script,link,form,nav,noscript,template,textarea,.sr-only,[contenteditable=true],[hidden],[inert],[data-testid*="copy-turn"],[data-testid*="good-response"],[data-testid*="bad-response"]',
    ))
      el.remove()
    for (const el of copy.querySelectorAll('button,[role=button]')) {
      if (el.querySelector('img,pre,table,svg')) el.replaceWith(...el.childNodes)
      else el.remove()
    }
    for (const pre of copy.querySelectorAll('pre')) {
      const info = pre.querySelector('code')?.className || ''
      const header =
        pre.querySelector('[data-language]')?.dataset.language ||
        pre.querySelector('div')?.firstElementChild?.textContent?.trim()
      if (!info.includes('language-') && header && /^[a-z0-9+#.-]{1,25}$/i.test(header))
        pre.setAttribute('data-language', header.toLowerCase())
    }
    if (role === 'user') {
      const wrapper = copy.matches('.whitespace-pre-wrap') ? copy : copy.querySelector('.whitespace-pre-wrap')
      if (wrapper && !wrapper.querySelector('pre,img,svg')) {
        const chunks = wrapper.textContent.split('\n')
        wrapper.replaceChildren()
        chunks.forEach((item, i) => {
          if (i) wrapper.append(document.createElement('br'))
          wrapper.append(document.createTextNode(item))
        })
      }
    }
    // A plain copy is retained only for HTML conversion failures. It comes
    // from the same pruned content, never from forms, sidebars or hidden UI.
    for (const item of copy.querySelectorAll('script,style,link,template'))
      if (!item.closest('svg')) item.remove()
    const plain = copy.textContent.trim()
    return { role, html: copy.innerHTML, plain }
  }
  async function capture(request) {
    if (request.path && location.pathname.replace(/\/$/, '') !== request.path) return { status: 'waiting' }
    if (isBusy()) return { status: 'streaming' }
    if (jobInProgress) return { status: 'waiting' }
    const controller = new AbortController()
    jobInProgress = { id: request.id, controller }
    button.disabled = false
    button.title = 'Stop reading this conversation'
    button.setAttribute('aria-label', button.title)
    span.textContent = 'Reading conversation…'
    const initial = location.href
    const progress = ({ users, answers }) => {
      span.textContent = 'Reading ' + (users + answers) + ' messages · Stop'
    }
    try {
      const result = await readHistory({
        copyTurn,
        busy: isBusy,
        progress,
        signal: controller.signal,
        initial,
      })
      if (location.href !== initial) return { status: 'changed' }
      const title = document.title
        .replace(/\s*[-|–]\s*ChatGPT$/i, '')
        .replace(/^ChatGPT\s*[-|–]\s*/i, '')
        .trim()
      return { ...result, title, path: location.pathname }
    } finally {
      jobInProgress = null
      button.disabled = false
      span.textContent = button.title = label
      button.setAttribute('aria-label', label)
    }
  }
  chrome.runtime.onMessage.addListener((request, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return
    if (request.type === 'chat-to-pdf-status') {
      place()
      reply({ ready: host.isConnected, chat: onChat() })
      return
    }
    if (sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('index.html')) return
    if (request.type === 'print-original') {
      reply(!jobInProgress && !isBusy() && printOriginal(request.path))
      return
    }
    if (request.type === 'stop-capture') {
      if (jobInProgress && request.id === jobInProgress.id) jobInProgress.controller.abort()
      reply(true)
      return
    }
    if (request.type !== 'capture-conversation') return
    capture(request).then(reply, () => reply({ status: 'error' }))
    return true
  })
})()
