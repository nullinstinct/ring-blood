// Loads ring.wasm in Node and calls text-in, text-out exports.
const fs = require('fs'),
  path = require('path')
module.exports = () => {
  const e = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(__dirname, '../ring.wasm'))), {})
    .exports
  e.__wasm_call_ctors?.()
  const cap = 1 << 21,
    out = e.blood_alloc(cap, 16) >>> 0,
    enc = new TextEncoder(),
    dec = new TextDecoder()
  const probe = (text) => {
    const b = enc.encode(text),
      p = e.blood_alloc(b.length, 16) >>> 0
    new Uint8Array(e.memory.buffer, p, b.length).set(b)
    const n = e.ring_probe(p, b.length, out, cap) >>> 0
    e.blood_free(p, b.length)
    return dec.decode(new Uint8Array(e.memory.buffer, out, n))
  }
  return { e, probe }
}
