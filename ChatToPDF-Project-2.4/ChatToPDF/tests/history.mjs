import { checkRecovery, recoveryFixture } from './recovery.mjs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'

// No network or user content is used. This fixture removes old rows from
// the DOM as the viewport moves, like a virtualized conversation list.
export function historyFixture(path, svg) {
  const wrap = (name, content) =>
    '<!doctype html><meta charset="utf-8"><title>' +
    name +
    '</title><style>body{font:16px/1.5 Arial} main{max-width:690px;margin:auto}#thread{height:450px;overflow-y:auto}article{padding:10px}</style><nav>PRIVATE SIDEBAR</nav><main>' +
    content +
    '</main><form><textarea>PRIVATE DRAFT</textarea></form>'
  const question =
    '<article data-turn="user" data-testid="conversation-turn-1"><div data-message-author-role="user">Explain how the services exchange orders.</div></article>'
  const extra = recoveryFixture(path, wrap, question, svg)
  if (extra) return extra
  if (path === '/c/unanswered') return wrap('Incomplete export', question)
  if (path === '/c/empty-pair')
    return wrap(
      'Unloaded messages',
      question +
        '<article data-testid="conversation-turn-2" data-turn="assistant">First visible answer</article>' +
        '<article data-testid="conversation-turn-3" data-turn="user"></article>' +
        '<article data-testid="conversation-turn-4" data-turn="assistant"></article>',
    )
  if (path === '/c/late')
    return wrap(
      'Delayed response',
      question +
        `<script>setTimeout(()=>document.querySelector('main').insertAdjacentHTML('beforeend','<div class="markdown"><p>Reply after hydration</p></div>'),1080)</script>`,
    )
  if (path === '/c/gap')
    return wrap(
      'Missing messages',
      question +
        '<article data-testid="conversation-turn-4" data-turn="assistant"><p>Last answer</p></article>',
    )
  if (path === '/c/mixed')
    return wrap(
      'Order flow in depth',
      question +
        `<section data-turn="assistant" data-testid="conversation-turn-2" style="display:contents">
    <h6 class="sr-only">ChatGPT said:</h6><div hidden data-message-author-role="assistant">HIDDEN BRANCH</div>
    <div data-message-author-role="assistant"></div>
    <div class="markdown"><h2>Start of the long response</h2><p>Connect the services with an event.</p>${svg}</div>
    <div class="markdown"><pre><code class="language-java">${Array.from({ length: 128 }, (_, i) => 'int record' + String(i + 1).padStart(3, '0') + ' = ' + (i + 1) + ';').join('\n')}</code></pre><p>End of the long response</p></div>
    <div data-testid="thinking-block">PRIVATE NOTES</div>
    </section>
    <div data-message-author-role="user">Explain it again</div><div class="markdown"><p>Here is the second reply.</p></div>
    <div class="whitespace-pre-wrap">Explain it again</div><article><h6 class="sr-only">ChatGPT said:</h6><div class="markdown">Here is the third reply.</div></article>
    <div data-testid="composer"><div class="whitespace-pre-wrap">DRAFT IN EDITOR</div></div>`,
    )
  if (path === '/c/windowed')
    return wrap(
      'Complete history',
      `<div id="thread"><div id="viewport" style="position:relative;height:5280px"></div></div>
  <script>
  const panel=document.getElementById('thread'),view=document.getElementById('viewport')
  function populate(){
    const first=Math.max(0,Math.floor(panel.scrollTop/220)-1),last=Math.min(24,first+5)
    let markup=''
    for(let n=first;n<last;n++){
      const id=n+1,tag=n%2?'assistant':'user',label=String(Math.floor(n/2)+1).padStart(2,'0')
      const body=n%2?'<div class="markdown"><p>Response-'+label+' is included.</p></div>':'<div class="whitespace-pre-wrap">Question-'+label+'</div>'
      markup+='<article data-testid="conversation-turn-'+id+'" data-turn="'+tag+'" style="position:absolute;top:'+n*220+'px"><div data-message-author-role="'+tag+'" data-message-id="id-'+id+'">'+body+'</div></article>'
    }
    view.innerHTML=markup
  }
  panel.addEventListener('scroll',populate)
  panel.scrollTop=2740
  populate()
  </script>`,
    )
  return null
}

export async function checkHistory({ open, context, out, bridge, svg }) {
  async function capture(slug) {
    const source = await open('https://chatgpt.com/c/' + slug)
    const [preview] = await Promise.all([
      context.waitForEvent('page'),
      source.locator('#chat-to-pdf-control').click(),
    ])
    preview.setDefaultTimeout(30000)
    return { source, preview }
  }
  async function verifyAndDownload(preview, total, name) {
    await preview
      .locator('.message-count')
      .filter({ hasText: total + ' from you · ' + total + ' replies' })
      .waitFor()
    await preview.locator('.save-btn:enabled').waitFor()
    const [dl] = await Promise.all([
      preview.waitForEvent('download', { timeout: 65000 }),
      preview.locator('.save-btn').click(),
    ])
    await dl.saveAs(resolve(out, name + '.pdf'))
    await preview.getByRole('button', { name: 'Edit chat' }).click()
    return await preview.getByLabel('Conversation text').inputValue()
  }
  await checkRecovery({ capture, verifyAndDownload, out, bridge, svg })
  {
    const { source, preview } = await capture('mixed')
    const transcript = await verifyAndDownload(preview, 3, 'long-answer')
    assert.equal((transcript.match(/Explain it again/g) || []).length, 2)
    assert.match(
      transcript,
      /Start of the long response[\s\S]+record128[\s\S]+End of the long response[\s\S]+second reply[\s\S]+third reply/,
    )
    assert.doesNotMatch(transcript, /HIDDEN BRANCH|PRIVATE|DRAFT IN EDITOR/)
    assert.ok((await preview.locator('.page-slot .chart img').count()) === 1)
    assert.ok((await preview.locator('.page-slot').count()) >= 3)
    await preview.close()
    await source.close()
    console.log('Long answer, two repeated prompts and mixed message layouts passed.')
  }
  {
    const { source, preview } = await capture('windowed')
    const transcript = await verifyAndDownload(preview, 12, 'all-turns')
    const expected = Array.from(
      { length: 24 },
      (_, n) => (n % 2 ? 'Response-' : 'Question-') + String(1 + Math.floor(n / 2)).padStart(2, '0'),
    )
    assert.deepEqual(transcript.match(/(?:Response|Question)-\d+/g), expected)
    assert.equal(await source.locator('#thread').evaluate((e) => e.scrollTop), 2740)
    await preview.getByRole('button', { name: 'Cancel' }).click()
    await preview.screenshot({ path: resolve(out, 'all-turns.png') })
    await preview.close()
    await source.close()
    console.log('All 24 messages captured once in order, scroll position restored.')
  }
  {
    const { source, preview } = await capture('late')
    await preview.getByText('Reply after hydration').first().waitFor()
    await preview.close()
    await source.close()
    console.log('Delayed answer passed.')
  }
  for (const slug of ['unanswered', 'gap', 'empty-pair']) {
    const { source, preview } = await capture(slug)
    const warning = preview.getByRole('alert')
    await warning.waitFor()
    assert.match(
      await warning.innerText(),
      slug === 'gap' ? /missing/i : slug === 'empty-pair' ? /not loaded/i : /No ChatGPT reply/i,
    )
    assert.ok(await preview.locator('.save-btn').isDisabled())
    if (slug === 'unanswered') {
      await preview.screenshot({ path: resolve(out, 'incomplete.png') })
      await source.evaluate(() => {
        const div = document.createElement('div')
        div.className = 'markdown'
        div.textContent = 'Now the answer is available.'
        document.querySelector('main').append(div)
      })
      await preview.getByRole('button', { name: 'Retry conversation' }).click()
      await preview.getByText('Now the answer is available.').first().waitFor()
    }
    await preview.close()
    await source.close()
  }
  console.log('Unanswered prompt, missing middle turns, empty placeholders and retry passed.')
}
