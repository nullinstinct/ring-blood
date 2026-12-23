// Plays a whole song in Node, checks the score is saved, survives a reload and can be cleared.
const drive = require('./drive.cjs'),
  assert = require('assert')
const song = (g) => {
  g.send({ on: 'click', from: 'v', act: 'play' })
  assert(g.send({ on: 'loaded' }).some((x) => x[0] === 'start'))
  const out = g.e.blood_alloc(1024, 16) >>> 0,
    saved = []
  let id = 0
  for (let i = 0; i < 14000; i++) {
    const t = i / 60,
      r = g.tick(t, 1000 / 60)
    for (const c of r.list) if (c[0] === 'store' && c[1] === 'scores') saved.push(c[2])
    if (r.shapes < 0 && i > 10) break
    const n = g.e.ring_dots(g.app, out, 256) >>> 0,
      f = [...new Float32Array(g.e.memory.buffer, out, n * 4)]
    for (let j = 0; j < n; j++)
      if (f[j * 4 + 2] <= 0) {
        g.touch(0, ++id, f[j * 4], f[j * 4 + 1], t)
        g.touch(2, id, f[j * 4], f[j * 4 + 1], t)
      }
  }
  return saved
}
const g = drive(),
  saved = song(g)
assert.equal(saved.length, 1)
const run = JSON.parse(saved[0]).runs[0]
console.log('saved', run)
assert(run.score > 50000)
const h = drive({ scores: saved[0] }),
  view = h.send({ on: 'click', from: 'lab', act: 'board' }).find((x) => x[0] === 'view')[1]
assert(view.includes(run.score.toLocaleString('en')))
assert(h.send({ on: 'click', from: 'lab', act: 'clearScores' }).some((x) => x[0] === 'ask'))
const wiped = h.send({ on: 'answer', id: 'clearScores', v: '' })
assert(wiped.some((x) => x[0] === 'store' && x[2] === '{"runs":[]}'))
for (const bad of ['{', '{"runs":[{"score":"x"}]}', '{"runs":5}'])
  assert(drive({ scores: bad }).first.some((x) => x[0] === 'view'))
const v = drive(),
  b = (id) => v.send({ on: 'reply', id: 'build', status: 200, body: JSON.stringify({ 'blood.html': id }) })
assert(!b('a').length && !b('a').length)
assert.equal(b('b')[0][0], 'reload')
console.log('scores and self-refresh ok')
