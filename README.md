# Ring (in Blood)

A rhythm game rewritten in [Blood](https://blood-lang.org) (`v0.0.19`) compiling to `wasm32-unknown-unknown` (0 host imports) with a ~490-line WebGL2/WebAudio browser shell.

Early WIP — the core engine is in place; mechanics, performance, and visuals are still evolving.

**Play:** https://nullinstinct.github.io/ring-blood/ · **[Watch demo video](https://nullinstinct.github.io/ring-blood/demo.mp4)**

<a href="https://nullinstinct.github.io/ring-blood/"><img src="docs/preview.png" alt="Ring in Blood: a double that is tapped twice" width="280"></a>

Read `game/main.blood`, `game/draw.blood`, `game/swarm.blood`, and `game/web/blood.js` if you want to see how it fits together.

## Build & Run

Needs [Blood](https://github.com/anomalyco/blood) (`v0.0.19`), `wasm-ld` (`brew install lld`), and Node.js.

```sh
sh game/tools/build.sh
node game/tools/serve.cjs
```

Open `http://127.0.0.1:8191`.

To verify:

```sh
sh check.sh
node game/tools/scores.cjs
```

## Sharing plays

Off unless you say yes. After you rate a play, the game asks once if it may share rated plays. A shared play holds your rating, the song and its map, how early or late you tapped, and phone or computer. It never holds your name, your notes or your own songs. The song menu can stop sharing and delete everything you sent.

The server in `server/` reads each play with the same Blood code that wrote it (`plays/`) and refuses anything else. In the report (`crowd/`) each player has one vote, however much they send.

## The tools around it

Also written in Blood, and possibly more useful to you than the game. Measured on an M1 Pro with Blood 0.0.19.

| | What it does | Try it |
|---|---|---|
| **Flight recorder** (`tape/`, `replay/`) | Records everything that goes into the WebAssembly game, then replays it in a **native** build and compares every step. A 96-second run replays in 0.2 s and matches exactly | `bin/replay replay/saved/*.tape` |
| **Random players** (`attack/`) | Seeded players press any button, tap badly and reload damaged saves. They found two real crashes. The same seed always does the same thing | `bin/attack 40 1` |
| **Random rules** (`game/verify_tests.blood`) | Blood's own `verify` package: any moves, laid anywhere, must make a playable map | `blood test -k 'any moves'` |
| **Exhaustive rule** (`game/rules_tests.blood`) | Tries every possible four-beat row against a second, slow and obvious version of the comfort rule | `blood test -k 'every row'` |
| **Proof of the pages** (`game/pages_tests.blood`) | `verify`'s model checker opens every page of the real game, presses every button and follows every link: 7 places, 164 ways on. It proves that none is dead and that every page leads home | `blood test -k page` |
| **Front page** (`home/`) | The round menu, laid out and drawn by Blood's `ui` and `ui.web` packages | `sh home/build.sh` |

`sh check.sh` builds the tools into `bin/` and runs all of it except the homepage build.

To record your own run, add `?record` to the address, play, and press **Save recording**.

**Limits:** a replay covers game logic and drawing data. It says nothing about sound, the GPU or touch delay. The proof covers each page as a first visit shows it; the random players check links on the screens after that.

Working on this with a coding agent? [AGENTS.md](AGENTS.md) has the short version.

## Bundled Audio (Creative Commons)

- [Paris](https://audius.co/CandyFlipRecords/michaelbm-chile-mx-frank-salassi-paris) — MichaelBM, Chile (MX) & Frank Salassi (CC BY-ND)
- [Think About It](https://audius.co/broeybeats/think-about-it) — Broey. (CC BY-NC-SA)
- [Do You Right](https://audius.co/madjinbea/do-you-right-87980) — Madjin Bea (CC BY-ND)

## License

MIT (code). Bundled tracks remain under their respective Creative Commons licences above.
