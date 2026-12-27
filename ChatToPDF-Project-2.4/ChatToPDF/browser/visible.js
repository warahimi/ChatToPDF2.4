import { omitSelector, turnNumber } from '../src/turns.js'

// A second pass over rendered content. The answer need not have a role,
// a Markdown class, a message id or an English accessibility label.
const threadSelector =
  '#thread,[data-testid="conversation-panel"],[data-testid="conversation-thread"],[role=log],main,[role=main]'
export function threadFor(anchor) {
  return anchor?.closest(threadSelector) || null
}

const promptSelector =
  '[data-message-author-role=user],[data-testid=user-message],[data-author-role=user],[data-speaker=user],[data-role=user]'
const ui = [
  omitSelector,
  '.sr-only',
  '.author',
  'button',
  '[role=button]',
  '[role=toolbar]',
  '[role=menu]',
  '[role=dialog]',
  '[role=navigation]',
  '[role=tooltip]',
  '[role=alert]',
  '[role=status]',
  '[aria-live=assertive]',
  'header',
  'footer',
  'style',
  'link',
  'iframe',
  'summary',
  'details:not([open])',
  'input',
  'select',
  '[role=textbox]',
  '[data-testid*="actions"]',
  '[data-testid*="suggestion"]',
  '[data-testid*="disclaimer"]',
  '[data-testid*="feedback"]',
  '[data-testid*="follow-up"]',
  '[data-testid*="file-upload"]',
  '[data-testid*="model-switcher"]',
  '#chat-to-pdf-control',
  '[data-message-author-role="user"]',
  '[data-author="user"]',
  '[data-speaker="user"]',
].join(',')
const block = 'h1,h2,h3,h4,h5,h6,p,ul,ol,pre,table,blockquote,figure,svg,canvas,img,.cm-editor,.katex-display'
const chromeText =
  /^(?:chatgpt can make mistakes|check important info|chatgpt may make mistakes|is this conversation helpful|something went wrong|there was an error|an error occurred|error in message stream|regenerate response|you.ve reached .{0,30}limit|thinking(?:…|\.{3}|$)|thought for \d|generating(?:…|\.{3}|$)|stop generating|ask anything|retry$|see more$|copy(?: code)?$|edit message$|chatgpt(?: said)?\s*[:：]?$|you said\s*[:：]?$)/i
function visible(node) {
  if (node.matches(ui)) return false
  const style = getComputedStyle(node)
  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    style.contentVisibility !== 'hidden' &&
    style.opacity !== '0' &&
    style.position !== 'fixed'
  )
}
function substantive(node) {
  const text = node.textContent.trim()
  if (text && !chromeText.test(text) && !/^(?:[.…\s]+|\d+\s*\/\s*\d+)$/.test(text)) return true
  return node.matches('img,canvas') || !!node.querySelector('img,canvas,svg text,svg foreignObject')
}
function nodesAfter(anchor, boundary, root) {
  const parts = []
  let reachedEnd = false
  const visit = (el) => {
    if (reachedEnd) return
    if (
      el === boundary ||
      el.matches('#prompt-textarea,[data-testid="composer"],[data-testid="composer-footer"]')
    ) {
      reachedEnd = true
      return
    }
    if (!visible(el)) return
    const containsEnd = boundary && el.contains(boundary)
    // Only rendered, open components are traversed. Ignore embedded documents.
    if (el.shadowRoot && !containsEnd) {
      for (const child of el.shadowRoot.children) visit(child)
      return
    }
    if (el.localName === 'slot' && el.assignedElements().length) {
      for (const child of el.assignedElements()) visit(child)
      return
    }
    const rich = el.matches(block)
    const textLeaf =
      !rich &&
      el.matches('div,article,section,span,li,[dir=auto],[role=paragraph],code') &&
      (!el.childElementCount ||
        ([...el.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) &&
          !el.querySelector('div,section,article,p,pre,table,ul,ol,button,form,nav,aside')))
    if (!containsEnd && (rich || textLeaf)) {
      const box = el.getBoundingClientRect()
      if (
        ((box.height > 1 && box.width > 1) || getComputedStyle(el).display === 'contents') &&
        substantive(el)
      )
        parts.push(el)
      return
    }
    for (const child of el.children) {
      visit(child)
      if (reachedEnd) break
    }
  }
  for (let start = anchor; start && start !== root && !reachedEnd; start = start.parentElement) {
    for (let el = start.nextElementSibling; el && !reachedEnd; el = el.nextElementSibling) visit(el)
  }
  return parts
}

// An empty answer marker sometimes contains only the Copy toolbar. In
// that case the real response may have been rendered in a sibling element.
function hasBody(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE)
        return node.data.trim() && !chromeText.test(node.data.trim())
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP
      if (node.matches(ui)) return NodeFilter.FILTER_REJECT
      if (node.matches('img,canvas,pre,svg:has(text),svg:has(foreignObject)')) return NodeFilter.FILTER_ACCEPT
      return NodeFilter.FILTER_SKIP
    },
  })
  return !!walker.nextNode()
}

export function recoverReplies(matched) {
  const turns = matched.filter((t) => t.role !== 'assistant' || hasBody(t.node))
  const result = []
  for (const [i, turn] of turns.entries()) {
    const next = turns[i + 1]
    if (turn.role !== 'user' || next?.role === 'assistant') {
      result.push(turn)
      continue
    }
    const scope = threadFor(turn.node)
    if (!scope) {
      result.push(turn)
      continue
    }
    // In some layouts the same parent holds the bubble AND the whole answer.
    // Start just past the specific user node and stop at the next question.
    const anchor = turn.node.matches(promptSelector)
      ? turn.node
      : turn.node.querySelector(promptSelector) ||
        turn.node.querySelector('.user-message-bubble-color,[data-testid=user-message-text]') ||
        turn.node
    let parts = nodesAfter(anchor, next?.node, scope)
    const main = turn.node.closest('main,[role=main]')
    if (!parts.length && main && main !== scope && main.contains(scope))
      parts = nodesAfter(scope, next?.node, main)
    if (!parts.length) {
      result.push(turn)
      continue
    }
    const inside = parts.some(
      (el) => turn.node.contains(el) || turn.node.contains(el.getRootNode().host || null),
    )
    result.push(inside ? { ...turn, node: anchor, recovered: true } : turn)
    result.push({
      role: 'assistant',
      node: parts[0],
      parts,
      recovered: true,
      index: turnNumber(parts[0]),
      id: turn.id ? 'reply-to-' + turn.id : '',
    })
  }
  return result
}
