// Sharing plays in Chrome, against a running plays server: asked on the card, sent after a yes, kept while offline, deleted.
// Set PLAYS to that server's address. Its SITE must be http://127.0.0.1:8241. Screenshots go to the folder in SHOTS, if set.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright')
const assert = require('assert'),
  path = require('path'),
  { spawn } = require('child_process')
const PLAYS = process.env.PLAYS
assert(PLAYS, 'set PLAYS to the address of a plays server')
const server = spawn(process.execPath, [path.join(__dirname, 'serve.cjs'), '8241'], { stdio: 'ignore' })
const finish = (code, text) => {
  console.log(text)
  server.kill()
  process.exit(code)
}
setTimeout(() => finish(1, 'TIMEOUT'), 60000)
const HOME = 'http://127.0.0.1:8241/blood.html'

async function main() {
  await new Promise((ok) => setTimeout(ok, 700))
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const p = await browser.newPage({ viewport: { width: 440, height: 956 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const shot = async (name) => {
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, name + '.png') })
  }
  p.on('pageerror', (e) => finish(1, 'pageerror ' + e.message))
  p.on('dialog', (d) => d.accept())
  const sent = []
  p.on('request', (r) => {
    if (r.url().startsWith(PLAYS)) sent.push([r.url().slice(PLAYS.length), r.postData()])
  })
  const answer = (to) => p.waitForResponse((r) => r.url() === PLAYS + to, { timeout: 8000 })
  const saved = () => p.evaluate(() => JSON.parse(localStorage['ring-blood-share']))
  /** Play the first song for a moment and rate it. The card stays open. */
  const rate = async () => {
    await p.click('#labPlay')
    await p.waitForFunction('source&&panel.hidden')
    await p.waitForTimeout(6500)
    await p.click('#stop')
    await p.waitForSelector('#rate .rtPart')
    await p.click('[data-rt=verdict][data-i="1"]')
  }

  await p.goto(HOME)
  assert(/stay on this device/.test(await p.textContent('#shLine')))
  await rate()
  assert(/Share your rated plays/.test(await p.textContent('#shAsk')))
  await p.locator('#shAsk').scrollIntoViewIfNeeded()
  await shot('share-ask')
  assert.deepEqual(sent, [], 'nothing leaves before a yes')
  await p.click('#shAsk [data-sh=yes]')
  assert.equal(await p.textContent('#shAsk'), '')
  const first = answer('/play')
  await p.click('[data-rt=done]')
  assert.equal(await (await first).text(), 'kept')
  console.log(sent.map(([to, body]) => to + ' ' + (body ?? '').slice(33, 130)).join('\n'))
  assert(/are shared/.test(await p.textContent('#shLine')))
  assert(await p.$('#shLine [data-sh=forget]'), 'deleting is offered at once')
  await p.locator('#shLine').scrollIntoViewIfNeeded()
  await shot('share-menu')

  // Offline: the play waits, and goes when the game opens again.
  await p.route(PLAYS + '/**', (r) => r.abort())
  await rate()
  assert.equal(await p.textContent('#shAsk'), '', 'asked only once')
  await p.click('[data-rt=done]')
  await p.waitForTimeout(300)
  assert.equal((await saved()).queue.length, 1)
  await p.unroute(PLAYS + '/**')
  const later = answer('/play')
  await p.reload()
  assert.equal(await (await later).text(), 'kept')

  const gone = answer('/forget')
  await p.click('[data-sh=forget]')
  assert.equal(await (await gone).text(), 'forgotten')
  await p.waitForFunction(() => /is deleted/.test(document.getElementById('shLine').textContent))
  const before = sent.length
  await rate()
  await p.click('[data-rt=done]')
  await p.waitForTimeout(500)
  assert.equal(sent.length, before, 'nothing leaves after a no')
  assert.equal((await saved()).key, '')
  finish(0, 'sharing ok')
}
main().catch((e) => finish(1, 'FAIL ' + String(e.stack).slice(0, 900)))
