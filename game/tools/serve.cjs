// Local test server for the page in web/, ring.wasm and the songs. `node game/tools/serve.cjs [port] [host] [--private]`
// PLAYS=address, in the environment, is where shared plays go. Without it, sharing is off here.
// --private plays the personal songs instead. It needs the build that private/serve.sh makes.
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  repo = path.join(__dirname, '../..'),
  own = process.argv.includes('--private')
const [port = 8191, host = '127.0.0.1'] = process.argv.slice(2).filter((x) => x !== '--private')
const type = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.mjs': 'text/javascript',
}
// Each folder with what may be served from it.
const from = own
  ? [
      ['private/build/site/play', /./],
      ['private/build/site', /./],
    ]
  : [
      ['game/web', /./],
      ['game', /^ring\.wasm$/],
      ['docs', /^(index\.html|auto\/[\w-]+\.mp3|home\/.+)$/],
    ]
http
  .createServer((q, r) => {
    const name = path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^\/+/, '') || 'index.html'
    const at = from
      .filter((f) => f[1].test(name))
      .map((f) => path.join(repo, f[0], name))
      .find((f) => !name.includes('..') && fs.existsSync(f) && fs.statSync(f).isFile())
    if (!at || q.method !== 'GET') {
      r.writeHead(404)
      return r.end()
    }
    r.writeHead(200, {
      'Content-Type': type[path.extname(at)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    if (name === 'blood.html') {
      return r.end(fs.readFileSync(at, 'utf8').replace(/data-plays="[^"]*"/, `data-plays="${process.env.PLAYS || ''}"`))
    }
    fs.createReadStream(at).pipe(r)
  })
  .listen(+port, host, () => console.log(`http://${host}:${port}`))
