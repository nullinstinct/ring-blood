// The whole server on a real SQLite database: what it keeps, what it refuses, and how far one sender gets.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { server } from './server.js'

const file = (name) => readFileSync(new URL(name, import.meta.url))
const wasm = new WebAssembly.Module(file('gate.wasm'))
const SITE = 'https://site.example'

/** Cloudflare's database calls, on SQLite. */
function open() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(file('schema.sql').toString())
  const bound = (text, values) => ({
    first: async () => sql.prepare(text).get(...values) ?? null,
    run: async () => void sql.prepare(text).run(...values),
  })
  const DB = {
    prepare: (text) => ({ ...bound(text, []), bind: (...values) => bound(text, values) }),
    batch: async (list) => {
      for (const one of list) await one.run()
    },
  }
  const app = server(wasm)
  const send = async (path, body, { ip = '1.1.1.1', origin = SITE, method = 'POST' } = {}) => {
    const init = { method, headers: { Origin: origin, 'CF-Connecting-IP': ip }, ...(method === 'POST' && { body }) }
    const r = await app.fetch(new Request('https://plays.example' + path, init), { DB, SITE })
    return [r.status, await r.text()]
  }
  const rows = (table) => sql.prepare(`SELECT * FROM ${table}`).all()
  return { send, rows, sql, tidy: () => app.scheduled({}, { DB }) }
}
const play = (id, rev = 1, verdict = 1) =>
  `1 ${id.toString(16).padStart(16, '0')} ${rev} paris-cc 0 1 iPhone 222012200 ${verdict} 5 R,BR+L!45,-,TL> 12,-3/8,_,.`

{
  const { send, rows } = open()
  const [status, key] = await send('/join', '')
  assert.equal(status, 200)
  assert.deepEqual(await send('/play', key + '\n' + play(1)), [200, 'kept'])
  await send('/play', key + '\n' + play(1, 3, 2))
  await send('/play', key + '\n' + play(1, 2, 3))
  assert.deepEqual(rows('plays').map((r) => r.play), [play(1, 3, 2)], 'the newest rating wins')
  assert(!JSON.stringify(['plays', 'players', 'counts', 'salts'].map(rows)).includes(key), 'the key is never stored')
  assert(!JSON.stringify(rows('counts')).includes('1.1.1.1'), 'the address is never stored')

  const [, other] = await send('/join', '')
  await send('/play', other + '\n' + play(1, 9, 3))
  assert.equal(rows('plays').length, 2, "nobody can change another player's play")
  await send('/forget', other)
  assert.deepEqual(rows('plays').map((r) => r.play), [play(1, 3, 2)], 'forget takes only your own')
  assert.equal((await send('/play', other + '\n' + play(2)))[0], 401)
}
{
  const { send, rows } = open()
  const [, key] = await send('/join', '')
  const before = JSON.stringify(rows('counts'))
  for (const [path, body, want, how] of [
    ['/play', key + '\n' + play(1), 403, { origin: 'https://evil.example' }],
    ['/play', '', 404, { method: 'GET' }],
    ['/plays', '', 404],
    ['/play', '', 400],
    ['/play', key, 400],
    ['/play', key + '\n' + play(1) + ' <script>', 400],
    ['/play', key + '\n' + play(1).replace('paris-cc', 'my-own-song'), 400],
    ['/play', key + '\n' + play(1).replace('12,', '9999,'), 400],
    ['/play', key + "\n'; DROP TABLE plays; --", 400],
    ['/play', key + '\n' + '\0'.repeat(60000), 400],
    ['/play', 'x'.repeat(70000), 413],
    ['/forget', key + key, 400],
    ['/forget', "' OR 1=1 --".padEnd(32), 400],
  ])
    assert.equal((await send(path, body, how))[0], want, `${path} ${body.slice(0, 80)}`)
  assert.equal(JSON.stringify(rows('counts')), before, 'rubbish costs no writes')
  assert.equal(rows('plays').length, 0)
}
{
  const { send, rows, sql, tidy } = open()
  const keys = []
  for (let i = 0; i < 10; i++) {
    const [status, key] = await send('/join', '', { ip: `2001:db8:1:2::${i}` })
    if (status === 200) keys.push(key)
  }
  assert.equal(keys.length, 3, 'one network can add three players a day')
  let kept = 0
  for (let i = 0; i < 400; i++) kept += (await send('/play', keys[0] + '\n' + play(i), { ip: `9.9.9.${i % 200}` }))[0] === 200
  assert.equal(kept, 100, 'one player can send a hundred plays a day')
  sql.exec("UPDATE counts SET n = 2000 WHERE what = 'site'")
  assert.deepEqual(await send('/play', keys[1] + '\n' + play(1)), [429, 'full today'])
  sql.exec("UPDATE counts SET day = '2020-01-01'; UPDATE salts SET day = '2020-01-01'")
  await tidy()
  assert.equal(rows('counts').length + rows('salts').length, 0, 'yesterday is forgotten')
  assert.equal(rows('plays').length, 100)
}
console.log('server ok')
