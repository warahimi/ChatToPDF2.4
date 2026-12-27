import { listTurns, turnSelector, countSpeakers, incompleteReason } from '../src/turns.js'
import { recoverReplies } from './visible.js'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const pageRoot = () => document.scrollingElement || document.documentElement
function scrollParent(turns) {
  const start = turns[0]?.node || document.querySelector(turnSelector) || document.querySelector('main')
  let candidate
  for (let el = start?.parentElement; el; el = el.parentElement) {
    if (el === document.body) break
    if (
      el.clientHeight > 0 &&
      /auto|scroll|overlay/.test(getComputedStyle(el).overflowY) &&
      (!turns.length || el.contains(turns.at(-1).node))
    ) {
      if (el.scrollHeight > el.clientHeight + 1) return el
      candidate = el
    }
  }
  return candidate && !maxY(pageRoot()) ? candidate : pageRoot()
}
const maxY = (el) => Math.max(0, el.scrollHeight - el.clientHeight)
const at = (el, top) => el.scrollTo({ top, behavior: 'instant' })
function visibleHeight(el) {
  return Math.max(1, el === pageRoot() ? innerHeight : el.clientHeight)
}
function documentY(node, scroll) {
  return (
    node.getBoundingClientRect().top +
    scroll.scrollTop -
    (scroll === pageRoot() ? 0 : scroll.getBoundingClientRect().top)
  )
}

// Merge overlapping windows by message/turn identifiers. DOM identity is a
// fallback. Deliberately never key only by text — identical follow-ups are valid.
function createLedger(copyTurn) {
  const rows = new Map(),
    order = []
  const unnamed = new WeakMap(),
    positions = new Map()
  let serial = 0,
    byteCount = 0
  const keyFor = (turn, scroll) => {
    if (turn.index !== null) return 'turn:' + turn.index + ':' + turn.role
    if (turn.id) return 'id:' + turn.role + ':' + turn.id
    const y = Math.round(documentY(turn.node, scroll))
    const previous = unnamed.get(turn.node)
    const content = turn.node.textContent.trim().slice(0, 90)
    if (previous && (previous.y === y || previous.content === content) && previous.role === turn.role)
      return previous.key
    const token = turn.role + ':' + y + ':' + content
    const key = positions.get(token) || 'node:' + ++serial
    positions.set(token, key)
    unnamed.set(turn.node, { key, y, content, role: turn.role })
    return key
  }
  function inOrder() {
    const result = order.map((key) => rows.get(key)).filter(Boolean)
    if (result.every((x) => x.index !== null)) result.sort((a, b) => a.index - b.index)
    return result
  }
  async function collect(turns, scroll, guard) {
    const seen = new Map()
    const snapshot = turns.map((turn) => {
      const base = keyFor(turn, scroll)
      const occurrence = seen.get(base) || 0
      seen.set(base, occurrence + 1)
      return { turn, key: base + ':' + occurrence }
    })
    let before = null
    // Insert predecessors before an existing neighbor, including batches that
    // ChatGPT prepends while loading older replies.
    for (let i = snapshot.length - 1; i >= 0; i--) {
      const key = snapshot[i].key
      if (!rows.has(key)) {
        const offset = before === null ? order.length : order.indexOf(before)
        order.splice(offset, 0, key)
        rows.set(key, null)
      }
      before = key
    }
    for (const { turn, key } of snapshot) {
      const { node, index, role } = turn,
        prior = rows.get(key)
      if (!node.isConnected) continue
      const parts = turn.parts || [node]
      const text = parts.map((el) => el.textContent.trim()).join('\n')
      const pictures = parts
        .flatMap((el) => (el.matches('img,canvas,svg') ? [el] : [...el.querySelectorAll('img,canvas,svg')]))
        .map(
          (img) => img.localName + ':' + (img.naturalWidth || 0) + ':' + (img.currentSrc || '').slice(0, 80),
        )
        .join('|')
      const stamp = text.length + ':' + text.slice(0, 90) + ':' + text.slice(-100) + ':' + pictures
      if (prior?.stamp === stamp) continue
      // While a window unmounts, a partially empty skeleton can replace a
      // complete answer. Preserve the fuller observation of that same turn.
      if (prior && prior.length > text.length && !prior.missing && !turn.recovered) continue
      const stats = { imageSize: byteCount - (prior?.imageSize || 0), missing: 0 }
      const original = stats.imageSize
      const item = await copyTurn(turn, stats)
      guard()
      if (!item.html.trim() || (!item.plain && !/<(?:img|svg|pre)\b/i.test(item.html))) continue
      byteCount = stats.imageSize
      rows.set(key, {
        index,
        stamp,
        length: text.length,
        role,
        item,
        recovered: !!turn.recovered,
        missing: stats.missing,
        imageSize: stats.imageSize - original,
      })
    }
  }
  return { inOrder, collect }
}

function coverage(records, expected) {
  const { users, answers } = countSpeakers(records)
  const incomplete = incompleteReason(records)
  if (incomplete) return { users, answers, reason: incomplete }
  const seen = new Set(records.map((row) => row.index).filter((n) => n !== null))
  if ([...expected].some((number) => !seen.has(number)))
    return { users, answers, reason: 'Some messages on this page have not loaded.' }
  const nums = [...seen].sort((a, b) => a - b)
  if (
    nums.length &&
    records.every((r) => r.index !== null) &&
    (nums[0] > 1 || nums.some((n, i) => i && n > nums[i - 1] + 1))
  ) {
    return { users, answers, reason: 'Some numbered turns are missing from the page.' }
  }
  return { users, answers, reason: '' }
}

export async function readHistory({ copyTurn, busy, progress, signal, initial }) {
  const start = Date.now()
  const guard = () => {
    if (signal.aborted) throw Error('cancelled')
    if (location.href !== initial) throw Error('changed')
    if (Date.now() - start > 110000) throw Error('limit')
    if (busy()) throw Error('streaming')
  }
  const wait = async (ms) => {
    await sleep(ms)
    guard()
  }
  let ledger = createLedger(copyTurn)
  // Let the first reply and any newly scrollable panel mount before selecting it.
  await sleep(310)
  if (signal.aborted) return { status: 'cancelled' }
  if (location.href !== initial) return { status: 'changed' }
  if (busy()) return { status: 'streaming' }
  const expected = new Set()
  let recovery = false
  const snapshot = () => {
    const matched = listTurns(document, { live: true, expected })
    return recovery ? recoverReplies(matched) : matched
  }
  let turns = snapshot()
  if (!turns.length) return { status: document.readyState === 'complete' ? 'unrecognized' : 'waiting' }
  const scroll = scrollParent(turns)
  const originalY = scroll.scrollTop
  const originalMax = maxY(scroll)
  const bottom = originalMax > 0 && originalMax - originalY < 3
  let moved = false
  async function collect() {
    guard()
    turns = snapshot()
    await ledger.collect(turns, scroll, guard)
    progress(countSpeakers(ledger.inOrder()))
  }
  try {
    guard()
    let steps = 0
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1) {
        // Rebuild from the start. A broad first-pass wrapper may have
        // included the answer in the user's bubble.
        recovery = true
        ledger = createLedger(copyTurn)
      }
      if (maxY(scroll) > 1) {
        moved = true
        // Older batches may be prepended, changing both scrollTop and height.
        for (let n = 0; n < 16; n++) {
          const size = scroll.scrollHeight
          at(scroll, 0)
          await wait(n === 0 ? 340 : 210)
          if (scroll.scrollTop < 2 && scroll.scrollHeight === size) break
        }
        if (scroll.scrollTop > 2)
          return { status: 'incomplete', reason: 'Could not reach the beginning of the conversation.' }
      }
      await collect()
      let stopped = 0
      // Each viewport overlaps its neighbors so virtualized rows can be
      // captured before the page removes them. Wait again at the end.
      while (true) {
        const from = scroll.scrollTop
        const max = maxY(scroll)
        if (max - from <= 2) {
          const prior = turns.map((t) => t.node.textContent.length).join(',')
          await wait(330)
          await collect()
          if (maxY(scroll) - scroll.scrollTop > 2) continue
          if (prior !== turns.map((t) => t.node.textContent.length).join(',') && stopped++ < 3) continue
          break
        }
        if (++steps > 1350) throw Error('limit')
        moved = true
        at(scroll, Math.min(max, from + Math.max(32, Math.floor(visibleHeight(scroll) * 0.76))))
        await wait(82)
        if (scroll.scrollTop > from + 1) stopped = 0
        else stopped++
        if (!scroll.isConnected || stopped > 3) throw Error('limit')
        await collect()
      }
      let records = ledger.inOrder(),
        summary = coverage(records, expected)
      // Slow first answers and diagram widgets can arrive after the question.
      if (summary.reason || records.some((r) => r.missing)) {
        await wait(pass ? 950 : 730)
        await collect()
        records = ledger.inOrder()
        summary = coverage(records, expected)
      }
      if (!summary.reason) {
        return {
          status: 'ok',
          messages: records.map((r) => r.item),
          recovered: records.some((r) => r.recovered),
          missing: records.reduce((sum, r) => sum + r.missing, 0),
          ...summary,
        }
      }
      if (pass === 1) {
        // A user may supply a missing reply by hand. Never pass a partial
        // conversation to the PDF renderer as a successful import.
        const partial =
          records[0]?.role === 'user' && incompleteReason(records) ? records.map((r) => r.item) : []
        return { status: 'incomplete', partial, ...summary }
      }
    }
  } catch (e) {
    if (e.message === 'limit')
      return { status: 'incomplete', reason: 'Could not verify the end of the conversation.' }
    if (['changed', 'streaming', 'cancelled'].includes(e.message)) return { status: e.message }
    throw e
  } finally {
    if (moved && scroll.isConnected && location.href === initial)
      at(scroll, bottom ? maxY(scroll) : originalY)
  }
}
