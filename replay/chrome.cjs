// Plays the real page in Chrome with recording on and saves what it recorded. node replay/chrome.cjs OUT.tape [seconds]
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'),
  fs = require('fs'),
  path = require('path'),
  { spawn } = require('child_process')
const [, , to, secs = 20] = process.argv,
  server = spawn(process.execPath, [path.join(__dirname, '../game/tools/serve.cjs'), '8197'], { stdio: 'ignore' })
const end = (c, t) => {
  console.log(t)
  server.kill()
  process.exit(c)
}
setTimeout(() => end(1, 'TIMEOUT'), (+secs + 40) * 1000)
;(async () => {
  await new Promise((r) => setTimeout(r, 600))
  const b = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const p = await b.newPage({ viewport: { width: 440, height: 956 }, isMobile: true, hasTouch: true })
  p.on('pageerror', (e) => end(1, 'page error ' + e.message))
  await p.goto('http://127.0.0.1:8197/blood.html?record=1')
  await p.click('#labPlay')
  await p.waitForFunction('source&&panel.hidden')
  await p.evaluate(() => {
    const out = B.blood_alloc(4096, 16) >>> 0,
      done = new Map()
    let id = 10
    window.taps = 0
    const send = (t, i, x, y) =>
      cv.dispatchEvent(
        new PointerEvent('pointer' + t, {
          pointerId: i,
          clientX: x,
          clientY: y,
          pointerType: 'touch',
          bubbles: true,
          cancelable: true,
        }),
      )
    setInterval(() => {
      if (!source) return
      const n = B.ring_dots(app, out, 1024) >>> 0,
        v = new Float32Array(B.memory.buffer, out, n * 4).slice(),
        now = performance.now()
      for (let i = 0; i < n; i++) {
        const [x, y, due] = v.slice(i * 4, i * 4 + 4),
          k = x + ',' + y
        if (due > 8 || now - (done.get(k) || 0) < 250) continue
        done.set(k, now)
        taps++
        send('down', ++id, x, y)
        send('up', id, x, y)
      }
    }, 4)
  })
  await p.waitForTimeout(secs * 1000)
  await p.click('#stop')
  await p.waitForSelector('#rate .rtPart')
  const raw = await p.evaluate(async () => {
    const d = await readTape()
    let s = ''
    for (let i = 0; i < d.length; i += 9999) s += String.fromCharCode(...d.subarray(i, i + 9999))
    return btoa(s)
  })
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT })
  fs.writeFileSync(to, Buffer.from(raw, 'base64'))
  end(
    0,
    `${await p.evaluate('taps')} taps, ${((raw.length * 0.75) / 1e6).toFixed(2)} MB, button: ${await p.textContent('#saveTape')}`,
  )
})().catch((e) => end(1, 'FAIL ' + e.message.slice(0, 500)))
