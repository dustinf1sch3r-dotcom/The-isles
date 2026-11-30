# The Isles

A game of tribal realms that settle a land and grow, over the generations, into a kingdom.

This is the first step: a top-down pixel-art map of a coastal village, made fresh from a seed, that you can pan and pinch-zoom. There is no play yet.

## Run it locally

Any static server from the repo root, for example:

    python3 -m http.server

then open http://localhost:8000/ (add `?seed=2` for another map). On an iPhone it can be added to the home screen from GitHub Pages.

## Files

- `index.html` – page shell, styles, import map for three.js
- `src/rand.js` – seeded random numbers and value noise
- `src/world.js` – builds the map data from a seed (tiles, roads, houses, trees, windmill, dock, boat)
- `src/art.js` – draws all the pixel art in code
- `src/main.js` – scene, camera, touch and mouse input, draw loop
- `lib/` – three.js (vendored)
- `sw.js`, `manifest.webmanifest`, `icon-*.png` – home-screen web app
- `tools/shot.js` – screenshots and input checks with Playwright
- `old/` – the previous game, kept as it was
