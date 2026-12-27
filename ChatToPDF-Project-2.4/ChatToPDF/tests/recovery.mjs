import assert from 'node:assert/strict'
import { resolve } from 'node:path'

export function recoveryFixture(path, wrap, question, svg) {
  const noise =
    '<aside><p>Outside</p></aside><div hidden><p>Hidden branch</p></div><div data-testid="reasoning-block">Unrelated notes</div><form><p>Draft text</p></form><footer>ChatGPT can make mistakes.</footer>'
  if (path === '/c/layout')
    return wrap(
      'Reading the original chat',
      question +
        '<div data-message-author-role="assistant"><button>Copy</button></div><section><h2>Example first response</h2><p>Publish an event.</p>' +
        svg +
        '<pre><code class="language-java">String message = "created";</code></pre></section>' +
        '<article data-testid="conversation-turn-2"><div data-message-author-role="user">Which queue?</div><section><p>Use the orders queue.</p></section></article>' +
        '<section data-message-author-role="user">What happens next?</section>' +
        '<answer-card></answer-card><script>document.querySelector("answer-card").attachShadow({mode:"open"}).innerHTML="<p>The worker processes the message.</p>"</script>' +
        noise,
    )
  if (path === '/c/partial')
    return wrap(
      'Complete missing replies',
      question +
        '<article data-turn="user">Explain delivery</article>' +
        '<section data-speaker="assistant">Existing response remains intact</section><div data-message-author-role="user">Next example?</div>' +
        noise,
    )
  if (path === '/c/manual') return wrap('Original conversation', question + noise)
  return null
}
export async function checkRecovery({ capture, verifyAndDownload, out, bridge, svg }) {
  const press = (page, name) => page.getByRole('button', { name, exact: true }).click()
  {
    const { source, preview } = await capture('layout')
    const transcript = await verifyAndDownload(preview, 3, 'visible-layout')
    assert.match(
      transcript,
      /Explain how[\s\S]*Example first response[\s\S]*String message[\s\S]*Which queue\?[\s\S]*Use the orders queue[\s\S]*What happens next[\s\S]*The worker processes/,
    )
    assert.doesNotMatch(
      transcript,
      /Outside|Hidden branch|Unrelated notes|Draft text|ChatGPT can make mistakes/,
    )
    assert.equal(transcript.match(/Use the orders queue/g).length, 1)
    assert.equal(await preview.locator('.page-slot .chart img').count(), 1)
    await preview.close()
    await source.close()
    console.log('Rendered replies, nested speaker layout, diagrams, code and an open component passed.')
  }
  {
    const { source, preview } = await capture('partial')
    await preview.getByRole('button', { name: /Paste missing replies/ }).click()
    const input = preview.getByLabel('Missing ChatGPT reply')
    await input.fill('First pasted answer.')
    await press(preview, 'Next missing reply')
    await input.fill('Last pasted answer.')
    await press(preview, 'Preview chat')
    const transcript = await verifyAndDownload(preview, 3, 'repaired')
    assert.match(
      transcript,
      /Explain how[\s\S]*First pasted answer[\s\S]*Explain delivery[\s\S]*Existing response remains intact[\s\S]*Next example[\s\S]*Last pasted answer/,
    )
    await preview.close()
    await source.close()
    console.log('Two missing replies filled in order without overwriting the existing answer.')
  }
  {
    const { source, preview } = await capture('manual')
    await preview.getByRole('alert').waitFor()
    assert.ok(await preview.locator('.save-btn').isDisabled())
    if (bridge) {
      await source.evaluate(() => {
        const block = document.createElement('section')
        block.innerHTML = '<p>Original page reply for print</p><pre>String example;</pre>'
        document.querySelector('main').append(block)
        window.print = () => (window.testPrint = true)
      })
      await preview.getByRole('button', { name: /Print original chat/ }).click()
      await source.waitForFunction(() => window.testPrint === true)
      await source.emulateMedia({ media: 'print' })
      assert.equal(await source.locator('nav').isVisible(), false)
      assert.equal(await source.locator('form').first().isVisible(), false)
      await source.pdf({ path: resolve(out, 'original-view.pdf'), printBackground: true })
      await source.evaluate(() => window.dispatchEvent(new Event('afterprint')))
      await source.emulateMedia({ media: 'screen' })
      assert.equal(await source.locator('[data-ctp-thread]').count(), 0)
      await preview.bringToFront()
      console.log('Original-page print styles and cleanup passed.')
    }
    await preview.getByRole('button', { name: /Paste missing reply/ }).click()
    await preview.screenshot({ path: resolve(out, 'paste-reply.png') })
    const input = preview.getByLabel('Missing ChatGPT reply')
    await input.evaluate((el, svg) => {
      const data = new DataTransfer()
      data.setData(
        'text/html',
        '<p>Manual answer diagram</p>' +
          svg +
          '<pre><code class="language-java">String orderId;</code></pre>',
      )
      data.setData('text/plain', 'Manual answer diagram')
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    }, svg)
    await press(preview, 'Preview chat')
    await preview.locator('.save-btn:enabled').waitFor()
    assert.match(await preview.locator('.message-count').innerText(), /1 from you · 1 reply/)
    assert.equal(await preview.locator('.page-slot .chart img').count(), 1)
    assert.equal(await preview.locator('.page-slot pre').count(), 1)
    const [download] = await Promise.all([
      preview.waitForEvent('download'),
      preview.locator('.save-btn').click(),
    ])
    await download.saveAs(resolve(out, 'manual-reply.pdf'))
    await preview.close()
    await source.close()
    console.log('Missing answer, rich clipboard and one combined PDF passed.')
  }
}
