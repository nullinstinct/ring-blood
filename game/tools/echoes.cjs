// Echoes in Chrome: a song from the menu and a Simple Lab map, tapped on time, with the switch on and off. Needs game/tools/serve.cjs 8191.
// Screenshots go to the folder in SHOTS, if set.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'),
  assert = require('assert'),
  path = require('path')
setTimeout(() => {
  console.log('TIMEOUT')
  process.exit(1)
}, 70000)
function hands() {
  window.spy = { echoes: 0, pinch: 0, edge: 1e9 }
  const done = new Map(),
    out = B.blood_alloc(4096, 16) >>> 0,
    was = new Set()
  setInterval(() => {
    if (!source || !panel.hidden) return
    const k = B.ring_dots(app, out, 1024) >>> 0,
      f = new Float32Array(B.memory.buffer, out, k * 4).slice(),
      now = performance.now(),
      dots = []
    spy.pinch = Math.max(spy.pinch, new Float32Array(B.memory.buffer, sheet.scene, 88)[17])
    for (let i = 0; i < k; i++) dots.push([...f.slice(i * 4, i * 4 + 4)])
    for (const [x, y, due] of dots) {
      const key = x.toFixed() + ',' + y.toFixed()
      spy.edge = Math.min(spy.edge, x, innerWidth - x)
      // Two circles due together, both due again a beat later.
      if (due > 150 && due < 400) {
        const twin = dots.find((d) => d[0] !== x && Math.abs(d[2] - due) < 1),
          again = (q) => dots.some((d) => d[0] === q[0] && d[1] === q[1] && d[2] > due + 200 && d[2] < due + 900)
        if (twin && again([x, y]) && again(twin)) {
          const id = Math.round((now + due) / 50)
          if (!was.has(id) && !was.has(id - 1)) {
            was.add(id)
            spy.echoes++
            spy.now = true
            setTimeout(() => (spy.now = false), 200)
          }
        }
      }
      if (due > 4 || due < -60 || now - (done.get(key) || 0) < 250) continue
      done.set(key, now)
      const n = (1000 + done.size + Math.random() * 1e6) | 0
      B.ring_touch(app, 0, n, x, y, heard(now))
      B.ring_touch(app, 2, n, x, y, heard(now))
    }
  }, 4)
}
async function one(browser, name, on) {
  const p = await browser.newPage({
    viewport: { width: 440, height: 742 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => {
    console.log(name, 'pageerror', e.message)
    process.exit(1)
  })
  const shot = async (n) => {
    if (process.env.SHOTS)
      await p.screenshot({ path: path.join(process.env.SHOTS, 'echo-' + name + (on ? '' : '-off') + n + '.png') })
  }
  await p.goto('http://127.0.0.1:8191/blood.html' + (name === 'lab' ? '?page=quick' : ''))
  await p.waitForSelector('#labPlay')
  if (name === 'lab') {
    if (!on) await p.click('[data-qk=echoes][data-i="0"]')
  } else {
    assert(await p.isChecked('#echoSel'))
    if (!on) await p.uncheck('#echoSel')
  }
  await p.reload()
  await p.waitForSelector('#labPlay') // the choice is remembered
  if (name !== 'lab') assert.equal(await p.isChecked('#echoSel'), on)
  await p.evaluate(hands)
  await p.click('#labPlay')
  await p.waitForFunction('source&&panel.hidden')
  if (on) {
    await p.waitForFunction('spy.now')
    await shot('')
  }
  await p.waitForTimeout(on ? 14000 : 18000)
  const s = await p.evaluate(() => ({ ...spy, acc: document.getElementById('sAcc').textContent, gl: gl.getError() }))
  if (!on) await shot('')
  await p.click('#stop')
  await p.waitForSelector('#rate .rtPart')
  await shot('-card')
  const e = await p.evaluate(() => JSON.parse(localStorage['ring-blood-log']).entries[0])
  console.log(name, on ? 'on' : 'off', JSON.stringify(s), 'logged', !!e.echoes, 'misses', e.result.misses)
  assert.equal(!!e.echoes, on)
  assert.equal(s.gl, 0)
  assert(s.edge > 45)
  if (on) assert(s.echoes > 0 && s.pinch > 0.05)
  else assert(s.echoes === 0 && s.pinch === 0)
  await p.close()
}
;(async () => {
  const b = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  await Promise.all([one(b, 'song', true), one(b, 'song', false), one(b, 'lab', true), one(b, 'lab', false)])
  console.log('echoes ok')
  process.exit(0)
})().catch((e) => {
  console.log('FAIL', String(e.stack).slice(0, 900))
  process.exit(1)
})
