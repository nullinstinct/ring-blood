// Keeps the plays that players chose to share. Three requests, all text: /join, /play and /forget.
// Blood decides what a play is (gate.blood). This file only counts, stores and deletes.

const DAILY = { joins: 3, network: 300, player: 100, site: 2000 }
const BIGGEST = 65536

const today = () => new Date().toISOString().slice(0, 10)
const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
const hash = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 32)
const random = () => hex(crypto.getRandomValues(new Uint8Array(16)))

/** The body as text, or null when it is too big. Stops reading as soon as it is. */
async function read(request) {
  const parts = []
  let size = 0
  for await (const part of request.body ?? []) {
    size += part.length
    if (size > BIGGEST) return null
    parts.push(part)
  }
  return new Blob(parts).text()
}

/** One more of something today. False, and nothing written, when that is over the limit. */
async function allow(db, what, most) {
  const row = await db
    .prepare('INSERT INTO counts VALUES (?1, ?2, 1) ON CONFLICT DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n')
    .bind(today(), what, most)
    .first()
  return row !== null
}

/** Today's name for the sender's network. It cannot be turned back into an address once the day's salt is gone. */
async function network(db, request) {
  const day = today()
  await db.prepare('INSERT OR IGNORE INTO salts VALUES (?1, ?2)').bind(day, random()).run()
  const { salt } = await db.prepare('SELECT salt FROM salts WHERE day = ?1').bind(day).first()
  const ip = request.headers.get('CF-Connecting-IP') ?? ''
  // One home owns a whole block of IPv6 addresses, so only the first half counts.
  const part = ip.includes(':') ? [...ip.split('::')[0].split(':'), 0, 0, 0, 0].slice(0, 4).join(':') : ip
  return hash(salt + part)
}

export function server(wasm) {
  let gate
  function isPlay(text) {
    try {
      gate ??= new WebAssembly.Instance(wasm, {}).exports
      const raw = new TextEncoder().encode(text)
      const at = gate.blood_alloc(raw.length, 16) >>> 0
      new Uint8Array(gate.memory.buffer, at, raw.length).set(raw)
      const ok = gate.gate_play(at, raw.length) === 1
      gate.blood_free(at, raw.length)
      return ok
    } catch {
      gate = undefined
      return false
    }
  }

  async function answer(request, env) {
    const db = env.DB
    const path = new URL(request.url).pathname
    if (request.method !== 'POST' || !['/join', '/play', '/forget'].includes(path)) return [404, 'nothing here']
    if (request.headers.get('Origin') !== env.SITE) return [403, 'wrong site']
    const text = await read(request)
    if (text === null) return [413, 'too big']

    if (path === '/join') {
      const from = await network(db, request)
      if (!(await allow(db, 'join ' + from, DAILY.joins))) return [429, 'too many new players']
      const key = random()
      await db.prepare('INSERT INTO players VALUES (?1, ?2)').bind(await hash(key), today()).run()
      return [200, key]
    }

    const key = text.slice(0, 32)
    if (!/^[0-9a-f]{32}$/.test(key)) return [400, 'no key']
    const play = text.slice(33)
    if (path === '/play' ? text[32] !== '\n' || !isPlay(play) : text.length !== 32) return [400, 'not a play']
    if (!(await allow(db, 'from ' + (await network(db, request)), DAILY.network))) return [429, 'too much today']
    const player = await hash(key)

    if (path === '/forget') {
      await db.batch([
        db.prepare('DELETE FROM plays WHERE player = ?1').bind(player),
        db.prepare('DELETE FROM players WHERE player = ?1').bind(player),
      ])
      return [200, 'forgotten']
    }

    if (!(await db.prepare('SELECT 1 FROM players WHERE player = ?1').bind(player).first())) return [401, 'unknown player']
    if (!(await allow(db, 'player ' + player, DAILY.player))) return [429, 'too much today']
    if (!(await allow(db, 'site', DAILY.site))) return [429, 'full today']
    const [, id, rev] = play.split(' ')
    await db
      .prepare(
        'INSERT INTO plays VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO UPDATE SET rev = excluded.rev, play = excluded.play WHERE excluded.rev > plays.rev',
      )
      .bind(player, id, +rev, today(), play)
      .run()
    return [200, 'kept']
  }

  return {
    async fetch(request, env) {
      const [status, text] = await answer(request, env)
      return new Response(text, { status, headers: { 'Access-Control-Allow-Origin': env.SITE, 'Cache-Control': 'no-store' } })
    },
    async scheduled(event, env) {
      const old = (table) => env.DB.prepare(`DELETE FROM ${table} WHERE day < ?1`).bind(today())
      await env.DB.batch([old('counts'), old('salts')])
    },
  }
}
