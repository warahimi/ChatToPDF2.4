// Access only ChatGPT. The worker exchanges tab numbers, never conversation text.
const site = 'https://chatgpt.com/'
const isChatGPT = (url) => typeof url === 'string' && url.startsWith(site)
function openPreview(hash = 'import') {
  return chrome.tabs.create({
    // Leave ChatGPT active until its lazy messages have been collected.
    active: !hash.startsWith('tab='),
    url: chrome.runtime.getURL('index.html') + '#' + hash,
  })
}

async function ensureButton(tab) {
  if (!Number.isInteger(tab?.id) || !isChatGPT(tab.url)) return null
  const ping = () => chrome.tabs.sendMessage(tab.id, { type: 'chat-to-pdf-status' }, { frameId: 0 })
  const status = await ping().catch(() => null)
  if (status?.ready) return status
  // Tabs open before installation and tabs with an invalidated script need a new listener.
  await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files: ['capture.js'] })
  return ping()
}

chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: site + '*' })
  await Promise.allSettled(
    tabs.filter((tab) => !tab.discarded && tab.status === 'complete').map(ensureButton),
  )
})

chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (
    request?.type !== 'open-conversation-preview' ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !isChatGPT(sender.url) ||
    !Number.isInteger(sender.tab?.id)
  )
    return
  openPreview('tab=' + sender.tab.id).then(
    () => reply(true),
    () => reply(false),
  )
  return true
})

// Clicking the toolbar action also grants a temporary activeTab permission when
// the user has configured Chrome to allow site access only on click.
chrome.action.onClicked.addListener(async (tab) => {
  if (!isChatGPT(tab?.url)) return openPreview()
  let status
  try {
    status = await ensureButton(tab)
  } catch {
    return openPreview('access')
  }
  if (!status?.ready) return openPreview('access')
  return openPreview(status.chat ? 'tab=' + tab.id : 'import')
})
