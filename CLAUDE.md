# The Isles – notes for agents

Read this instead of re-reading the codebase. README.md has the player-facing summary.

## The game

You are the tribe's headman, inherited from your father; your child inherits after you. Keep the tribe prospering or
they overthrow you (game over). The game centres on FAMILIES: individual -> family -> clan -> tribe -> nation (later).
Design doc and phased roadmap: https://claude.ai/artifact/7k3gAdnwb2uEdpuHoBy5qA (Dustin 2026-12-03). The revamp is
built behind `?revamp=1`; the old systems still in the code (see 'Legacy systems') run without it until replaced.
Roadmap: 1 region, fog, headman; 2 families and clans with the family panel; 3 grain due, market, land;
4 needs and goods tiers; 5 loyalty and rule; 6 encounters and the horse; 7 satellites and trade; 8 town (reeve at 600,
tiers 3-4, silver); 9 characters, soldiers, war, nation. Phases 2 and 4 (with stores and market) run in parallel threads.

## Tech

- No build step. `index.html` loads ES modules from `src/` and three.js from `lib/` through an
  import map. All paths relative (the site lives at /The-isles/ on GitHub Pages).
- Run: `python3 -m http.server` from the repo root, open http://localhost:8000/.
- Balance check: `node tools/simcheck.mjs` runs the sim headless over several seeds and starts
  (growth targets, determinism, save and resume). Must exit 0 after any sim change.
- Screens and input: `node tools/shot.js <outdir>` (Playwright, 1440x900) takes screenshots and checks drag,
  wheel, clicks, keys, the Esc menu and save slots; exits non-zero on console errors. Run before committing and look at the shots.
- Save keys (src/main.js): `isles2.sim` is the running autosave, `isles2.slot1`..`3` the menu's save slots
  ({savedAt, label, sim}), `isles2.settings` the menu settings. Loading a slot writes it to `isles2.sim` and reloads with its `?seed=`. Keys 'the-isles', 'the-isles.save', 'the-isles.meta'
  belong to the old game: never use them.
- Load time: `node tools/loadtime.js [runs]` times a new game per start (headless WebGL is software, so frames run slow).
- When adding files, add them to FILES in `sw.js` and bump its cache name (`the-isles-vN`).

## File map

- `src/rand.js` seeded RNG and value noise. World generation uses only this, never Math.random.
- `src/world.js` map from a seed: 96x96 tiles of 16 px, grass/water/forest, roads, houses, trees,
  windmill, dock, boat, deposits (stone, clay, copper, bog iron, iron rock). `generateWorld(seed, land)` builds on a region
  site's land instead (main roads toward the nearest villages, rivers forded, houses kept off water, deposits from the plan);
  such a world also has `soil`, `rock` (crags: no fields, buildings or trees), `moor`, `wkind` (1 sea, 2 lake, 3 river), `site`.
  `world.dock` is null inland, else {x, y, dir}: dir 1 water to the east, -1 to the west (dock and boats mirrored).
- `src/region/gen.js` the two isles from a seed (rivers cut valleys, villages sited by livelihood); `src/region/sites.js` each
  village's kind, size, plenty and short, likely trade, the three marked starts and their first neighbours.
- `src/homeland.js` a site's land on the home map: 1 region tile = SCALE (4.8) home tiles, bilinear + noise. Sea, lakes, rivers
  (width by flow), woods, soil (fair / good deep +25% / thin and stony or moor -25% / wet ground -50%: `SOIL_YIELD`, used by
  `soilFactor` in sim.js at harvest), crags on high ground, deposits planned where the region has them (at most 4 a kind).
  Marked starts are sure of wood (700 tiles, 120 within 20 of home), stone, clay, and copper when the first neighbour has none
  (`land.added`). The village stands on the nearest ground dry for 9 (else 7, 5) tiles; a dock where open sea or lake lies E or W.
  `regionOf(seed)` caches the region (~0.5 s).
- Spare sites (living villages): gen.js `g.spare` (SPARE_GOOD/GAP/MAX, own namer and rng), profiled like sites after links and starts;
  ways.js `spareWays(g, k)` (cached, ~20 ms the first time) by the same rules; nothing of the sites or their ways changes.
- `src/rough.js` the neighbour as a rough village: numbers only (bands, store, acres, herd, flock, woods, deposits), one
  season per `stepRough` with sim.js's own rates (imported, never copied), its own rng. On the region the land caps it
  (`acresMax` = plough in reach x LAND_ACRES, new fields FIELD_GAP years apart, `fishMax`, `flockMax`); on the old map ACRES_MAX as before. `roughKinds()` the plan's table (old saves).
- `src/villages.js` the living villages: every region site is a rough village in `state.neighbours` (`settleWorld`, on new games and old saves;
  `state.living`), each with `site` or `spare`, x/y, its way from home (`far` when none), `links` to villages within LINK_DAYS 9, `helped`/`refused`
  (id 0 is us), `dealt`, `fedYears`, `founded`. `stepWorld` (from stepNeighbours, after every village steps): trade between villages in summer
  (`deal`, up to RUNS 2 for what each lacks most, worth by scarcity via trade.js `offer`, links wear), hunger asks to the strongest near
  neighbour (`whoIsAsked`: `'home'` sets `askHome`, then trade.js puts the ask to the player), daughters (`outgrown`: 85+ folk, fields at the
  land's limit, two years in five fed under 0.92, 25 years apart; `sendParty`: 25 folk to the best empty spare or ruin within 5 days),
  ruins (never resettled on their own on the region), news (`state.news`; banners only for villages we trade with, `tradedWith`).
  `wayAt(g, A, B)` any two places. `tools/worldcheck.mjs [years]` runs five region worlds 200 years (alive, sizes differ, daughters,
  trade between villages, growth bounds, determinism, save/resume, old saves, ms a season).
- `src/knowledge.js` what the player knows (no DOM): `state.known` {rev, seen (base64 bitset of region tiles), vill {id: {year, how, snap}},
  scouts, live, pedlar}. `knowInit` (from ensureNeighbours), `stepKnowledge` (after stepWorld), `seenMask`, `knownRev`, `knownOf(state, nb)`
  (null, or live numbers, or the snapshot with year and how: seen / trade / word), `isKnown` (villages.js `knownVillages` uses it),
  `depositsSeen`, `scoutPlan`/`sendScout`/`scoutsOut`; scouts walk `footPath(g, from, to)` (ways.js) and take a grown hand (`st.away`, sim.js).
  Old-map games have no `state.known`: everything is known.
- `src/livingmap.js` the living map, drawn in the home scene with the same camera: region tile -> data units `toData` (SCALE x TILE a tile,
  lined up with the home map), landArt as iso ground under the home map, a fog canvas, borders (home holds its square, others a round
  REACH, nearest wins), each known village as its own block group (cottages/huts or ruin stumps, field and walled pasture patches,
  boats, smoke) scaled up as the view draws back (`scaleUp` = homeFit / scale, max 12), walkers/boats on the ways (villages' deals the season
  after, our runs, daughter parties, scouts; others' only on seen land), HTML labels, `pick` for taps. main.js: `regionSteps()` below
  `isoFit` (whole land, /6, /2.5), `inRegion()`, M (`toggleRegion`), `regionTap` (village or land banner, or a scout ask in fog).
- `src/look.js` visit view (Dustin 2026-12-02): `syncLook(sim, nb, world)` lays a rough village out as a home-map settlement (newSim on
  `visitWorld(seed, nb)` = homeLand(g, site or `{ spare: k }`), then fields to acres, pastures flock/8, camp, quarry, shops by folk, homes by
  houses, all through the click's toggles); what was laid is kept as `nb.look` {ops, homes} so a season only adds or takes up the newest.
  main.js `?visit=<id>` (Go there on a village's card on the living map, Home button or H back): `world` is the visited land, the home game
  steps on `homeWorld` and saves as ever; drawing goes through `D()` (the look when visiting); placing, marks and M are off.
- `src/trade.js` the first neighbour (`firstNeighbour`, from `world.neighbours[start]`, made in homeland.js by `neighbourFor`
  in sites.js), worth by scarcity (`wantOf`, `scarcity`, `worth`), trade runs (`runTrade`, `carryWant`), keeps, hunger asks
  (`answerAsk`), dying out and settling again (`stepNeighbours`). sim.js and rough.js import each other's files in a circle:
  never use a sim.js import at the top level of trade.js or rough.js (make lists lazily, as `tradeGoods()`, `roughKinds()`).
- `src/daughters.js` founding daughter villages: the party, the journey, orders, bond and breaking away (see 'Founding daughters').
- `src/voices.js` the folk's voices, the reeve and the happenings (roadmap phase 3; no DOM, own rng `state.voices.rng`, so the
  settlement's rolls are unchanged). `state.voices`: moods `m`, what is remembered `mem` (fades 0.9 a season), `why` (top reasons),
  the open card `ask`, `promises`, `reeve` {on, lean}, `log`. sim.js calls `reeveBoard` before the settlements step, `stepVoices`
  after the neighbours, and multiplies `workX` into toolX and `birthX` into births. Cards: `openCard`/`answerCard(state, i)`; a card
  still open when a season steps (headless only) lapses: a petition unanswered (-4), a happening its last answer. Happenings keep
  their answers as functions in a WeakMap; after a reload `rebuild` makes them again from the saved rng. `FX.on` false (VOICES=0 in
  simcheck) stops the moods swaying work and births.
- `src/regionmap.js` the start screen: the region map (drawing taken from proto/region/view.js), sites to pick, the three
  marked starts, what each site has plenty of and lacks, and the start buttons (fishing needs a dock). `drawRegion(..., { fog })` (the start
  screen) draws unnamed place marks, no ways, names or deposit goods. `landArt(g, part)` draws a box finer (the living map round home).
- `src/sim.js` the settlement, one season per `step()`. No DOM; runs under node. All the tuning
  constants are at the top (rates, crews, costs, seasonal multipliers, death and birth rates).
  Placement rules live here too (`whyNotFarm`, `whyNotWork`, `groundFree`, `nearestSpot`).
- `src/tracks.js` dirt tracks from each work or building to the nearest road (route + smoothing, no DOM).
- `src/art.js` all pixel art, drawn in code (fields by season, tents, works, buildings, workshops).
  Art is drawn at `RES = 4` canvas pixels per world pixel (64 px of art per 16 px tile; was 2 before the painterly look). `canvas(w, h)` scales its
  context, so drawing code works in world pixels: `put(x, y, c)` fills a world pixel, `put(x, y, c, 0.5)` one fine pixel;
  in drawWorks `put.fine(fx, fy)` takes fine coordinates. Size meshes with `sizeOf(canvas)`, never `canvas.width`, and
  copy a scaled canvas with `drawImage(c, 0, 0, w, h)`.
- `src/place.js` placing (no DOM): `placeOn` is the one path a click takes for fields, coppice, pasture, works and buildings;
  `preview` runs it on a copy and returns what would be laid (`add`, buildings with `rot`, new tracks), taken away (`drop`),
  refused (`why`) and the cottages pulled down (`gone`). The flat and iso ghosts both draw from it.
- `src/ui.js` start screen, top bar (speeds, Menu), the side panel (Works and Ledger tabs), the Esc menu, banners, player wording.
  Works tab: a line under each work (ABOUT) and a hover box with cost and rough yearly yield (`yieldWords`, from `yearYield(st, type)` in sim.js,
  which reads the sim's own rates). Ledger: Stores and Goods show 'Last year', the change over the last full year, from `lastYear.change`
  (sim notes `lastYear.stores` each winter).
- `src/woodui.js` the wooden look of the UI (`woodUI()`, called once in main.js): planks, iron bands, bolts and brass studs drawn in code
  as pixel art (2 css px an art px) into data URLs, and one style sheet whose rules win by a `html body` prefix (index.html,
  ui.js TRADE_CSS and regionmap.js keep their own rules underneath). A plank is `P` 22 css px: every line of text is P high and
  every gap, heading and button a whole number of planks, so text and breaks sit on the seams. Panels scroll their planks
  with the text (`background-attachment: local`).
- `src/main.js` scene, orthographic camera, mouse and keyboard input, draw loop, save and load, save slots, pause on great events.
  Isometric (the default; `?view=flat` for the old view): the camera looks from the south-east, 30 degrees up, so a tile is a 2:1 diamond with the map's
  north-west corner at the top. `cam.scale` is then a zoom step (`isoSteps()`: whole map, 0.25, 0.5, 1, 2, 3); at zoom 1 a world px across
  the ground is 4 screen px wide (`ISO_A`), one 64 px art pixel to a screen pixel. From zoom 1 up the canvas draws at 1/zoom size and is shown blown up with whole pixels
  (image-rendering: pixelated), and the centre snaps to whole canvas px, so pixels stay crisp and still while panning.
  All screen <-> ground sums go through `offData`/`offScreen`/`dataAt` (shot.js checks them against the GPU, `screenGL`).
  Homes, the windmill and the works' buildings stand up as blocks (`src/blocks.js`: house/box/cone/frame items in data coords,
  one merged mesh over one painted atlas, light from the west, shadows thrown down-right). drawWorks(..., { iso: true }) leaves
  out each building's standing body (ISO_BODY in art.js) and `bodiesOf(b)` gives its blocks; turns snap to the grid (`snapTurn`)
  in the drawing only, the sim keeps its turns. Yard props (racks, clamp, anvil, stacks) are also blocks or painted cards (`card` items).
  Folk and sheep stand as billboards (folk.js `place()`), trees are upright art from `src/isoart.js` (`drawTreeIso`, with
  `drawTreeShadow` laid flat), smoke and birds are upright cards (ambient.js, z set). Cottage doors go on the wall where the
  cottage's footpath leaves it (`door` on the house item). Doors (Dustin 2026-12-01): in iso each cottage turns square with its
  front toward the nearest road, lane or green (`houseFace` in footpaths(), only a half turn from its snapped turn) and its
  footpath is laid from that door (kept paths carry `d: 1`; older ones are laid again once); a road to the N or W leaves the door
  out of sight (Dustin's pick). Trees (Dustin: like the mockup) are clumps of leaves with lit caps, shaded rims and seams, pines
  ragged tiers. Upright cutouts (trees, folk) take their foot's depth (`footDepth`), so walls hide them whole, and stay in three's
  transparent list so they draw after the ground layers. drawFields and drawGround take `{ iso }`: crop rows along a grid axis
  shaded as ridges; water sits lower with an earth bank on its N and W shores. The flat view draws the same art at 64 px (no longer pixel-identical; it is to be dropped).
  Iso mills: every mill (the starting windmill and each raised) is `windmillTower` in blocks.js (round tower, red cap,
  `WINDMILL_TOP`), its sails an upright wheel on the south face from `makeSails` (main.js). Iso ghost: drawGhost(..., { iso })
  paints only the yards and track; the buildings stand as see-through blocks (`ghostBlocks`, makeBlocks `{ ghost: true }`:
  a depth-only pass first, so only the nearest faces show). `tileUnder` goes through `dataAt`.
  shot.js asks for `view=flat` on every page that names no view (its checks were written for flat); the z-* checks are iso.
- Construction (Dustin 2026-12-04): blocks.js `addFrame` draws a building being raised by progress: plot pegged and corded,
  stone sill, posts and plate, walls (far side first), rafters and ridge, roof laid from the eaves (thatch, or tile for
  granary, smithy, bakehouse), scaffold walk and ladder at the work's height; piles shrink as used. sim.js `BUILD_SEASONS`
  (granary, bakehouse, workshops 2; mill, longhouse 3; bloomery 1) at a crew of BUILD_HANDS / seasons, all year, winter at
  half pace; `bd.raised` (last season's gain) and `bd.crew`. main.js sets a non-saved `b.shown` each frame so the drawing climbs
  through the season (`__isles.shown(p)` holds it for checks); folk.js stands `crew` builders round the frame.
- `src/revamp.js` + `src/revamp/encounters.js` (?revamp=1): region, fog, headman, beasts, camps, wounds. Region ground (Dustin 2026-12-05, 'everything the same level as the village'): under the old coarse 64-tile chunks (4 px a tile, kept for the fog's land), every DT 32-tile chunk with explored land is painted by art.js `drawTerrain` (drawGround's own terrain: grass palette, tufts, soil tints, water, banks, beaches, moor, wet, crags) from `piece(L, u0, v0, n)`, a world-shaped window of the region grid (wk/gr, `L.soil` by SOIL_OF, home's own soil/moor/rock, `L.shade` value noise with home's shade copied in, `L.depth` BFS) padded PAD 2 tiles, `org` its home world px and `nseed` home's seed so noise, dither and tufts run on unbroken from the home map. Lazily, one chunk a frame (~0.5 s headless), visible first; levels LEVELS 256/512/1024/2048 px by zoom (<0.25, 0.25, 0.5, 1+), 256 kept for good, finer ones at most KEEP 40/16/6 (LRU), canvases let go on upload. Meshes transparent at renderOrder -8.45 (so they draw over the living map's parchment at -9, as the satellites do). Trees: main.js `addTrees` (art cached, textures shared) per chunk, world.js's density by tile hash, explored tiles only, none on home, in our villages' rounds (18 tiles) or within 10 px of a road out; shown only on visible chunks at zoom >= 0.25. `rv.stats()` (chunks, levels, texMB, paintMsAvg, waiting, trees); `rv.matchGround(world, u0, v0)` gives a satellite's world the region's shade, org and nseed (satview.js), so its feathered round blends into identical ground. `update(dt, camera, show, scale)`. `tools/regionperf.js` times load and frames, heap and RSS. Under ?revamp=1 livingmap.js leaves its parchment off the 384 region and never lays its finer land round home (it drew over the home map); `rv.debugChunk(u0, v0)` paints a chunk's canvas for checks. Heir hook for the families sim: `rv.onHeadmanFalls(cb)` (cb gets {why, gen, heirs, name}; returns an unsubscribe), `rv.headman` {name (settable), heirs, gen}; `rv.treasury` meat/grain are the headman's own store (Dustin 2026-12-04: never the tribe's): main.js `rv.linkTribe(tribeOf())`
  makes them a view on the headman family's store in the families sim ('meat:1', 'wheat:1', via hook.js `purse`; encounters `setPurse`, and
  then not saved in sim.revamp, only in isles2.tribe), sets `rv.headman.name` from the family head, and on a fall calls families.js
  `headmanFalls` (the family heir by `headDies`; an emptied household passes to the biggest family of his clan, else the tribe), whose
  { name, rel } names the heir in the banner. The top bar 'Headman's store' reads `rv.treasury`.
- Houses (Dustin 2026-12-04): four tiers, blocks.js `houseItems(tier, x, y, rot, tint)`: 1 bare mud under turf, 2 unwashed daub with
  corner posts under thatch (both wood chimneys; wall `style` 'mud' / 'plain' in paintLongWall/paintGable), 3 TODAY'S COTTAGE
  (`cottageKind(14, 9, tint, true)`, never change it) with a stone chimney, 4 the cottage a storey taller on its plinth under tile,
  windows centred in the bays (only walls 12+ high get them, so the old cottages stay pixel-identical). Every chimney has a flue.
  `proto/houses/` shows them (`?nof=1` without the frames). families.js: `f.tier` (own house; longhouse 0), `HOUSE_COST` (2: 20 wood
  40 grain; 3: +15 stone, 80 grain; 4: 25 wood 20 stone 15 tile 150 grain), `HOUSE_SEASONS`, `stepHouses` each season: a family builds
  the next tier by saved wealth alone, not class (Dustin 2026-12-04): once it can pay the cost and keep HOUSE_KEEP 4 seasons of food; the grain part may be paid in any food (`payFood`), and spare goods are sold to other families for grain (`spareGoods`, `sellFor`; Dustin 2026-12-04: any goods count)
  (`f.houseWant` {tier, need, has} for the panel's 'Saving for' line); `grantNobility` (Make noble) is now standing only; `holdHouse` (panel's Hold back). Lacking goods are bought from families holding them, else for grain. `houseWorth`
  (HOUSE_WORTH, the tiers' costs) counts in `wealthOf`, so in class. withHome gives 'housing:<tier>'. main.js refreshHouses draws the
  families' houses (by id, nearest the plaza first) at their tier, a house going up as an addFrame by `f.build`; only as many homes
  (and footpaths, cottagesOf) as families with a house of their own (Dustin 2026-12-04).
- Shop work (Dustin 2026-12-04): families.js `SHOPS` adds a profession per shop (baker, weaver, dairyman, butcher, kilner,
  joiner, glassblower, forgesmith, chandler), one family to a shop and only once the headman's shop is raised (`shopFree`,
  `state.buildings` with `built`, synced by main.js before each tribe step; the panel lists only free shops). `workShop` buys the
  lacking inputs (`uses`) from other families with grain, makes at `shopTier(f)` by skill (<0.4, <0.8, else best of the shop's
  tiers) and gives the headman BUILDINGS' toll. `f.shop` {made, could (skilled, good tools, stuff enough), why[]}: the panel's
  shop line and its reasons for making less. Whole pieces (Dustin 2026-12-04): a family's store holds whole numbers;
  families.js give/take keep the part made or part used in `f.frac[g]`; shops finish whole pieces (`f.part` carries the rest), the toll too. Diggers: quarryman (stone), claydigger (clay), sanddigger (sand); herders give wool.
  Every shop may be raised from the start (`offered` returns all). `state.treasury` is a getter on the headman's family
  (`linkTreasury`, one store: dues, tolls, gifts; old saves fold their treasury in). Pots wear: POT_WEAR a head, POT_BREAK of a store.
  Bread, cheese and the butcher's meat are eaten (`EATS`); a shop pays for stuff in its wares; a shop family's son farms. Food shops (baker, dairyman,
  butcher: `hire`) work for hire: families bring grain/milk/meat and take back the better food less HIRE_FEE (up to HIRE_MAX to feed
  the shop's family). `sellWares` sells other wares for grain (buyers keep BUY_KEEP 1 season of food back). A branching son takes up quarrying when stone is worth STONE_DEAR 3+, nobody quarries and none tried in QUARRY_GAP 10 years (`state.quarryTried`). The quarry costs the headman 15 wood (buildings.js `WORK_COST`, `costOf`), bought like a building's stuff. The panel shows 'Worth N grain a head' and the next class line. `buyFood`: families that grow no food buy theirs first each season,
  paying in their goods at CRAFT_MARKUP (1.5) over the market price (no floor); `f.unsold` puts 'Short of food' in the panel. Clothing of any tier wears
  CLOTH_WEAR 0.5 a head a year; hide clothing sewn at home. Farmers 16 grain a hand (was 12; Dustin's pick, a surplus for the trades). Quarrymen a third of before. `noteWant`: house builders' and shops' asks count as market wants (state.demand), so raw goods have a price; prices run 0.1-10x worth for craft wares and raw stuff, 0.4-3x for food, tier 1 and wood; a non-hire shop's ware is worth its stuff plus HAND_SEASON (10 grain: food cheap beside craft work) a piece's work, x1.5 a tier (setCraftWorth); the headman's building buys (and refusals) too. A non-food family short of food 4 seasons running takes up farming (or woodcutting when wood is dear).
- Land (Dustin 2026-12-04, phase 3): `src/revamp/land.js`. `state.fields` [{id (plot id), soil, owner null|family id|'headman', hands}]:
  main.js `tribePlots` syncs the map's plots (the start's fields common, every field laid after the headman's own, Dustin 2026-12-04; headless the tribe keeps a field per FIELD_HANDS 4 farmer hands).
  `assignFields` each season: farmers to their own fields, then common (smallest families first), then others' (sharecropping);
  hands with no room reap OVERFLOW 0.5. `reapFields` spreads a farmer's grain by soil and gives SHARE 0.5 of what sharecroppers reap
  to the owner (the headman's half to `state.treasury`). Owned fields count in `wealthOf` at last year's harvest (`fieldWorth`, fl.last/fl.yr; Dustin 2026-12-04: an unworked field is worth nothing). `buyField` (price FIELD_PRICE_YEARS 4 x a field's year, panel's 'Buy a field'
  from the treasury); `familiesBuy` each autumn: wealthy families with BUY_SPARE 1.25 prices of spare grain and goods (`spareWorth`).
  Fields of any size (Dustin 2026-12-04): drag with the field tool (main.js `fieldDrag`, sim.js `rectPlot`/`layFieldRect`, 4-48 acres);
  a field takes a hand per ACRES_A_HAND 3 acres (`handsFor`), price and yield follow; families buy the biggest they can afford (`biggestFor`).
  Land limits (Dustin 2026-12-04): `landLimits(world)` sets `state.land` (families.js landX caps each land work) from the home map:
  farmers 1 hand / 3 soil-weighted plough tiles within 16 of the village, herders moor + grass beyond, hunters and woodcutters woods, fishers
  open water and rivers within 24 (LAND_RATE, LAND_MIN); the old map keeps fixed LAND. New tribes have woodcutters, tanners and 60+ folk (START_MIN). Births slow past CROWD_AT 0.7 of what the food works' land feeds (FOLK_A_HAND 2.5 folk a hand of LAND caps), so craft families buying food can't grow the tribe past it.
  `landMood`: sharecropping -5, common under a third -4 to families holding none. Map: boundary stones at an owned plot's corners
  (art.js `drawStones`, drawFields `opts.owned`); a field's tap names owner and workers (hook.js `fieldWords`). Top bar folk = tribe's.
- Rule (phase 5, Dustin 2026-12-04): `src/revamp/rule.js`, hooked into stepTribe (`ruleSeason` before happiness, `ruleMood`, `rulePull`
  in the loyalty pull, `ruleClans` after the clans' loyalty). Feasts (`feast(state, clan|'tribe')`, `feastCost`: 0.5 grain a head + 0.3 meat a head
  as far as the treasury has it; `f.feast` fades 0.9 a season); a tribe feast each year is the harvest feast, else each
  winter `f.slight` NO_FEAST (Dustin: the headman must feast, no exceptions). Ale: 'drink:1' (USE.drink 0.25 a head a season), Brewers (SHOPS.brewer, 'brewhouse'); +2 with, -4 without once
  past GODS_AT 100 folk or a brewhouse stands. Ale is dear (worth 4, brewer rate 1.5) so brewing pays. Shrine building + Priests (one family, `priestFree`; an empty shrine is taken up by the smallest farming family), fed a year's food from the treasury each autumn (Dustin: the headman feeds them; unfed = gods unkept);
  +3 'keeps the gods', -3 past 100 folk. Clan steps (`stepOf`, `c.step`, STEP_WORDS): GRUMBLE 45, REFUSE 35 (`c.refuse`: no dues),
  PROTEST 25, RISE 20 a whole year -> a 'rise' card (Give in / Face them down by `strength`); quarrels (DISPUTE 0.075 a season) -> a
  'dispute' card. `openRuleCard`/`answerRule`; a card unanswered by the next step takes its default. main.js shows them in the voices card
  (ui.js `on.ruleCard`), stops the clock for them and banners the clans' warnings. `tools/rulecheck.mjs`, `tools/ruleshot.js <dir>`.
- Band starts (Dustin 2026-12-04): dues are paid in each food (FOODS) at state.dues; the treasury sells food past 2 seasons
  of its own eating to families with grain (sellFor), so where grain is ample it becomes grain. Buildings are paid in any
  food (main.js `foodWorth`/`payFood`). Traders (`PROFS.trader`, `carryOut` every season, winter at half load): CARRY 60 a hand of wool/hides (light to carry, Dustin 2026-12-04)
  worth under GLUT 0.5 of PRICE, sold abroad at PRICE for grain (ABROAD_GRAIN 250 a season all told, then barter: ABROAD_GOODS 750 worth in the BARTER good dearest at home), TRADER_CUT 0.2,
  a day's food a carrier a day (TRADE_DAYS 4, `state.tradeDays`); a branching son turns trader when wool or hides fall under
  TRADER_AT 0.3 of PRICE, one trader family a TRADER_PER 100 folk. A band's herders and hunters roam BAND_ROAM 36 (land.js).
- Satellites (Dustin 2026-12-04): `src/revamp/satellites.js` (no DOM). `sendFamilies(home, fams, place {key, u, v, name, days, by}, main, land)` moves
  families (store, clan, skill) into a nested tribe (`newTribe` seeded from home's seed + id, own counted rngs; the largest family leads and its
  store is the village's treasury; all take the MAIN work, the leader keeps a food work, and feeds main-work families as their wage).
  Kept in `home.satellites` (non-enumerable, `satsOf`), saved beside the tribe in isles2.tribe (`sats`, saveSatellites/loadSatellites).
  `stepSatellites(home, { freeSpot, landFor })` after stepTribe (hook.js): harvest feast by the leader, stepTribe, orders {good, n, dir home|out} carried
  between home.treasury and the leader's store (the leader buys the goods from his families; porters ceil(n/CARRY) eat days x2 x EAT/90, paid by the
  sender with payFood; winter half), loyalty = tribeLoyalty - (days-2) + gifts (`giftTo`, lift fades 0.9) - heavy taking; less resentment (`s.grudge`, Dustin 2026-12-06: what is taken beyond SPARE 1% of its wealth (floor BASIS_HEAD 50 a head) a season x GRUDGE_PULL 80, plus GRUDGE_ASK 2 a season while it refuses a standing home order, eased by gifts and goods out, fading GRUDGE_FADE 0.97, at most GRUDGE_MAX 60; panel 'bitter at what is taken'; 400 grain a season breaks a farm village in ~6-10 years, 10 a season never); under 35 refuses, under 20
  two years breaks away (`breakAway`: stays where it stands, `broke` + `independent`, stepped on, no orders). Places are tiles of the 384
  home region (Dustin 2026-12-04): the headman stands on explored land SAT_OUT 20+ tiles past the home 96 and SAT_GAP 30 from other
  satellites; revamp.js `placeHere(sats)` ({ok, why} or {ok, place {key, u, v, name (gen.js `namer`, seeded by the tile), days =
  ceil(tiles from home's centre / ROAD_TILES 24), by 'land'}}), `placeCheck(u, v, others)`, `landAt(u, v)` (land.js `landLimitsGrid` on
  wk/gr: plough plain 1, wet 0.5, sand 0.75 within 16; same rates as landLimits), `freeSpot(sats)` (nearest land FREE_OUT 40+ past home,
  explored or not). Drawn as real villages (Dustin 2026-12-05: no hand-painted mock-ups): `src/satview.js` `makeSatViews` (main.js
  `satViews.sync` each frame) cuts each satellite's land from the region tiles round it (revamp.js `satLand(u, v)`, a homeland-shaped land, the
  spot at its middle) and lays it out with `generateWorld` (plaza, roads, house slots, trees), a look sim (`newSim` 'farm': start fields, one
  per farming family; bands from its folk; herd only with herders), and `src/town.js` `makeTown(world, {iso, st})` (the home village's own
  code, moved out of main.js: house ranks, bent roads, `spotOf`, `coreShown`, `footpaths` and `houseFace`; `familyHomes(list, fams, tierOf)`
  gives each family its house tier or frame, used by main.js refreshHouses too). Drawn by drawGround/drawFields iso (cropped to a round of
  CROP 19 tiles, its edge feathered into the region ground), main.js `addTrees(list, parent)` and makeFolk, in a THREE.Group set at
  `rv.dataOf(origin)`; houses as offset items in the one blocks mesh (`satBlocks`), chimney smoke, a name sprite by the plaza (renderOrder 32, over the fog). Our
  satellites keep their land in sight like home (`rv.setOutposts`, VILLAGE_SIGHT). A clan leaving home (families.js yearEnd puts it in
  `state.leaving`) founds a free village at ctx.freeSpot (`clanLeaves`, independent). Panel's Villages: 'Where you stand' (fit, or why
  not, or 'by X, ours' within JOIN_R 10 tiles of a village of ours); each family's 'Send to settle' picks the main work and 'Settle here'
  (or 'Join them': `joinSatellite`, the family moves into that village's tribe). main.js `satHooks` {here, landFor, freeSpot}.
  Roads home (Dustin 2026-12-05): `src/revamp/roads.js` (no DOM) holds the region's `landCost` and `findPath` (the headman's
  walks use them too) and `satRoute(grid, ends, village, track)`: from the tail of home's main road that points the satellite's way
  (revamp.js `homeEnds`, from two tiles inside the map's edge) over the land (no sea, lakes or crags; rivers forded; easy ground
  first) to the satellite's own track, rounded off by tracks.js `smoothLine` (gap 8), then on in along the track to where the
  village's round fades. Kept on the satellite as `s.road` [[x, y]] in home data px (saved with it; made once by satview.js
  makeView through `rv.satRoad(s, track)`, so new villages, joined ones and old saves all get it; null when no way). Wear:
  satellites.js counts porter loads (`porterFood` carriers) each season in `s.porters` and adds them to `s.trod`; `roadLook(trod)`
  (ROAD_WEAR 0/4/24) gives a faint trodden track w3, a path w4, a road w9. revamp.js `setRoads(sats)` (main.js each frame) paints it
  with art.js `drawWays` (drawGround's road and track look, fords pale over rivers) on a plane under the villages (renderOrder
  -8.4), masked by an alphaMap of explored tiles, and walks up to 4 porters (s.porters) along it; satview.js draws the
  village's own track with the same look (`look.level` in its key), so they meet. `__rv.roads` (sat id -> mesh) for checks.
  Zoomed out (cam.scale < 0.3) revamp.js `setOverview` (main.js each frame) draws every road as a map ribbon (home main roads, roads out by wear, satellite tracks; dirt fill, dark edge, 2-3.5 screen px, faint under fog). `tools/satcheck.mjs`; `tools/satstress.mjs [years]` (5 seeds x 3 starts, 60 years: villages founded, orders, gifts, a break-away, a clan leaving, save/load, determinism); `tools/satplay.js <seed> <farm|band> [outdir] [years]` (browser: walk, settle, join, orders, gift, years at 8x, save to a slot by Esc, load it, M and every zoom; server on :8000). Orders keep ORDER_KEEP 2 seasons of the sending household's food (gifts keep none); a village whose folk overthrow their leader goes on under its largest family (satellites.js `newLeader`); `tools/satshot.js [outdir]` (road-both, road-far shots too) (server on :8000) plays it: walks the headman out by right-clicks until fit, sends
  and joins a family through the panel, runs two years at 8x, shoots real-close/real-mid/real-panel (default /mnt/project-files/satellites); it also sets 10 grain a season home through the order row, walks the
  headman home along the road and shoots road-both (M, a step in) and road-close (zoom 0.5 where the road meets the village).
- `src/grade.js` the colour grade over the iso scene (`makeGrade`): drawn into a target, then one pass deepening greens, blues and
  browns, a warm light and darker view edges; Settings 'Warm light and shaded edges' (`settings.look`) turns it off.
- `tools/` the check scripts above (`ONLY=region node tools/simcheck.mjs` runs just the region starts). `proto/region/` the
  standalone region-map page (layers, hover), drawing from src/region; `node proto/region/check.mjs` checks the generator. `docs/phase1-trade-plan.md` the build plan for trade. `old/` the previous game: never touch it.

## Core sim loop (`stepSettlement` in sim.js, in this order each season)

1. Weather (spring); felled woods regrow (stumps, saplings, trees after ~40 years).
2. Hands: labour from age bands Babes, Children, Grown, Older, Elders (labour 0/0.3/1/1/0.3).
3. Tools wear (iron, then copper, then plain); worn tools slow every field and work.
4. Fields (sow, tend, reap), herd, pastures (hedging, stocking in spring), fishing.
5. The jobs board (`st.jobs`, see `boardOf`): stewards are taken first (elders, then older, then grown).
   Every site says what it could take (fields, herd, dock, big builds, workshops, works); stewards give
   out their share of hands (1 steward per 40 folk) by `stewardPlan` (fields and herd, then locked rows,
   then rows by how short their need runs and the chosen aim, up to 12 a site), the rest go down the
   board in the player's order at the player's crews. Hands past a site's usual crew bring in half.
   Idle hands forage. When food is short (after fields, herd and boats) no works, workshops or building.
6. Then production: fields, herd, fishing, big builds raised (spring/summer), workshops (smithy,
   weaving shed, tannery) before the gathering works. Children and elders go to the weaving shed
   first; the smithy and tannery take grown hands only. A work rests when its store is full.
7. Clothing for a year's wear (cloth, then leather, else homemade and wasteful); foraging.
8. Harvest, eating (perishables first, then grain at the ration: Lean/Careful/Full), pots, spoiling.
9. Clothing wear, firewood (cooking first, then warmth), births, deaths (age, childbirth,
   sickness, hunger, cold), outbreaks, new houses when crowded, ageing.

Chains: wood, stone, clay, hides, wool from works and herd. Tannery: hides to leather (near water).
Weaving shed: wool to cloth. Smithy: wood to charcoal, copper ore to bars and copper tools, plain
tools. After 20 copper tools a bloomery can be built and bog pits dug in wet ground (bog iron);
after 20 iron tools iron mines can be sunk in iron rock. Every work and building gets a track to
the road; new homes go up along roads and tracks; tracks may pass through cottages.

## Design (Dustin 2026-12-03, keep to it)

- Families: counted in families, each with a named head (only heads named), members in age bands (babes, children,
  grown, older, elders), a clan, a class, a profession and skill, a house, its own store, wealth, happiness, loyalty.
  A head's heir takes over at death. New families branch off with part of the wealth and stay in the father's clan;
  clans split when too big. Skill grows with years worked; nobody changes work unless forced.
- Control: you are the headman, a unit you walk (right-click to walk; left-click places and tells), on foot first,
  a horse later; later selectable characters and soldiers. You lay out land and work. No job board: a family panel
  shows each family's working hands and you give them a profession. Workplaces can be clicked to see who works there.
  Births, deaths, harvests and branching run on their own.
- Stores and money: no village store. Families and clans keep their own goods; every family pays a grain due to the
  headman (his treasury: gifts, feasts, public works). Money ladder: grain first, silver later. Goods change hands
  at a local market (prices in grain). Fields are common land; the lord or a family can buy one, and those who work
  it become sharecroppers. Trade brings in goods the village cannot make if it has something to offer; porterage
  costs money; trader is a family profession.
- Needs: food, clothing, drink (beer, wine), shelter, feasts and entertainment, religion, and the goods tiers.
  Goods tiers (tier 2 +10% worth, 3 +15%, 4 +20%): wheat porridge/bread/pies/fine pastries; clothing hide/wool/finely
  woven/silk; dairy milk/cheese; meat home butchered/local butcher/professional butcher/finely spiced; pottery
  wooden/clay/fine clay/artisan; furniture rough hewn/low/good/artisan; glass rough/good/fine/crystal; tools
  wood and stone/copper/bronze/iron; lighting firelight/braziers/candle/oil lantern; housing mud/wood/wood and
  stone/wood, stone, clay tile. Peasants want tier 1, townsfolk 2, wealthy 3, nobility 4; above its own tier adds
  happiness. Getting a good = it exists and the family can afford it. Hide clothing is sewn at home, wool needs a
  weaver (pastures), fine wool weaver plus dyes. Wealth raises a family's class and its wants and the work it seeks.
- Loyalty: clan happiness = the families' happiness summed; loyalty too low -> grumbling, refusing dues, leaving,
  rebellion, overthrow (game over).
- Map: the home region is 384x384 tiles, one isle cut from the region generator, varied (forests, rivers, hills,
  valleys, swamps, coast, plains), in chunks, under fog; the headman sees 6 tiles, more from hills. Land competes
  (grain land can't be quarried; few hands means choosing). Other villages lie beyond on the living map.
- Satellites: villages founded by families sent to distant resources (from the daughters code); a disloyal clan may leave.
- Reeve unlocks at 600 villagers.
- Pace: the economy ticks once a season, 90 s at 1x (Dustin 2026-12-03; was 20), so a year is 6 min; speeds 1x/2x/4x/8x.
  Units move in real time between ticks. A new game starts paused.
- Growth target kept (70, ~150 by y20, ~300 by y40), to be re-tuned for the family sim.
- No icons; plain period wording ('standing', 'freeman', 'craft' on screen).

## Legacy systems (still in code, being replaced by the revamp)

Aggregate population and one village store, the jobs board and stewards, the reeve from the start, growth marks,
96x96 home map, the 20 s season. Their code is described in the file map; simcheck still guards them until phase 2
replaces sim.js. The art, iso view, wooden UI, region generator, climate, ways and living map carry over.

## Art and text

- Wooden UI (Dustin 2026-12-02): wood all through (no parchment), cream letters with a dark edge, gold for headings and
  chosen buttons; boards held in dark iron bands with round bolts and brass studs (a thinner strap on the top bar and hover
  boxes); buttons are lighter boards, a chosen one pressed in, dark, gold letters. Each line of text sits on one plank and
  breaks fall on the seams (P = 22 px; keep any new UI to whole planks). Georgia kept; square-cut boards. Drawn in code, never
  copied from his reference picture (a stock image).
- Original top-down pixel art, drawn in code, muted and organic; no icons, do not copy any game's art.
- Player text: plain, short, in period, no modern words.
- Desktop first (since 2026-11-30): played on a laptop, target 1440x900, must work 1280x720 to 1920x1080.
  Phone is parked: it must still load without errors, but its layout is not checked or designed for.
- Layout: map on the left, a side panel on the right (Works, Jobs and Ledger tabs) that never covers the map; top bar
  over the map with folk, stores, season, speeds and Menu.
- Mouse: wheel zooms at the cursor, left-drag pans, left-click places or tells what is there, right-click stops placing.
  Keys: Space pause, 1-4 speed 1x/2x/4x/8x, B Works, J Jobs, L Ledger, T Trade, V Folk, M the land round home, F field, C coppice, P pasture, G growth marks, R rations, WASD/arrows pan, +/- zoom,
  Esc the game menu (Resume, Save to three slots, Load, New game, Settings, Help). Every button's tooltip names its key.
- Pace: see Design (90 s). Before: a season lasted 20 s at 1x (`PERIOD` in main.js; was 10, first 6), so a year is 80 s; speeds stay
  1x/2x/4x/8x of that. Only the clock slowed: the sim's rates are per season as before. A new game starts paused (Space or a
  speed sets it going). Settings: 'Pause on great events' and 'Pause each new year' (stops each spring), both off by default (Dustin 2026-12-02).
- Folk across a season's turn (2026-12-02): no one is ever set down out of sight of where they stood. Folk wade rivers where a
  road fords them; `markReach` floods the walkable ground from the village's heart each rebuild and spots, doors and takeovers
  keep to it (a yard shut in by houses is out of reach); a walker with no way stays put. The folk keep their own clock
  (`ft` in folk.js update, at most 0.1 s a frame), so the long frame when a season turns never jumps them ahead.
- Play is balanced for long sittings: 8x for quiet years, and, when turned on in Settings (off by default), the clock pauses itself on great events (a building
  raised, the smith's steps, fever, hunger deaths, rags, no firewood, a work worked out, the end).
- Home map from the region (Dustin 2026-12-01, all as suggested): the home map is the site's reach; rivers and lakes are water,
  roads ford rivers, no bridges yet; soil sets field yields and shows as a soft tint, named on click; moor is rough grass, crags
  can't be built on; deposits only where the region puts them, except the marked starts' sure wood, stone, clay (and copper);
  any site is playable, its kind suggests the start, a fishing start needs a dock.

## Working with Dustin

- Ask design questions first, each with a suggested pick, before building.
- Work on a branch, open a PR with screenshots, and wait for Dustin's OK before merging.
- Delegate well-specified coding and research to cheaper models; check their work (run the code,
  confirm sources) and say what was and was not verified.
- Start a new thread for each new piece of work, and once a thread's goal is done. Don't keep going
  in a long thread, because a long thread grows the context and cache use. A new thread reads this
  file and the in-flight memory note instead of re-reading the codebase or old chats, so bring both
  up to date before a thread ends.
