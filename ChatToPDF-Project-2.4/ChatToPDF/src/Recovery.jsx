import { useRef, useState } from 'react'
import { ClipboardPaste, Printer, FileUp, RotateCw, ShieldCheck, ChevronRight } from 'lucide-react'
import { clipboardChat } from './imports'
import { InlineImages } from './images'
import { parseChat } from './conversation'
import { printOriginalChat } from './live'
import { incompleteReason } from './turns'

// Keep recovered text in this dialog only. The renderer gets a new chat after
// the last empty reply has been filled, never an incomplete intermediate edit.
export default function Recovery({ data, reason, apply, retry, change, close }) {
  const [step, setStep] = useState(-1)
  const [values, setValues] = useState({})
  const [warning, setWarning] = useState('')
  const [images] = useState(() => new InlineImages())
  const field = useRef()
  const missing = data.messages.flatMap((m, i) =>
    m.role === 'user' && data.messages[i + 1]?.role !== 'assistant' ? [i] : [],
  )
  const position = missing[step]
  const value = values[position] || ''
  function edit(text) {
    setValues((prev) => ({ ...prev, [position]: text }))
    setWarning('')
  }
  function paste(event) {
    if (!event.clipboardData.getData('text/html')) return
    try {
      const rich = images.compact(clipboardChat(event.clipboardData))
      if (!rich.trim()) return
      const el = field.current
      event.preventDefault()
      const offset = el.selectionStart + rich.length
      edit(value.slice(0, el.selectionStart) + rich + value.slice(el.selectionEnd))
      requestAnimationFrame(() => field.current?.setSelectionRange(offset, offset))
    } catch {
      /* Let Chrome paste the plain text. */
    }
  }
  function next() {
    if (!value.trim()) return
    const parsed = parseChat(value)
    if (parsed.length !== 1 || parsed[0].role !== 'assistant') {
      setWarning(
        'Paste only the answer to the question above. For a full conversation, go back and choose Paste chat.',
      )
      return
    }
    if (step + 1 < missing.length) {
      setStep(step + 1)
      setWarning('')
      return
    }
    const messages = data.messages.flatMap((m, i) => {
      if (!values[i]) return [m]
      return [m, { role: 'assistant', text: images.expand(parseChat(values[i])[0].text) }]
    })
    if (incompleteReason(messages))
      return setWarning('A reply is still missing. Go back and check your answers.')
    apply(
      {
        messages,
        title: data.title,
        source: { tabId: data.tabId, path: data.path },
        live: true,
        warnings: ['Review your pasted replies and check the message counts before downloading.'],
      },
      null,
    )
  }
  async function print() {
    setWarning('')
    try {
      await printOriginalChat(data)
    } catch (err) {
      setWarning(err.message)
    }
  }
  if (step >= 0)
    return (
      <>
        <p className="field-label mb-2">
          Your question {missing.length > 1 ? ' · ' + (step + 1) + ' of ' + missing.length : ''}
        </p>
        <div className="recovery-question">
          {data.messages[position].text.replace(/!\[[^\]]*\]\(data:[^)]+\)/g, '[Image]')}
        </div>
        <p className="helper my-3">
          Click <b>Copy</b> under this answer in ChatGPT, then paste it below. Your question and the other
          messages are already saved in this preview.
        </p>
        <textarea
          key={position}
          autoFocus
          ref={field}
          className="paste-area"
          aria-label="Missing ChatGPT reply"
          placeholder="Paste ChatGPT’s reply here…"
          value={value}
          onPaste={paste}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') next()
          }}
        />
        {warning && (
          <p role="alert" className="my-3 text-sm text-red-700">
            {warning}
          </p>
        )}
        <div className="mt-5 flex justify-between">
          <button
            className="btn secondary"
            onClick={() => {
              setStep(step - 1)
              setWarning('')
            }}
          >
            Back
          </button>
          <button className="btn primary" disabled={!value.trim()} onClick={next}>
            {step + 1 < missing.length ? 'Next missing reply' : 'Preview chat'}
            <ChevronRight size={16} />
          </button>
        </div>
      </>
    )
  return (
    <>
      <div className="recovery-note" role="alert">
        {reason}
      </div>
      <div className="recovery-actions">
        {missing.length > 0 && (
          <button
            onClick={() => {
              setStep(0)
              setWarning('')
            }}
          >
            <ClipboardPaste size={20} />
            <span>
              <b>Paste missing {missing.length === 1 ? 'reply' : 'replies'}</b>
              <small>
                Keep your questions and add {missing.length === 1 ? 'the answer' : 'each answer'} using Copy
                in ChatGPT.
              </small>
            </span>
            <ChevronRight size={17} />
          </button>
        )}
        <button onClick={print}>
          <Printer size={20} />
          <span>
            <b>Print original chat</b>
            <small>
              Choose Save as PDF in Chrome. Check the first and last messages. Only loaded content can print.
            </small>
          </span>
          <ChevronRight size={17} />
        </button>
        <button onClick={() => change('file')}>
          <FileUp size={20} />
          <span>
            <b>Open file</b>
            <small>Choose your ChatGPT export ZIP or conversations JSON for a complete saved thread.</small>
          </span>
          <ChevronRight size={17} />
        </button>
      </div>
      {warning && (
        <p role="status" className="my-2 text-sm text-red-700">
          {warning}
        </p>
      )}
      <div className="flex flex-wrap gap-4">
        <button className="text-btn" onClick={() => change('paste')}>
          Paste chat
        </button>
        <button className="text-btn" onClick={() => change('link')}>
          Use a different link
        </button>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck size={15} />
          Processed locally
        </span>
        <button className="btn secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn primary" onClick={retry}>
          <RotateCw size={15} />
          Retry conversation
        </button>
      </div>
    </>
  )
}
