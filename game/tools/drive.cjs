// Drives the whole app in Node with no browser: a stand-in for the page that records what the game asks for.
const fs = require('fs'),
  path = require('path')
module.exports = (init = {}) => {
  const e = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(__dirname, '../ring.wasm'))), {})
    .exports
  e.__wasm_call_ctors?.()
  const enc = new TextEncoder(),
    dec = new TextDecoder(),
    app = e.ring_new(7),
    log = []
  let cap = 1 << 16,
    out = e.blood_alloc(cap, 16) >>> 0,
    clock = 1000,
    n = 0
  const sound = e.blood_alloc(512, 16) >>> 0,
    scene = e.blood_alloc(88 * 4, 16) >>> 0,
    shapes = e.blood_alloc(48000, 16) >>> 0
  const take = () => {
    let k = e.ring_commands(app, out, cap) >>> 0
    if (k > cap) {
      e.blood_free(out, cap)
      cap = k * 2
      out = e.blood_alloc(cap, 16) >>> 0
      k = e.ring_commands(app, out, cap) >>> 0
    }
    const list = k ? JSON.parse(dec.decode(new Uint8Array(e.memory.buffer, out, k))) : []
    log.push(...list)
    return list
  }
  const send = (o) => {
    const b = enc.encode(
        JSON.stringify({
          now: clock,
          epoch: (1.7e12 + clock) | 0 || 1,
          rid: (++n).toString(16).padStart(16, '0'),
          ...o,
        }),
      ),
      p = e.blood_alloc(b.length, 16) >>> 0
    new Uint8Array(e.memory.buffer, p, b.length).set(b)
    e.ring_event(app, p, b.length)
    e.blood_free(p, b.length)
    return take()
  }
  const tick = (heard, step = 16) => {
    clock += step
    const k = e.ring_tick(app, clock, heard, sound, 512, scene, 88, shapes, 12000) >>> 0
    return { shapes: k === 0xffffffff ? -1 : k, list: take() }
  }
  const first = [...send({ on: 'size', w: 402, h: 874, top: 120, bottom: 800 }), ...send({ on: 'init', ...init })]
  return {
    e,
    app,
    send,
    tick,
    take,
    log,
    first,
    touch: (...a) => e.ring_touch(app, ...a),
    scene: () => new Float32Array(e.memory.buffer, scene, 88),
  }
}
