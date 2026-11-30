# The Isles

A game of tribal realms that settle a land and grow, over the generations, into a kingdom.

A top-down pixel-art map of a coastal village, made fresh from a seed, that you can pan and pinch-zoom. The village lives season by season: folk are born, grow old and die, and eat what the fields, the sea, the herd and the woods give. You break or abandon fields and set the rations. A new game begins as a farming village, a fishing hamlet, or a wandering band that hunts over its grounds and may settle and found a village (`?start=farm|fish|band` skips the choice).

## Run it locally

Any static server from the repo root, for example:

    python3 -m http.server

then open http://localhost:8000/ (add `?seed=2` for another map). On an iPhone it can be added to the home screen from GitHub Pages.

## Files

- `index.html` – page shell, styles, import map for three.js
- `src/rand.js` – seeded random numbers and value noise
- `src/world.js` – builds the map data from a seed (tiles, roads, houses, trees, windmill, dock, boat)
- `src/sim.js` – the settlement, one season at a time: folk in age bands, food stores, births and deaths (no DOM; runs under node)
- `src/art.js` – draws all the pixel art in code: fields by season, tents, hearth, the band's grounds
- `src/ui.js` – start screen, top bar, bottom bar, the ledger and banners
- `src/main.js` – scene, camera, touch and mouse input, draw loop
- `lib/` – three.js (vendored)
- `sw.js`, `manifest.webmanifest`, `icon-*.png` – home-screen web app
- `tools/shot.js` – screenshots and input checks with Playwright
- `tools/simcheck.mjs` – runs the settlement headless for several seeds and checks it grows, holds or shrinks as it should
- `old/` – the previous game, kept as it was
