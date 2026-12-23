// Shows the menu that menu.wasm draws. Blood lays out and draws the circles; this page paints them,
// passes touches in, and lays the real links over them. Nothing runs while the menu is still.
import { openWindow } from './lib/window.js'
import { drawQuads2d, labels } from './lib/render.js'
import { EV } from './lib/abi.js'
const stage = document.getElementById('stage'),
  cv = stage.querySelector('canvas'),
  ctx = cv.getContext('2d')
const links = [...document.querySelectorAll('nav a')],
  still = matchMedia('(prefers-reduced-motion: reduce)').matches
let ui,
  w,
  h,
  scale,
  raf = 0
function step(kind = 0, a = 0, b = 0) {
  const f = ui.step(performance.now(), kind, 0, a, b)
  drawQuads2d(ctx, f, w, h, scale)
  labels(ctx, f.runs, w, h, scale, 'all', false)
  for (const c of f.controls) {
    const a = links.find((l) => l.dataset.name === c.name)
    if (a) {
      const [x, y, cw, ch] = c.rect
      a.style.cssText = `left:${x}px;top:${y}px;width:${cw}px;height:${ch}px`
    }
  }
  cancelAnimationFrame(raf)
  raf = 0
  if (f.wakeup.kind === 'now') raf = requestAnimationFrame(() => step())
}
function fit() {
  const r = stage.getBoundingClientRect()
  w = r.width
  h = r.height
  scale = Math.min(3, devicePixelRatio || 1)
  cv.width = Math.round(w * scale)
  cv.height = Math.round(h * scale)
}
const at = (kind, e) => {
  const r = stage.getBoundingClientRect()
  step(kind, Math.round((e.clientX - r.left) * 16), Math.round((e.clientY - r.top) * 16))
}
try {
  const wasm = await fetch(new URL('menu.wasm', import.meta.url))
  if (!wasm.ok) throw Error('menu.wasm ' + wasm.status)
  document.body.classList.add('live')
  fit()
  ui = await openWindow(await wasm.arrayBuffer(), w, h, still)
  step()
  step()
  addEventListener('resize', () => {
    fit()
    step(EV.resize, Math.round(w * 16), Math.round(h * 16))
  })
  stage.addEventListener('pointermove', (e) => at(EV.move, e))
  stage.addEventListener('pointerdown', (e) => at(EV.down, e))
  addEventListener('pointerup', (e) => at(EV.up, e))
  addEventListener('pointercancel', () => step(EV.blur))
  stage.addEventListener('pointerleave', () => step(EV.move, -16, -16))
  // Coming back with the back button must not leave a circle looking pressed.
  addEventListener('pageshow', (e) => {
    if (e.persisted) step(EV.blur)
  })
} catch (e) {
  document.body.classList.remove('live')
  console.error(e)
} // the plain list of links stays
