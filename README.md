# The Isles

A game of tribal realms that settle a land and grow, over the generations, into a kingdom.

A top-down pixel-art map of a coastal village, made fresh from a seed, that you can pan and pinch-zoom. The village lives season by season: folk are born, grow old and die, and eat what the fields, the sea, the herd and the woods give. You break or abandon fields, set woodcutters' camps, quarries, clay pits and copper mines on the stone, clay and copper each land holds, raise a granary or a longhouse, and set the rations. A tannery, a weaving shed and a smithy turn hides into leather, wool into cloth, and wood and copper ore into charcoal, copper and copper tools; once the smith has made twenty copper tools a bloomery can be built by the smithy, bog pits dug in the wet ground for bog iron, and, after twenty iron tools, iron mines sunk in the red-streaked rock; folk wear out their clothing and tools season by season, go ragged and feel the cold without the one, and work slower without the other. Folk burn firewood through the winter and suffer cold without it; felled woods grow back over the years; houses are built from wood as the folk need room. Each work and building gets a dirt track trodden to the nearest road or path, and new homes go up along the roads and tracks. A new game begins as a farming village, a fishing hamlet, or a wandering band that hunts over its grounds and may settle and found a village (`?start=farm|fish|band` skips the choice).

## Run it locally

Any static server from the repo root, for example:

    python3 -m http.server

then open http://localhost:8000/ (add `?seed=2` for another map). Played with mouse and keyboard on a computer; Esc opens the game menu.

## Files

- `index.html` – page shell, styles, import map for three.js
- `src/rand.js` – seeded random numbers and value noise
- `src/world.js` – builds the map data from a seed (tiles, roads, houses, trees, windmill, dock, boat, and deposits of stone, clay, copper, bog iron and iron rock)
- `src/tracks.js` – tracks from the works and buildings to the roads: a route over the tiles, smoothed (no DOM)
- `src/sim.js` – the settlement, one season at a time: folk in age bands, food and goods, works, buildings and workshops, clothing and tools, firewood, felling and regrowth, births and deaths (no DOM; runs under node)
- `src/art.js` – draws all the pixel art in code: fields by season, tents, hearth, the band's grounds, rock and clay, quarries, pits, mines, bog iron and iron rock, bog pits, camps, felled woods, granary, longhouse, tannery, weaving shed, smithy and bloomery
- `src/ui.js` – start screen, top bar, bottom bar, the ledger and banners
- `src/main.js` – scene, camera, mouse and keyboard input, draw loop
- `lib/` – three.js (vendored)
- `sw.js`, `manifest.webmanifest`, `icon-*.png` – home-screen web app
- `tools/shot.js` – screenshots and input checks with Playwright
- `tools/simcheck.mjs` – runs the settlement headless for several seeds and checks it grows, holds or shrinks as it should
- `old/` – the previous game, kept as it was
