// The simple Lab and the rating card in Chrome: shuffle, play, watch a part, like it, note it, play it again, keep.
// Starts and stops its own server. Screenshots go to the folder in SHOTS, if set.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright')
const assert = require('assert'),
  path = require('path'),
  { spawn } = require('child_process')
const server = spawn(process.execPath, [path.join(__dirname, 'serve.cjs'), '8191'], { stdio: 'ignore' })
const finish = (code, text) => {
  console.log(text)
  server.kill()
  process.exit(code)
}
setTimeout(() => finish(1, 'TIMEOUT'), 80000)
const HOME = 'http://127.0.0.1:8191/blood.html'

/** Hands that tap every circle on time, except each ninth. */
function hands() {
  let n = 0
  const done = new Map(),
    out = B.blood_alloc(4096, 16) >>> 0
  setInterval(() => {
    if (!source || !panel.hidden) return
    const k = B.ring_dots(app, out, 1024) >>> 0,
      f = new Float32Array(B.memory.buffer, out, k * 4).slice(),
      now = performance.now()
    for (let i = 0; i < k; i++) {
      const [x, y, due] = f.slice(i * 4, i * 4 + 4),
        key = x + ',' + y
      if (due > 4 || due < -60 || now - (done.get(key) || 0) < 250) continue
      done.set(key, now)
      if (++n % 9 === 0) continue
      B.ring_touch(app, 0, 1000 + n, x, y, heard(now))
      B.ring_touch(app, 2, 1000 + n, x, y, heard(now))
    }
  }, 4)
}

async function main() {
  await new Promise((ok) => setTimeout(ok, 700))
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const p = await browser.newPage({
    viewport: { width: 440, height: 956 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  const shot = async (name) => {
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, name + '.png') })
  }
  const text = (q) => p.textContent(q),
    playing = () => p.waitForFunction('source&&panel.hidden')
  p.on('pageerror', (e) => finish(1, 'pageerror ' + e.message))
  let asked = 0
  p.on('dialog', (d) => {
    asked++
    d.accept('Test map')
  })

  await p.goto(HOME + '?page=quick')
  await p.waitForSelector('.qkMap svg')
  await shot('quick')
  const first = await text('.qkMap b')
  assert(/^Shuffle #/.test(first), first)
  await p.click('[data-qk=mix][data-i="8"][data-j="3"]')
  assert(/You changed the moves/.test(await text('#labMessage')))
  await p.click('[data-qk=shuffle]')
  assert.notEqual(await text('.qkMap b'), first)
  await p.click('[data-qk=undo]')
  assert.equal(await text('.qkMap b'), first)
  await p.click('[data-qk=shuffle]')

  await p.evaluate(hands)
  await p.click('[data-qk=play]')
  await playing()
  await p.waitForTimeout(17000)
  await p.click('#stop')
  await p.waitForSelector('#rate .rtPart')
  assert(await p.$eval('[data-rt=done]', (e) => e.disabled))
  await shot('card')
  let parts = await p.$$('.rtPart')
  assert(parts.length > 1)
  await parts[1].click()
  await p.waitForFunction("source&&$('rtLive').innerHTML.length>50", null, { timeout: 8000 })
  await shot('watch')
  await p.click('[data-rt=mark][data-i="1"]')
  await p.fill('#rtPartNote', 'loved this bit')
  await p.click('[data-rt=stretch][data-i="0"]')
  assert(/→/.test(await text('.rtStage b')))
  await p.waitForFunction('!source')
  await p.click('[data-rt=unsel]')
  parts = await p.$$('.rtPart')
  await parts[0].click()
  await p.click('[data-rt=try]')
  await playing()
  await p.waitForSelector('#rate .rtPart', { timeout: 15000 })
  const note = await text('#rtNote')
  assert(/again: /.test(note), note)
  await shot('tried')
  await p.click('[data-rt=verdict][data-i="1"]')
  await p.click('[data-rt=reason][data-i="0"]')
  await p.click('[data-rt=done]')
  assert(!(await p.$('#rate')))
  const row = await text('#plCard')
  assert(/Kept.*1 liked.*1 note/.test(row), row)
  const e = await p.evaluate(() => JSON.parse(localStorage['ring-blood-log']).entries.at(-1))
  console.log(
    JSON.stringify({
      gen: e.gen,
      verdict: e.verdict,
      reasons: e.reasons,
      marks: e.marks,
      tries: e.replays,
      reached: e.result.reached,
      misses: e.result.misses,
      off: e.result.medianAbsError,
      slid: e.result.slid,
      land: e.land,
    }),
  )
  assert(
    e.marks[0].like === true && e.marks[0].note === 'loved this bit' && e.replays.length === 1 && e.verdict === 'keep',
  )
  await p.click('[data-qk=save]')
  await p.waitForTimeout(200)
  assert(asked)
  await p.reload()
  await p.waitForSelector('.qkMap svg')
  assert(!(await p.$('#rate')))

  // A song from the menu ends on the card too.
  await p.goto(HOME)
  await p.click('#labPlay')
  await playing()
  await p.waitForTimeout(6500)
  await p.click('#stop')
  await p.waitForSelector('#rate .rtPart')
  await p.click('[data-rt=skip]')
  assert(!(await p.$('#rate')))
  await p.waitForTimeout(1500)
  console.log('sound engine after a run:', await p.evaluate('audio.state'))
  finish(0, 'rating ok')
}
main().catch((e) => finish(1, 'FAIL ' + String(e.stack).slice(0, 900)))
