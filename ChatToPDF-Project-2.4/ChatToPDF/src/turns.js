// Shared by the page reader and the HTML clipboard importer. Match each
// message independently, so a tagged prompt never masks an untagged answer.
export const turnSelector = [
  '[data-testid^="conversation-turn-"]',
  '[data-turn-id]',
  '[data-turn="user"]',
  '[data-turn="assistant"]',
  '[data-author="user"]',
  '[data-author="assistant"]',
  '[data-role="user"]',
  '[data-role="assistant"]',
  '[data-speaker="user"]',
  '[data-speaker="assistant"]',
  '[data-author-role="user"]',
  '[data-author-role="assistant"]',
  '[data-message-author-role="model"]',
  '[data-testid="user-message"]',
  '[data-testid="assistant-message"]',
  '[data-message-author-role="user"]',
  '[data-message-author-role="assistant"]',
  '.message:has(.author)',
].join(',')
const userText = '.whitespace-pre-wrap,.user-message-bubble-color,[data-testid="user-message-text"]'
const replyText =
  '.markdown,.markdown-body,.prose,[data-message-model-slug],[data-testid="assistant-message-content"]'
const fragment = userText + ',' + replyText
const labels = '.sr-only,.author,h5,h6,[role="heading"]'
const containers = 'article,[role=article],section:has(> .sr-only),section:has(> h5),section:has(> h6)'
const scope =
  'main,[role="main"],#thread,[data-testid="conversation-panel"],[data-testid="conversation-thread"]'
export const omitSelector = [
  'aside',
  'nav',
  'form',
  'dialog',
  'textarea',
  'script',
  'template',
  'noscript',
  '[inert]',
  '[hidden]',
  '[aria-hidden="true"]',
  '[contenteditable=true]',
  '#prompt-textarea',
  '[data-testid*="sidebar"]',
  '[data-testid*="composer"]',
  '[data-message-author-role="system"]',
  '[data-message-author-role="developer"]',
  '[data-message-author-role="tool"]',
  '[data-testid*="thinking"]',
  '[data-testid*="reasoning"]',
  '[data-message-channel="analysis"]',
  '[data-message-channel="commentary"]',
].join(',')

const directRole = (node) => {
  const tag =
    node.dataset.messageAuthorRole ||
    node.dataset.authorRole ||
    node.dataset.turn ||
    node.dataset.author ||
    node.dataset.speaker ||
    node.dataset.role ||
    node.dataset.testid ||
    ''
  if (/^(?:user|you|user-message)$/i.test(tag)) return 'user'
  if (/^(?:assistant|chatgpt|assistant-message|model)$/i.test(tag)) return 'assistant'
  return null
}
function labelRole(label) {
  const value = (label || '').trim()
  if (/^(?:you|user)(?: said)?[\s:：]*$/i.test(value)) return 'user'
  if (/^(?:chatgpt|assistant)(?: said)?[\s:：]*$/i.test(value)) return 'assistant'
  return null
}

export function turnNumber(node) {
  const source = node.closest('[data-testid^="conversation-turn-"]') || node
  const index = source.dataset.testid?.match(/^conversation-turn-(\d+)$/)?.[1]
  return index === undefined ? null : Number(index)
}

// Visibility is about the selected branch. Off-screen, display:contents and
// content-visibility:auto messages are still eligible for collection.
export function listTurns(root, { live = false, expected } = {}) {
  const found = []
  const ignored = new WeakMap()
  const skip = (node) => {
    if (!node || node === root || node.nodeType !== 1) return false
    if (ignored.has(node)) return ignored.get(node)
    let hidden = node.matches(omitSelector) || skip(node.parentElement)
    if (!hidden && live) {
      const style = getComputedStyle(node)
      hidden =
        style.display === 'none' || style.visibility === 'hidden' || style.contentVisibility === 'hidden'
    }
    ignored.set(node, hidden)
    return hidden
  }
  const selector = turnSelector + ',' + containers + ',' + fragment
  let chosen = null
  for (const node of root.querySelectorAll(selector)) {
    if (chosen?.contains(node) || node.closest('pre,code,svg,button,[role=button],.katex') || skip(node))
      continue
    const explicit = node.matches(turnSelector)
    if (!explicit && live && !node.closest(scope)) continue
    if (expected && node.dataset.testid?.startsWith('conversation-turn-')) {
      const number = turnNumber(node)
      if (number !== null) expected.add(number)
    }
    let role = directRole(node)
    const isFragment = node.matches(fragment)
    // An outer article can wrap a prompt plus an untagged Markdown answer.
    // Keep scanning inside it if the two speaker blocks are independent.
    if (!explicit && !isFragment) {
      const question = node.querySelector('[data-message-author-role="user"],[data-turn="user"],' + userText)
      const answer = node.querySelector(replyText)
      if (question && answer && !question.contains(answer) && !answer.contains(question)) continue
    }
    if (explicit || !isFragment) {
      // Keep the outer, single-speaker turn including all rich text siblings.
      // A wrapper containing a whole dialogue is never one message.
      const inner = [...node.querySelectorAll(turnSelector)].filter((el) => !skip(el))
      const speakers = new Set(inner.map(directRole).filter(Boolean))
      if (role) speakers.add(role)
      if (speakers.size > 1) continue
      const questions = inner.filter((el) => directRole(el) === 'user')
      if (questions.some((el) => !questions[0].contains(el))) continue
      const numbered = inner.filter(
        (el) => el.hasAttribute('data-turn-id') || el.dataset.testid?.startsWith('conversation-turn-'),
      )
      if (numbered.some((el, i) => i && !numbered[0].contains(el))) continue
      role ||=
        labelRole(node.getAttribute('aria-label')) || labelRole(node.querySelector(labels)?.textContent)
      role ||= [...speakers][0]
      if (!role && node.querySelector(replyText)) role = 'assistant'
      if (!role && node.querySelector(userText)) role = 'user'
    }
    if (!role && node.matches(replyText)) role = 'assistant'
    if (!role && node.matches(userText)) role = 'user'
    if (!role) continue
    if (!node.textContent.trim() && !node.querySelector('svg,img,canvas,iframe,pre')) continue
    const id =
      node.getAttribute('data-turn-id') ||
      node.getAttribute('data-message-id') ||
      node.querySelector('[data-message-id]')?.getAttribute('data-message-id') ||
      ''
    found.push({ node, role, index: turnNumber(node), id, fragment: !explicit && isFragment })
    chosen = node
  }
  return found
}

export function countSpeakers(messages) {
  let users = 0,
    answers = 0
  for (const item of messages) {
    if (item.role === 'user') users++
    if (item.role === 'assistant') answers++
  }
  return { users, answers }
}

export function incompleteReason(messages) {
  const { users, answers } = countSpeakers(messages)
  if (!answers) return 'No ChatGPT reply was found.'
  if (!users || messages[0]?.role !== 'user') return 'The beginning of the conversation is missing.'
  if (messages.at(-1).role === 'user') return 'The latest question has no captured reply.'
  if (messages.some((m, i) => m.role === 'user' && messages[i + 1]?.role === 'user'))
    return 'A question is missing its reply.'
  return ''
}
