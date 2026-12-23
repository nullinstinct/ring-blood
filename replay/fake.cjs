// Makes a recording without a browser: a fake player taps circles in the WebAssembly game.
// node replay/fake.cjs OUT.tape [ring.wasm] [seconds] [song seed]
const fs = require('fs'),
  path = require('path'),
  [, , to, wasm = path.join(__dirname, '../game/ring.wasm'), secs = 96, seed = 7] = process.argv
const e = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(wasm)), {}).exports
e.__wasm_call_ctors?.()
const enc = new TextEncoder(),
  app = e.ring_new_recorded(+seed),
  A = (n) => e.blood_alloc(n, 16) >>> 0,
  cap = 1 << 21
const out = A(cap),
  snd = A(512),
  scene = A(352),
  shapes = A(192000),
  dots = A(4096),
  by = (p, k) => new Uint8Array(e.memory.buffer, p, k)
let now = 1000,
  n = 0,
  taps = 0
const send = (o) => {
  const b = enc.encode(JSON.stringify({ now, epoch: 1.7e12 + now, rid: (++n).toString(16).padStart(16, '0'), ...o })),
    p = A(b.length)
  by(p, b.length).set(b)
  e.ring_event(app, p, b.length)
  e.blood_free(p, b.length)
  e.ring_commands(app, out, cap)
}
send({ on: 'size', w: 402, h: 874, top: 120, bottom: 800 })
send({ on: 'init' })
send({ on: 'click', from: 'lab', act: 'play', i: '', j: '', x: 0 })
send({ on: 'loaded' })
const done = new Map()
let cost = 0
for (let i = 0; i < secs * 60; i++) {
  now += 1000 / 60 + Math.sin(i) * 2
  const t = i / 60
  const s = by(snd, 512)
  for (let j = 0; j < 512; j++) s[j] = Math.max(0, 150 - j / 3 + 80 * Math.sin(i / 9 + j / 40))
  const a = performance.now(),
    k = e.ring_tick(app, now, t, snd, 512, scene, 88, shapes, 48000) >>> 0
  cost += performance.now() - a
  e.ring_commands(app, out, cap)
  if (k === 0xffffffff) continue
  const d = e.ring_dots(app, dots, 1024) >>> 0,
    v = new Float32Array(e.memory.buffer, dots, d * 4).slice()
  for (let j = 0; j < d; j++) {
    const [x, y, due] = v.slice(j * 4, j * 4 + 4),
      key = x + ',' + y
    if (due > 8 || due < -60 || now - (done.get(key) || 0) < 250) continue
    done.set(key, now)
    if (++taps % 9 === 0) continue
    e.ring_touch(app, 0, 100 + taps, x, y, t)
    e.ring_touch(app, 2, 100 + taps, x, y, t)
  }
}
send({ on: 'stop' })
const size = e.ring_tape(app, 0, 0) >>> 0,
  p = A(size)
if (e.ring_tape(app, p, size) >>> 0 !== size) throw Error('tape')
const gz = require('zlib').gzipSync(by(p, size))
fs.writeFileSync(to, gz)
console.log(
  `${taps} circles, ${(cost / secs / 60).toFixed(3)} ms a frame, ${(size / 1e6).toFixed(1)} MB, ${(gz.length / 1e6).toFixed(2)} MB saved`,
)
