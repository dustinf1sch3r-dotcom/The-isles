# The Isles – notes for agents

See README.md for what the game is and the file layout.

- No build step: `index.html` loads ES modules from `src/` and three.js from `lib/` through an import map. All paths relative (the site lives at /The-isles/).
- World generation uses only the seeded RNG in `src/rand.js`, never Math.random.
- When adding files, add them to the FILES list in `sw.js` and bump its cache name.
- Storage keys 'the-isles', 'the-isles.save', 'the-isles.meta' belong to the old game: do not use them.
- The owner plays on an iPhone home-screen app: check every screen at 390 px wide.
- Run `node tools/shot.js <outdir>` before committing; it must exit 0. Look at the screenshots.
- Never touch `old/`.
- Player text: plain, short, in period, no modern words.
- Original art only: draw it in code; do not copy any game's art.
