// A bot that plays the real page in Chrome. Start game/tools/serve.cjs first, then:
// PLAYWRIGHT=/path/to/playwright node game/tools/bot.cjs flick|lazy|hands-off SECONDS [screenshot prefix]
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright')
const open = async (o) => {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const page = await browser.newPage({
    viewport: { width: 440, height: 956 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: o.dpr,
  })
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto((o.base || 'http://127.0.0.1:8191/') + 'blood.html')
  await page.waitForTimeout(700)
  return { browser, page }
}
const [, , mode = 'flick', secs = '30', tag = ''] = process.argv
;(async () => {
  const { browser, page } = await open({ dpr: +process.env.DPR || 2, base: process.env.BASE })
  await page.tap('[data-act=open]')
  await page.waitForTimeout(200)
  await page.tap('#labPlay')
  await page.waitForFunction('source&&panel.hidden', null, { timeout: 30000 })
  await page.evaluate((mode) => {
    const out = B.blood_alloc(1024, 16) >>> 0
    window.stat = { frames: [], cost: [] }
    let id = 10
    const send = (t, id, x, y) =>
      cv.dispatchEvent(
        new PointerEvent('pointer' + t, {
          pointerId: id,
          clientX: x,
          clientY: y,
          pointerType: 'touch',
          bubbles: true,
          cancelable: true,
        }),
      )
    const X = W / 2
    let last = performance.now(),
      done = new Map()
    const old = window.frame
    const tick = () => {
      if (!source) return
      const now = performance.now()
      if (mode !== 'hands-off') {
        const n = B.ring_dots(app, out, 256) >>> 0,
          v = new Float32Array(B.memory.buffer, out, n * 4)
        const s = new Float32Array(B.memory.buffer, sheet.scene, 4)
        for (let i = 0; i < n; i++) {
          const [x, y, due, kind] = v.slice(i * 4, i * 4 + 4),
            key = Math.round(x) + ',' + Math.round(y)
          if (due < 8 && !(done.get(key) > now)) {
            done.set(key, now + 250)
            const j = ++id
            send('down', j, x, y)
            if (kind === 1 && mode === 'flick') {
              let k = 0
              const step = () => {
                k++
                send('move', j, x + (s[2] - x) * k * 0.14, y + (s[3] - y) * k * 0.14)
                if (k < 4) setTimeout(step, 16)
                else send('up', j, x + (s[2] - x) * 0.6, y + (s[3] - y) * 0.6)
              }
              setTimeout(step, 40)
            } else send('up', j, x, y)
          }
        }
      }
      setTimeout(tick, 3)
    }
    tick()
    const f = (t) => {
      if (!source) return
      stat.frames.push(t)
      requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
    const real = draw
    let c = 0
    const tk = B.ring_tick
  }, mode)
  const t = [12.3, 20.1, 24.05, 27.6].filter((x) => x < +secs)
  if (tag)
    for (const [i, x] of t.entries()) {
      await page.waitForFunction((x) => heard(performance.now()) >= x, x, { polling: 'raf', timeout: 60000 })
      await page.screenshot({ path: tag + '-' + 'abcd'[i] + '.png' })
    }
  await page.waitForFunction((x) => !source || heard(performance.now()) >= x, +secs, { timeout: 200000 })
  const hud = await page.evaluate(() =>
    ['sScore', 'sNow', 'sBest', 'sAcc', 'cue'].map((k) => $(k).textContent).join(' | '),
  )
  const f = await page.evaluate(() => {
    const d = stat.frames
      .slice(1)
      .map((t, i) => t - stat.frames[i])
      .sort((a, b) => a - b)
    return { n: d.length, p50: d[d.length >> 1], p99: d[Math.floor(d.length * 0.99)], max: d.at(-1) }
  })
  const cost = await page.evaluate(() => {
    const now = performance.now()
    let t = performance.now()
    const h = heard(t)
    for (let i = 0; i < 50; i++) B.ring_tick(app, now, h, sheet.sound, 512, sheet.scene, 88, sheet.shapes, 48000)
    return (performance.now() - t) / 50
  })
  const gpu = await page
    .evaluate(() => {
      const px = new Uint8Array(4),
        one = () => {
          frame.length
          const f = (at, k) => new Float32Array(B.memory.buffer, at, k),
            n =
              B.ring_tick(
                app,
                performance.now(),
                heard(performance.now()),
                sheet.sound,
                512,
                sheet.scene,
                88,
                sheet.shapes,
                48000,
              ) >>> 0,
            m = B.ring_swarm(app, sheet.swarm, SPARKS * 3)
          draw(f(sheet.scene, 88), f(sheet.shapes, n * STRIDE), n, f(sheet.swarm, m * 3), m)
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        }
      one()
      const t = performance.now()
      for (let i = 0; i < 60; i++) one()
      return (performance.now() - t) / 60
    })
    .catch((e) => -1)
  console.log('whole frame incl. GPU', gpu.toFixed(2), 'ms at', await page.evaluate(() => cv.width + 'x' + cv.height))
  console.log(mode, hud, JSON.stringify(f), 'blood ms/frame', cost.toFixed(3))
  if (await page.evaluate(() => !!source)) await page.click('#stop')
  await page.waitForTimeout(300)
  console.log(await page.textContent('#labMessage').catch(() => ''), 'panel', await page.evaluate(() => !panel.hidden))
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 2000))])
  process.exit(0)
  function S(p) {
    return __dirname + '/' + p
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
