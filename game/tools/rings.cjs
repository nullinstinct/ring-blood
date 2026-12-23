// The Rings page in Chrome: every ring played by hands that tap on time, then Restart and Menu. Needs game/tools/serve.cjs 8191.
// Screenshots go to the folder in SHOTS, if set.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'),
  assert = require('assert'),
  path = require('path')
setTimeout(() => {
  console.log('TIMEOUT')
  process.exit(1)
}, 75000)
const NAMES = ['Echo', 'Lighthouse', 'Sky', 'Eclipse', 'Well', 'Swell']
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
        key = x.toFixed() + ',' + y.toFixed()
      if (due > 4 || due < -60 || now - (done.get(key) || 0) < 250) continue
      done.set(key, now)
      n++
      B.ring_touch(app, 0, 1000 + n, x, y, heard(now))
      B.ring_touch(app, 2, 1000 + n, x, y, heard(now))
    }
  }, 4)
}
async function one(browser, i) {
  const p = await browser.newPage({
      viewport: { width: 440, height: 742 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    }),
    name = NAMES[i]
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => {
    console.log(name, 'pageerror', e.message)
    process.exit(1)
  })
  p.on('console', (m) => {
    if (m.type() === 'error' && !/404/.test(m.text())) console.log(name, m.text())
  })
  const shot = async (n) => {
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') })
  }
  await p.goto('http://127.0.0.1:8191/blood.html?page=rings')
  await p.waitForSelector('.rgList')
  if (i === 0) await shot('page')
  await p.click(`[data-act=rg-map][data-i="${i % 2}"]`)
  await p.click(`[data-act=rg-ring][data-i="${i}"]`)
  await p.click(`[data-act=rg-marks][data-i="${i % 3}"]`)
  assert.equal(await p.textContent('#labPlay'), '▶ Play ' + name)
  await p.evaluate(hands)
  await p.click('#labPlay')
  await p.waitForFunction('source&&panel.hidden')
  // Just before the second of a pair, then on the way into the drop.
  await p.waitForTimeout(4300)
  await shot(name + '-a')
  await p.waitForTimeout(i === 3 ? 7400 : 9500)
  await shot(name + '-b')
  assert.equal(await p.textContent('#sAcc'), '100%')
  assert.equal(await p.evaluate('gl.getError()'), 0)
  if (i === 1) {
    await p.click('#again')
    await p.waitForFunction('source&&panel.hidden')
    await p.waitForFunction("+document.getElementById('sNow').textContent<3", null, { timeout: 400 })
    await p.waitForTimeout(4500)
    await p.click('#leave')
    await p.waitForSelector('.rgList')
    assert(!(await p.$('#rate')), 'Menu must not ask for a rating')
  } else {
    await p.click('#stop')
    await p.waitForSelector('#rate .rtPart')
    await p.click('[data-rt=skip]')
    await p.waitForSelector('.rgList')
  }
  const e = await p.evaluate(() =>
    JSON.parse(localStorage['ring-blood-log']).entries.map((e) => [
      e.proto,
      e.result.reason,
      e.result.misses,
      JSON.stringify(e.gen.mix),
    ]),
  )
  console.log(name, JSON.stringify(e))
  assert(e.every((q) => q[0].endsWith(name)))
  await p.close()
}
;(async () => {
  const b = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  for (const set of [
    [0, 1, 2],
    [3, 4, 5],
  ])
    await Promise.all(set.map((i) => one(b, i)))
  console.log('rings ok')
  process.exit(0)
})().catch((e) => {
  console.log('FAIL', String(e.stack).slice(0, 900))
  process.exit(1)
})
