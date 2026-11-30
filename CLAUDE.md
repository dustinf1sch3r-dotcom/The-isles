# The Isles – notes for agents

Read this instead of re-reading the codebase. README.md has the player-facing summary.

## The game

A tribal band or village grows, over generations, into a settled realm and then a kingdom.
Managed at tribe or nation scale: population is counted in aggregate (age bands), never as
households, families or named folk. Three starts: farming village, fishing hamlet, wandering
band (hunts over its grounds, may settle and found a village). `?start=farm|fish|band` skips
the choice, `?seed=N` picks another map.

Done so far: map, population and food, resources, crafting, copper then iron, tracks, placement.
Next on the roadmap: trade. In flight: PR #46 (villagers at work on the map when zoomed in).

## Tech

- No build step. `index.html` loads ES modules from `src/` and three.js from `lib/` through an
  import map. All paths relative (the site lives at /The-isles/ on GitHub Pages).
- Run: `python3 -m http.server` from the repo root, open http://localhost:8000/.
- Balance check: `node tools/simcheck.mjs` runs the sim headless over several seeds and starts
  (growth targets, determinism, save and resume). Must exit 0 after any sim change.
- Screens and input: `node tools/shot.js <outdir>` (Playwright) takes screenshots and checks drag,
  pinch, wheel and taps; exits non-zero on console errors. Run before committing and look at the shots.
- Save key is `isles2.sim` (src/main.js). Keys 'the-isles', 'the-isles.save', 'the-isles.meta'
  belong to the old game: never use them.
- When adding files, add them to FILES in `sw.js` and bump its cache name (`the-isles-vN`).

## File map

- `src/rand.js` seeded RNG and value noise. World generation uses only this, never Math.random.
- `src/world.js` map from a seed: 96x96 tiles of 16 px, grass/water/forest, roads, houses, trees,
  windmill, dock, boat, deposits (stone, clay, copper, bog iron, iron rock).
- `src/sim.js` the settlement, one season per `step()`. No DOM; runs under node. All the tuning
  constants are at the top (rates, crews, costs, seasonal multipliers, death and birth rates).
  Placement rules live here too (`whyNotFarm`, `whyNotWork`, `groundFree`, `nearestSpot`).
- `src/tracks.js` dirt tracks from each work or building to the nearest road (route + smoothing, no DOM).
- `src/art.js` all pixel art, drawn in code (fields by season, tents, works, buildings, workshops).
- `src/ui.js` start screen, top bar, bottom bar, the ledger, banners, player wording.
- `src/main.js` scene, orthographic camera, touch/mouse input, draw loop, save and load.
- `tools/` the two check scripts above. `old/` the previous game: never touch it.

## Core sim loop (`stepSettlement` in sim.js, in this order each season)

1. Weather (spring); felled woods regrow (stumps, saplings, trees after ~40 years).
2. Hands: labour from age bands Babes, Children, Grown, Older, Elders (labour 0/0.3/1/1/0.3).
3. Tools wear (iron, then copper, then plain); worn tools slow every field and work.
4. Fields (sow, tend, reap), herd, fishing.
5. Big builds (granary, longhouse, workshops, bloomery): paid from store, raised spring/summer
   by 8 hands, found before works get hands.
6. Workshops before gathering works, so raw goods get worked up first. Order: smithy, weaving
   shed, tannery. Works then take crews in the order they were set; none while food is short;
   a work rests when its store is full.
7. Clothing for a year's wear (cloth, then leather, else homemade and wasteful); foraging.
8. Harvest, eating (perishables first, then grain at the ration: Lean/Careful/Full), pots, spoiling.
9. Clothing wear, firewood (cooking first, then warmth), births, deaths (age, childbirth,
   sickness, hunger, cold), outbreaks, new houses when crowded, ageing.

Chains: wood, stone, clay, hides, wool from works and herd. Tannery: hides to leather (near water).
Weaving shed: wool to cloth. Smithy: wood to charcoal, copper ore to bars and copper tools, plain
tools. After 20 copper tools a bloomery can be built and bog pits dug in wet ground (bog iron);
after 20 iron tools iron mines can be sunk in iron rock. Every work and building gets a track to
the road; new homes go up along roads and tracks; tracks may pass through cottages.

## Art and text

- Original top-down pixel art, drawn in code, muted and organic; no icons, do not copy any game's art.
- Player text: plain, short, in period, no modern words.
- Phone first: the owner plays as an iPhone home-screen app. Check every screen at 390 px wide.

## Working with Dustin

- Ask design questions first, each with a suggested pick, before building.
- Work on a branch, open a PR with screenshots, and wait for Dustin's OK before merging.
- Delegate well-specified coding and research to cheaper models; check their work (run the code,
  confirm sources) and say what was and was not verified.
