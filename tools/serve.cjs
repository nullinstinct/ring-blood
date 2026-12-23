// Standalone local server: serves docs/ (static site + ring.wasm). `node tools/serve.cjs [port] [host]`
const http = require('http'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', 'docs')
const type = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.bin': 'application/octet-stream',
}
const port = +process.argv[2] || 8191
const host = process.argv[3] || '127.0.0.1'
http.createServer((q, r) => {
  const name = path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^\/+/, '') || 'index.html'
  const at = path.join(root, name)
  if (name.includes('..') || q.method !== 'GET' || !fs.existsSync(at) || !fs.statSync(at).isFile()) { r.writeHead(404); return r.end() }
  r.writeHead(200, { 'Content-Type': type[path.extname(at)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  fs.createReadStream(at).pipe(r)
}).listen(port, host, () => console.log(`http://${host}:${port}`))
