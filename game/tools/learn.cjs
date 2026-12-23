// Scores the beat detector against the game's own songs, whose tempo and first bar are already known.
// node game/tools/learn.cjs [beats.json from the beat tracker]   [--private]   (needs ffmpeg)
const fs = require('fs'),
  path = require('path'),
  { execFile } = require('child_process'),
  load = require('./wasm.cjs')
const repo = path.join(__dirname, '../..'),
  own = process.argv.includes('--private'),
  folder = path.join(repo, own ? 'private/songs' : 'docs'),
  text = fs.readFileSync(path.join(repo, own ? 'private/songs.blood' : 'game/songs.blood'), 'utf8'),
  beats = process.argv.slice(2).find((x) => x !== '--private')
const songs = [
  ...text.matchAll(
    /id: "([^"]+)", name: "([^"]+)".*?file: "([^"]+)"\s+bpm: ([\d.]+).*?lead: (-?[\d.e-]+), length: ([\d.]+), bars: (\d+)/gs,
  ),
].map((m) => ({ id: m[1], name: m[2], file: m[3], bpm: +m[4], lead: +m[5], bars: +m[7] }))
const pcm = (f) =>
  new Promise((ok, no) =>
    execFile(
      'ffmpeg',
      ['-v', 'error', '-i', f, '-ac', '1', '-ar', '11025', '-f', 'f32le', '-'],
      { encoding: 'buffer', maxBuffer: 1 << 28 },
      (e, o) => (e ? no(e) : ok(o)),
    ),
  )
module.exports = { songs, pcm }
if (require.main === module)
  (async () => {
    const { e } = load(),
      all = await Promise.all(
        songs.map(async (s) => {
          for (const x of ['.wav', '.mp3']) {
            const f = path.join(folder, s.file + x)
            if (fs.existsSync(f)) return pcm(f)
          }
          return null
        }),
      )
    const heard = beats ? JSON.parse(fs.readFileSync(beats)) : {},
      put = (a) => {
        const f = Float32Array.from(a || []),
          p = e.blood_alloc(f.length * 4 + 4, 16) >>> 0
        new Float32Array(e.memory.buffer, p, f.length).set(f)
        return [p, f.length]
      }
    let good = 0,
      bar = 0,
      n = 0
    songs.forEach((s, i) => {
      const b = all[i]
      if (!b) return console.log(s.name, 'no file')
      n++
      const count = b.length >> 2,
        at = e.blood_alloc(count * 4, 16) >>> 0
      new Uint8Array(e.memory.buffer).set(b.subarray(0, count * 4), at)
      const B = put(heard[s.id]?.beats),
        K = put(heard[s.id]?.downs),
        out = e.blood_alloc(4096, 16) >>> 0,
        t = performance.now(),
        len = e.ring_learn(at, count, ...B, ...K, out, 4096) >>> 0,
        ms = performance.now() - t,
        g = JSON.parse(Buffer.from(e.memory.buffer, out, len).toString())
      e.blood_free(at, count * 4)
      if (!g) return console.log(s.name.padEnd(28), 'nothing found')
      if (s.id.includes('fast') || s.bpm >= 160) s.bpm /= 2
      const beat = 60 / s.bpm,
        ratio = g.bpm / s.bpm,
        off = (g.lead - s.lead) / beat,
        slip = off - Math.round(off),
        same = Math.abs(ratio - 1) < 0.002,
        on = same && Math.abs(slip) * beat < 0.05,
        down = on && ((Math.round(off) % 4) + 4) % 4 === 0
      good += on
      bar += down
      console.log(
        s.name.padEnd(28),
        s.bpm.toFixed(2).padStart(7),
        g.bpm.toFixed(2).padStart(7),
        same ? '' : 'x' + ratio.toFixed(3),
        on ? 'beat ok' : 'beat off ' + (slip * beat * 1000).toFixed(0) + 'ms',
        down ? 'bar ok' : on ? 'bar +' + (((Math.round(off) % 4) + 4) % 4) : '',
        ms.toFixed(0) + 'ms',
        g.sure ? 'sure' : 'unsure',
        JSON.stringify(g.plan),
      )
    })
    console.log(`tempo and beat ${good}/${n}, bar ${bar}/${n}`)
  })()
