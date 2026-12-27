import { incompleteReason, countSpeakers } from './turns.js'
import { fromHTML } from './imports'
import { guessTitle } from './conversation'

export const inExtension =
  !!globalThis.chrome?.runtime?.id &&
  !!globalThis.chrome?.tabs?.sendMessage &&
  chrome.runtime.getURL('index.html') === location.href.split(/[?#]/)[0]

export const accessHelp =
  'In Chrome, open Extensions → Manage extensions → ChatToPDF → Details. Under Site access, allow chatgpt.com. Reload the chat, then click ChatToPDF in the Chrome toolbar.'

// Check the button without asking for or copying the conversation.
export async function checkConnection() {
  if (!inExtension) return null
  const scope = 'https://chatgpt.com/*'
  const allow = await chrome.permissions.contains({ origins: [scope] })
  const tabs = await chrome.tabs.query({ url: scope })
  const states = await Promise.all(
    tabs
      .filter((t) => !t.discarded)
      .map((t) =>
        chrome.tabs.sendMessage(t.id, { type: 'chat-to-pdf-status' }, { frameId: 0 }).catch(() => null),
      ),
  )
  if (states.some((s) => s?.ready && s?.chat))
    return { ok: true, text: 'Connected to an open ChatGPT conversation.' }
  if (!allow) return { ok: false, text: accessHelp }
  if (tabs.length && !states.some((s) => s?.ready))
    return { ok: false, text: 'Reload your ChatGPT tab, then click the ChatToPDF icon in Chrome.' }
  return { ok: true, text: 'Site access is enabled. Open a ChatGPT conversation to see the button.' }
}

export function chatUrl(input) {
  try {
    const url = new URL(input.trim())
    if (url.origin !== 'https://chatgpt.com' || url.username || url.password) return null
    const path = url.pathname.replace(/\/$/, '')
    if (!/^\/(?:g\/[A-Za-z0-9_-]+\/)?(?:c|share)\/[A-Za-z0-9_-]+$/.test(path)) return null
    return url.origin + path
  } catch {
    return null
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function untilReady(tabId, path, onStatus, signal, id) {
  let streaming = false,
    attempts = 0,
    missing = 0
  const end = Date.now() + 60000
  while (Date.now() < end) {
    signal.throwIfAborted()
    let response
    try {
      response = await chrome.tabs.sendMessage(
        tabId,
        { type: 'capture-conversation', path, id },
        { frameId: 0 },
      )
    } catch {
      // A link may still be loading or waiting for the user to sign in.
      const tab = await chrome.tabs.get(tabId).catch(() => null)
      if (!tab) throw new Error('The conversation tab was closed. Reopen it and click Convert chat to PDF.')
      if (tab.status === 'complete' && ++attempts >= 3) {
        if (!tab.url || tab.url.startsWith('https://chatgpt.com/')) {
          if (attempts > 4 || !tab.url) throw new Error(accessHelp)
          try {
            await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ['capture.js'] })
          } catch {
            throw new Error(accessHelp)
          }
        }
      }
    }
    if (response?.status === 'unrecognized') {
      if (++missing >= 12)
        throw new Error(
          'The button is connected, but no messages are visible. Open the full conversation, finish signing in or use Paste chat.',
        )
    } else missing = 0
    if (response?.status === 'cancelled')
      throw new Error('Reading stopped. Retry to collect all questions and replies.')
    if (response?.status === 'incomplete') return response
    if (response?.status === 'ok') return response
    if (response?.status === 'changed')
      throw new Error('The conversation changed. Run Convert chat to PDF again.')
    if (response?.status === 'error')
      throw new Error('Could not read the page. Open the full conversation or paste your chat here.')
    streaming = response?.status === 'streaming'
    onStatus(streaming ? 'Waiting for the reply to finish…' : 'Waiting for the chat to load…')
    await wait(850)
  }
  throw new Error(
    streaming
      ? 'The reply is still being written. Try again after it finishes.'
      : 'No conversation was available. Check that you are signed in and can see the messages, then click Convert chat to PDF again.',
  )
}

function incompleteMessage({ reason, users = 0, answers = 0 }) {
  const tally = users || answers ? ' Found ' + users + ' from you and ' + answers + ' from ChatGPT.' : ''
  return (reason || 'Part of the conversation is missing.') + tally
}

export async function printOriginalChat({ tabId, path }) {
  const failed =
    'The source tab changed or closed. Open the original chat and click Convert chat to PDF again.'
  try {
    const tab = await chrome.tabs.get(tabId)
    if (
      !tab ||
      !path ||
      (tab.url && (new URL(tab.url).origin !== 'https://chatgpt.com' || new URL(tab.url).pathname !== path))
    )
      throw Error()
    await chrome.tabs.update(tabId, { active: true })
    const opened = await chrome.tabs.sendMessage(tabId, { type: 'print-original', path }, { frameId: 0 })
    if (!opened) throw Error()
  } catch {
    throw new Error(failed)
  }
}

export async function importFromBrowser({ sourceId, url }, onStatus, signal) {
  if (!inExtension) throw new Error('Open the conversation in Chrome and use the ChatToPDF extension.')
  const previewTab = await chrome.tabs.getCurrent()
  let id = sourceId
  const urlToOpen = url ? chatUrl(url) : ''
  if (url && !urlToOpen) throw new Error('Enter a ChatGPT conversation or shared chat link.')
  if (urlToOpen) {
    const tab = await chrome.tabs.create({ url: urlToOpen, active: true })
    id = tab.id
  }
  if (!Number.isInteger(id) || id <= 0) throw new Error('Open the conversation and use Convert chat to PDF.')
  let captured
  const token = crypto.randomUUID()
  const stop = () =>
    chrome.tabs.sendMessage(id, { type: 'stop-capture', id: token }, { frameId: 0 }).catch(() => {})
  signal.addEventListener('abort', stop, { once: true })
  window.addEventListener('pagehide', stop, { once: true })
  try {
    captured = await untilReady(id, urlToOpen ? new URL(urlToOpen).pathname : '', onStatus, signal, token)
  } finally {
    signal.removeEventListener('abort', stop)
    window.removeEventListener('pagehide', stop)
    // Keep the source visible while it loads history. Don't steal focus if
    // the user has subsequently switched to an unrelated tab.
    if (previewTab && !signal.aborted) {
      const current = await chrome.tabs.get(id).catch(() => null)
      if (current?.active) await chrome.tabs.update(previewTab.id, { active: true }).catch(() => {})
    }
  }
  signal.throwIfAborted()
  onStatus('Formatting your conversation…')
  const messages = []
  let usedPlain = false
  const partial = captured.status === 'incomplete'
  for (const item of (partial ? captured.partial : captured.messages) || []) {
    if (!['user', 'assistant'].includes(item.role)) continue
    let text = ''
    try {
      text = fromHTML(item.html, '', true).trim()
    } catch {
      /* Keep the visible plain text if HTML conversion failed. */
    }
    if (!text && item.plain?.trim()) {
      text = item.plain.trim()
      usedPlain = true
    }
    if (!text) throw new Error(incompleteMessage({ reason: 'A message was unreadable.' }))
    messages.push({ role: item.role, text })
  }
  const title =
    captured.title && captured.title !== 'ChatGPT' ? captured.title : guessTitle(messages[0]?.text || '')
  if (partial) {
    const error = new Error(incompleteMessage(captured))
    error.recovery = { tabId: id, path: captured.path, title, messages }
    throw error
  }
  const reason = incompleteReason(messages)
  if (reason) throw new Error(incompleteMessage({ ...countSpeakers(messages), reason }))
  const warnings = []
  if (captured.recovered)
    warnings.push(
      'Some replies were read from the page layout. Check both speakers and the last answer before downloading.',
    )
  if (captured.missing)
    warnings.push(
      'Some figures were unavailable to this browser. Use Edit chat → Add image for any missing figures.',
    )
  if (usedPlain)
    warnings.push('Part of the chat was recovered as plain text. Check formatting before saving.')
  return { title, messages, live: true, warnings, source: { tabId: id, path: captured.path } }
}
