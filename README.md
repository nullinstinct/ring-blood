# Ring (in Blood)

A rhythm game rewritten in [Blood](https://blood-lang.org) (`v0.0.19`) compiling to `wasm32-unknown-unknown` (0 host imports) with a ~410-line WebGL2/WebAudio browser shell.

Early WIP — the core engine is in place; mechanics, performance, and visuals are still evolving.

**Play:** https://nullinstinct.github.io/ring-blood/ · **[Watch demo video](https://nullinstinct.github.io/ring-blood/demo.mp4)**

<a href="https://nullinstinct.github.io/ring-blood/demo.mp4"><img src="docs/preview.png" alt="Ring in Blood demo" width="280"></a>

Read `main.blood`, `draw.blood`, `swarm.blood`, and `docs/blood.js` if you want to see how it fits together.

## Build & Run

Needs [Blood](https://github.com/anomalyco/blood) (`v0.0.19`), `wasm-ld` (`brew install lld`), and Node.js.

```sh
./tools/build.sh
node tools/serve.cjs
```

Open `http://127.0.0.1:8191`.

To verify:

```sh
blood check && blood test && blood lint
node tools/scores.cjs
```

## Bundled Audio (Creative Commons)

- [Paris](https://audius.co/CandyFlipRecords/michaelbm-chile-mx-frank-salassi-paris) — MichaelBM, Chile (MX) & Frank Salassi (CC BY-ND)
- [Think About It](https://audius.co/broeybeats/think-about-it) — Broey. (CC BY-NC-SA)
- [Do You Right](https://audius.co/madjinbea/do-you-right-87980) — Madjin Bea (CC BY-ND)

## License

MIT (code). Bundled tracks remain under their respective Creative Commons licences above.
