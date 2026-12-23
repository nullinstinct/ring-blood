// Slides and holds on the Mechanics page in Chrome: played, rated, then shown by the bot. Needs game/tools/serve.cjs 8191.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright')
const assert = require('assert'),
  S = process.env.SHOTS
setTimeout(() => {
  console.log('TIMEOUT')
  process.exit(1)
}, 75000)
;(async () => {
  const b = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const one = async (name, waits) => {
    const p = await b.newPage({
      viewport: { width: 440, height: 956 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    })
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => console.log('pageerror', e.message))
    await p.goto('http://127.0.0.1:8191/blood.html?page=mechanics')
    await p.waitForSelector('.mpList')
    if (name === 'Hold') if (S) await p.screenshot({ path: S + '/' + 'drills.png' })
    await p.click(`.mpList button:has(b:text-is("${name}"))`)
    await p.waitForFunction('source&&panel.hidden')
    await p.waitForTimeout(3500)
    await p.click('#stop')
    await p.waitForSelector('#rate .rtPart')
    await p.click('[data-rt=skip]')
    const logged = await p.evaluate(() =>
      JSON.parse(localStorage['ring-blood-log'] || '{"entries":[]}').entries.map((e) => [
        e.proto,
        JSON.stringify(e.slides || e.holds),
      ]),
    )
    await p.click('[data-act=drillShow]')
    await p.waitForFunction('source&&panel.hidden')
    const words = new Set()
    let k = 0
    const t = Date.now()
    while (Date.now() - t < 14000) {
      const [w, c] = await p.evaluate(() => [$('word').textContent, $('cue').textContent])
      if (w) words.add(w)
      words.add(c.split(' · ')[0])
      if (k < 3 && (waits.includes(w) || waits.includes(c.split(' · ')[0])) && Date.now() - t > 1500) {
        await p.waitForTimeout(260)
        if (S) await p.screenshot({ path: S + '/' + name.replace(/\W/g, '') + k++ + '.png' })
        await p.waitForTimeout(700)
      }
      await p.waitForTimeout(50)
    }
    console.log(
      name,
      [...words].join(' | '),
      await p.textContent('#sScore'),
      await p.textContent('#sAcc'),
      JSON.stringify(logged),
    )
    assert((await p.textContent('#sAcc')) === '100%')
    await p.click('#stop')
    await p.waitForSelector('[data-act=drillShow]')
    assert(!(await p.$('#rate')), 'watching must not ask for a rating')
  }
  await Promise.all([one('Slide', ['Slide']), one('Two-thumb slide', ['Slide both']), one('Hold', ['Hold'])])
  console.log('ok')
  process.exit(0)
})().catch((e) => {
  console.log('FAIL', e.message.slice(0, 500))
  process.exit(1)
})
