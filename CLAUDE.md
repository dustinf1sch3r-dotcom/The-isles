# The Isles – notes for agents

Read this instead of re-reading the codebase. README.md has the player-facing summary.

## The game

A tribal band or village grows, over generations, into a settled realm and then a kingdom.
Managed at tribe or nation scale: population is counted in aggregate (age bands), never as
households, families or named folk. Three starts: farming village, fishing hamlet, wandering
band (hunts over its grounds, may settle and found a village). New games begin on the region map (two isles):
the player picks a village site and a start, and the 96x96 home map is that site's own land. `?seed=N` picks the
region, `?site=K` the site, `?start=farm|fish|band` skips the choice (with no site: that start's marked site).
Saves made before the region map (no `site`) load on the old seeded map; `?map=old` forces it (tools/shot.js uses it).

Done so far: map, population and food, resources, crafting, copper then iron, tracks, placement, jobs board, woodland (unlimited camps, coppice), pasture and flocks, bread (mills and bakehouses), villagers on the map, roads that stay put, trade with the first neighbour (phase 1), ways between villages (fords, passes, travel days), climate (wet windy west, dry east, cold north), herding that pays, living villages (every village on the region map lives, trades, sends out daughters), voices, the reeve and happenings, the living map (zoom out past home to the region, fog, scouts, news), growth marks (the reeve lays works in marked ground), the isometric view (on main, merged back here with the ghost preview, windmill mills and the dock on posts).
Founding daughters is built (Folk tab, M then tap an empty place). Next on the roadmap (design review, Dustin 2026-12-01; order in `docs/world-design.md` section 9): one seamless world map (own thread, after the painterly work), noble houses, allegiance and war, kings. In flight: see the in-flight memory note; draft PR #64 is a side branch not to merge yet.
Isometric view (Dustin 2026-12-01): the default (Dustin: "I like the look more"); `?view=flat` keeps the old top-down view until it is dropped. Built on this branch (#73, fords #78), ported to main (#79) with ghost preview, windmill mills and the dock (#80), then main was merged back here: the dock and boats are mirrored for a west dock (`dockItems(d, shore, dir)` in blocks.js, folk `liftAt`), none inland. Left: snow on blocks and trees, dropping the flat view.

## Design brief: Tribes-to-Nations World Sim (Dustin 2026-12-03, standing rules)

How to use this brief: apply these rules whenever you propose, build, or review a feature for this game. If a request
conflicts with a rule, say so, name the rule (e.g. "S2"), and suggest an alternative before building. Don't silently
override Dustin's request. Rules are drawn from established game-design writing (sources below); treat them as strong
defaults, not laws.

F. What makes this fun
- F1. Fun is learning a system. Players enjoy a game while they are still discovering its patterns. Once it's solved, it
  goes stale. Each stage of the game (band, tribe, settlement, chiefdom, nation) must introduce new patterns to learn, not
  just bigger numbers.
- F2. A game is a series of interesting decisions. A decision is interesting when it has a real tradeoff, the right answer
  depends on the situation, and the player has enough information to reason about it. A choice with an obvious answer, or
  with no visible consequence, is a chore. Cut it or automate it.
- F3. Design from the feeling backward. Before adding a mechanic, name the experience it serves: discovery, challenge,
  narrative, fantasy, expression, fellowship. Then work back to the rules that produce it. A mechanic that serves no named
  experience doesn't go in.
- F4. Three needs keep players playing. Every feature should do at least one of these: make the player feel competent
  (their skill visibly matters); give autonomy (meaningful freedom of choice); create relatedness (attachment to people,
  families, or communities in the world).

S. Simulation rules
- S1. Legibility beats depth. A simulation the player can't see or understand creates no stories and no decisions. Every
  simulated variable must surface somewhere: visible behavior on the map, UI, or event and chronicle text. If it can't be
  surfaced, abstract it or cut it.
- S2. Several simple interacting systems beat one deep system. Emergence comes from the connections between food, land,
  kinship, trade, conflict, and belief. Prefer adding a link between existing systems over adding a new isolated one.
- S3. No hidden mechanics. Players should be able to learn why something happened: why a clan split, why a famine hit,
  why a rival grew strong. Provide a way to inspect causes, such as tooltips, a "why?" breakdown, or a chronicle.
- S4. Simulate at the scale stories happen. Too fine (tracking every object) wastes performance and buries the interesting
  parts. Too coarse loses the drama. Model individuals where relationships matter (families, leaders, heirs) and aggregate
  where they don't.
- S5. More stuff is not more game. Add units, buildings, or resources only when they create a new decision (F2). Content
  that duplicates an existing choice is bloat.
- S6. The AI must be able to play every mechanic. Players lose interest once they find how to beat the AI. Before adding a
  mechanic, decide how AI-controlled groups will use it competently. If they can't, simplify the mechanic.
- S7. Assume players will find the exploit. For every mechanic, ask what the degenerate dominant strategy is, and fix it
  before shipping.

N. Emergent narrative
- N1. Simulation makes events; curation makes stories. Raw simulation output is mostly noise. Build a curation layer that
  detects notable chains, such as a feud across generations, a famine-driven migration, or a succession crisis, and
  surfaces them as named stories or chronicle entries. Don't report everything.
- N2. Use storylets, not branching scripts. Events are small, self-contained pieces, each with preconditions read from
  world state, content (text and choices), and effects written back into world state. Prefer salience-based selection:
  choose the event that best fits the current situation, rather than a random event from an eligible pool.
- N3. Every event feeds back into the simulation. An event with no lasting effect on world state is flavor text. Keep it rare.
- N4. Interrupt only for decisions. Log information-only events to a chronicle or feed. Use modal popups only when the
  player must choose.

P. Player experience
- P1. Keep each decision readable. Players have less appetite for long-horizon planning and many-parameter decisions than
  a decade ago. Consequences can be deep and long-term, but the decision in front of the player should turn on a few clear
  factors. Working heuristic: about 3 factors per decision.
- P2. Let players tune their own challenge. Offer in-play choices that trade safety for growth, such as expanding,
  raiding, or settling early. These let players find their own difficulty without a single fixed curve.
- P3. Clear goals and clear feedback. A sandbox needs goals the player can adopt, such as surviving, growing, or uniting.
  Every action needs visible feedback. Open-ended simulations drift toward being "toys" unless outcomes are valued and visible.
- P4. Layer complexity in. Introduce systems in the order the player needs them, so each one is learned before the next
  arrives. The early game should teach the core loop with only a few systems active.

L. If an LLM generates events or narration
- L1. Game state lives in code. The LLM narrates and proposes; code validates and resolves outcomes. Never treat model
  prose as the source of truth.
- L2. Separate the narrator from the state-keeper. One component tracks facts (people, holdings, relationships, past
  events), another writes prose from those facts.
- L3. Constrain knowledge. Characters and narration should only reference what they could plausibly know.

Review checklist (run on every new feature; when reviewing Dustin's code or design, report checklist failures first,
ordered by impact, with a suggested fix for each):
- [ ] F3: Which experience does this serve?
- [ ] F2: What new decision does it create? What's the tradeoff? Does the player have enough information?
- [ ] F1: Does it add a new pattern to learn at its stage of the game?
- [ ] S1/S3: Where does the player see it working? Can they find out why it happened?
- [ ] S2: Which existing systems does it connect to? (Aim for at least two.)
- [ ] S6: How will AI-controlled groups use it?
- [ ] S7: What's the exploit, and is it closed?
- [ ] N1/N4: What story moments can it produce, and how are they surfaced without spamming the player?
- [ ] P1: How many factors does the player weigh for this decision?
- [ ] S5: Could an existing mechanic do this job instead?

Sources (no need to fetch): Hunicke, LeBlanc & Zubek, MDA (2004): F3. Sid Meier, "interesting decisions" (GDC 2012): F2.
Raph Koster, A Theory of Fun, 10 Years Later (2012); Daniel Cook, "The Chemistry of Game Design" (2007): F1, P4. Ryan,
Rigby & Przybylski, "The Motivational Pull of Video Games" (2006): F4. Tynan Sylvester on RimWorld and "The Simulation
Dream": S1, S4. Mike Sellers, "Systems, Game Systems, and Systemic Games" (2015): S2. Soren Johnson, "7 Deadly Sins for
Strategy Games" (2008), "AI Fallibility and the Chick Parabola" (2010): S3, S5, S6. S7 is general practice. James Ryan,
Curating Simulated Storyworlds (2018): N1, S4. Emily Short, "Beyond Branching" (2016); Kreminski & Wardrip-Fruin,
storylets design space (2018): N2. Quantic Foundry (2024): P1. Jenova Chen, "Flow in Games" (2007); Sweetser & Wyeth,
GameFlow (2005); Jesper Juul (2003): P2, P3. Ian Bicking, Intra LLM text adventure notes (2025); Jørgensen et al., static
vs. agentic AI game masters (2025): L1-L3.

Note: the population rule above (aggregate, never named folk) is how S4 applies to commoners; named individuals belong to
the noble houses (roadmap phase 5), where relationships matter.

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

## Design decisions Dustin has approved (keep to them)

- One tick per season, 4 a year; pause and 1x/2x/4x. Harvest in autumn, lean winter.
- Light control: the player places fields, works and buildings and sets rations; births, deaths,
  harvests and houses run on their own. A field is an uneven strip of ~12 tiles following the roads.
- Growth target: a well-tended village doubles in ~20 years (70, ~150 by y20, ~300 by y40);
  left alone it grows a little (~100) and levels off. simcheck holds these targets.
- Goods are named stocks in each settlement's `store` (no coin yet), so trade can move them.
- Resources show as drawn terrain, never icons; working changes the map. Each seed has its own mix.
  Forest regrows over decades; stone is near endless; clay, copper and iron wear thin.
- Wood is burned passively for cooking all year and for warmth in cold seasons.
- Copper tools +25% to fields, woods and quarry; iron +40% and last longest. Iron takes two ore and
  four charcoal per bar. Bog iron comes before mined iron.
- The band gathers wood and hides only and sews its own clothing at camp until it settles.
- Jobs board (2026-12-01): a Jobs tab (J), one row per kind of job with order, crew per site (max 12)
  and lock. Stewards are a job the player sets (start at 0, never assigned on their own); 1 per 40 folk,
  elders first; too few and they look after only that share of hands. Aims: Fill needs (a year of food
  and firewood, two years of clothing, tools for every hand, building stone), Food, Wood and building,
  Crafts. Locked rows are never touched by stewards.
- Growth is uncapped (2026-12-01): simcheck keeps floors only for tended villages; left-alone villages
  still level off. simcheck's 'all' player keeps the stewards it needs; `STEWARDS=0 node tools/simcheck.mjs`
  runs it without (seed 3 then hits the 4-camp wood wall).
- Woodland (2026-12-01): woodcutters' camps are unlimited; only felling limits them (felled tiles regrow in ~40 years).
  Coppice (key C, Works tab): an uneven ~10-tile strip planted on open grass (the ground a field takes, so it eats
  pasture too). Its Jobs row (wood need, crew 3) plants it, tends it spring to autumn (it grows only as far as it is
  tended), then cuts it in turn: a tile first at 8 years of growth, then every 10, a tenth of the coppice a year,
  40 wood a tile. Cutting stops only when the wood store is twice its plenty. Art: drawFields' coppice layer in art.js.
- Pasture (2026-12-01): an uneven ~12-tile strip (key P, Works tab) on open grass, competing with fields and coppice.
  Its Flocks row (cloth need, crew 2 a pasture) hedges it (0.3 hand-seasons and 1 wood a tile), then keeps it (1 shepherd per
  6 beasts). Stocked from the common herd, 3 beasts each spring, plus lambs; bears ~8 (0.7 a tile, the common grass 0.05).
  Autumn cull to 80% of what it bears: surplus first restocks pastures still filling, then hides and meat. Wool in summer.
  Untended flocks lose beasts in winter. Flocks keep their hands when food is short. The common herd stays as it was.
  simcheck's 'all' player hedges one per 30 folk when clothing runs short; `PASTURE=0` runs it without.
  Look (Dustin 2026-12-01): fields are wheat (never 'corn'), bright gold in autumn until reaped. Pasture is even green turf
  with clover and flowers inside a grey dry-stone wall (fields keep hedges and furrows). Sheep are side-on like the folk:
  off-white, some brown and black, one fleece the year round (Dustin 2026-12-02: no change by season); a pasture shows its whole flock.
- Bread (2026-12-01): grain milled and baked feeds in full; grain eaten unground (pottage) feeds 3/4. Jobs rows Millers
  and Bakers (food, as needed, sized to the grain to be eaten). A mill holds 6 millers (45 grain a season each), a bakehouse
  4 bakers (27 each); several of each may be built (Works tab; mill 35 wood, bakehouse 25 wood). Without a mill 2 grind
  at hand querns at half pace; without a bakehouse 1 bakes at a hearth oven. The farm village's windmill and old oven stand
  from the start. Ovens burn 0.025 wood per grain baked, only from wood beyond this season's and the next season's firewood
  (in the harvest season, where a mill stands, the crews also count the grain being reaped). No building is
  paid for with a winter's firewood. simcheck's players build a bakehouse per ~100 folk and a mill per ~250 (`BREAD=0` off).
- Bread in the Ledger (2026-12-01): a 'Bread and pottage, last year' section (bar, folk fed on each, food lost to the pot,
  mill and oven capacity, wood to the ovens, what held bread back) and a line under Millers/Bakers on the Jobs tab. The sim
  notes it each season in `noteBread` (lastYear.millCap, bakeCap, breadFolk, potFolk, breadWhy: mills/ovens/hands/wood/grain).
- More workshops (2026-12-01): weaving sheds, tanneries and smithies may be built as many times as wanted (only the granary
  stands alone). Several of a kind share the work: each in turn takes up to its usual crew, the last whatever is left, so a
  second only takes hands once the first is overworked. The Jobs crew is per building. One bloomery serves every smithy.
  simcheck's 'more' player raises another weaving shed or smithy when all it has are crewed near 12 (it keeps one tannery).
- Wood, stone and tools pass (2026-12-01): plain tools last two seasons of wear (copper three, iron four), halving the smithy's
  wood and stone for tools. Coppice tending is taken first, like field work (crew 0 stops it), and keeps its hands when food is
  short; planting and cutting go by the board. Burners (Jobs row, tools need, crew 3) cut ripe coppice poles and char them
  beside it (3 poles to 1 charcoal), only what the ore in store wants plus 8; iron stays 4 charcoal a bar; the smithy still
  chars spare wood too. The Jobs tab lists each camp's wood a hand (as in spring or autumn) and trees in reach; under 20
  (CAMP_THIN) it reads thin in red and the clock pauses once ('Thin woods'). Camps never move on their own. Crowded with no
  wood to spare for houses: told once, and the Jobs tab says how much wood the houses wait for. simcheck's 'all' player plants
  a coppice more for the burners (1 + folk/100) once ore waits; two fragile single-year checks are now multi-year means.
- Ways (Dustin 2026-12-01): no road, track, lane or cottage footpath ever crosses a field, coppice, pasture, work or building.
  A new track goes round them (`layTrack` cost 0); if there is no way round the spot is refused ("No way to the road from there.").
  Fields, coppice and pasture keep off every track, lane and footpath (a lane is no longer cut short by the plough).
  Once laid, ways never move: footpaths are kept in `st.foot` ({k: cottage key, pts}) and new cottages keep off them.
- Buildings (Dustin 2026-12-01): a building goes on the tapped tile when that tile is free, turned to its nearest way; else the
  nearest free tile. Room is checked for the building as turned (`buildingBox`/`boxesMeet` in tracks.js, `roomFor` in sim.js):
  3 px clear of other buildings, clear of planted ground, roads, tracks and paths.
- Ghost preview (Dustin 2026-12-01): while placing, the cursor shows what a click would lay, where the village would put it
  (nudged, turned to its way) and its new track: the real art, paled, with a soft glow (`drawGhost` in art.js). Refused:
  a red crossed mark on the tile and the reason by the cursor. Cottages a click would pull down get the red marks
  ('Pulls down a cottage.'); over a work a click would take away, red marks and 'A click takes it away.'
- Mills (Dustin 2026-12-01): every mill raised is the farm village's windmill (round red cap, `windmillCap` in art.js), never a
  post mill. Sails face south on every mill (one wind) and turn only while worked: the starting windmill takes the first crew of
  6, then built mills in turn (`makeSails`/`millsTurning` in main.js). Timber frame while raised; the ghost draws still sails.
- Villagers on the map (PR #46) are visual only: one figure per hand, shown only when zoomed in. Tool poses only at the workplace
  (sown tiles, on/next to the deposit, the wood edge, workshop stations); about the houses folk stand, talk and play. Folk never
  stand or walk on a house or building (turned boxes block the walk grid). Pastured sheep keep a fixed spot a step inside the wall
  and shuffle at most 3 px; the common herd keeps off planted ground. Pasture turf has no drawn sheep-trails.
- Villagers are side-on (a view from above was tried and dropped), with no outline, shaded like the roofs, and they
  cast a shadow down and to the right like the houses (worked out in the folk shader). Clothes show the work (straw hat
  in the fields, apron at the smithy and tannery, cap at the boats, spear for hunters), hoods and cloaks in winter, the
  band in hides. Workshop crews stand at fixed STATIONS in `src/folk.js`, where the work is drawn in art.js.
- Trade, phase 1 (Dustin 2026-12-01, plan picks P1-P10 in `docs/phase1-trade-plan.md`, plus): every site gets a first neighbour,
  the nearest by travel days it can reach of the plan's kind (farm: hill herders, hamlet: woodland folk, band: farmers), else the one best for
  what it lacks; boats only from a dock on the open sea. The neighbour starts from its region site's own profile (the plan's
  table only on the old map). Copper
  comes as ore. A waymark (cairn and signpost) stands where the road toward the neighbour leaves the map, or by the dock for a
  sea neighbour; tapping it names the neighbour. Trade opens from year 12 with a way out (no year of food needed: Dustin 2026-12-01, so a place can specialize and buy food in). Trade runs (Trade
  tab, key T): send N of a good in chosen seasons for a good of theirs, back by its worth to them, piece by piece so worth
  falls as its store fills. Carriers (Jobs row, as needed): 12 a trip on foot (half in winter), a boat and 4 take 60 a trip
  (none in winter); trips by the way's days (see Ways). Kept: tools and a year of food. In its hunger years the
  neighbour asks once (Give / Refuse card, clock pauses); Give raises its bearing (a word only until phase 5). A dead
  neighbour is resettled small 10 years on. simcheck's trade section: the tended player with and without trade on 15 region
  starts; `node tools/roughcheck.mjs` checks the rough village alone (40-250 folk at 100 years), determinism and speed.

- Ways between villages (Dustin 2026-12-01): `src/region/ways.js` works out old tracks over the region's land (`waysOf(g)`, cached;
  `wayBetween`, `wordsFor`): plain 1, sand 1.2, woods x1.5, moor 2, bog 3, high 3 a tile, crags (slope > STEEP) and sea impassable;
  rivers crossed only where flow <= FORD_FLOW (a named ford, e.g. Hartford); the highest point over PASS_H is a named pass.
  DAY_TILES 10 a day; by road up to ROAD_DAYS 14; by boat (30 sea tiles a day, open sea double, +1 day, putting out within 10 tiles)
  up to SEA_DAYS 5 where quicker than the road (`roadOnly` keeps the road for a home without boats). Crags and big rivers within
  2 tiles of a village are passable (its own path out). Ways join (Dustin 2026-12-01): villages are routed from the middle of the land
  outward, nearest first, and ground an earlier track or sea lane already uses costs TRODDEN 0.35, so ways share tracks instead of
  running side by side; a way's days still come from the ground itself. `neighbourFor` picks by days, only within NEAR_DAYS 9; `ang` points along the route, so the home road leaves the way the track goes. In trade.js
  (`daysOf`, `tripsOf`, `wayWords`): a carrier makes floor(CARRY_DAYS 20 / (2 x days)) trips a season (1-6, boats 1-4); a way of
  more than 10 days takes two seasons (goods back next season, carriers held: `T.pending`, `T.held`); perishables keep 0.95^days
  each way; a pass shuts the way in winter, a ford in spring; each year with a run wears the track (`nb.used`), a quarter
  faster after 15 ('worn into a road'). The region start screen draws every way (bold for first neighbours and the picked
  village), ford stones and pass notches; the Trade tab and the waymark give the days and what lies on the way.
  Price cap (2026-12-02, after Dustin saw 1 cloth fetch 28 clay): `offer` gives at most PRICE_CAP 2 times the plain worth (BASE)
  however scarce a good is; runs send whole goods only; the Trade log shows any part of a good as one.
  Trade worth (Dustin 2026-12-01): `suggestRun` asks for what we are short of (shareOf < 1) when the neighbour has any of it, and
  simcheck's trading player sets a run only for a good it is short of (trade then adds ~8% folk over the starts).

- Climate (Dustin 2026-12-01, all picks as suggested): `src/region/climate.js` reads each site's weather off the region's rain
  (from the west, shadowed east of the hills) and warmth (colder north and high): `climateAt`/`climateOf` give wet (-1 dry .. 1 wet),
  cold, mild and wind (west, coast, height) and a name ('Cool, wet and windy', 'Dry and sunny', 'Mild'); `climateX` turns that into
  grain (x0.85 wettest .. x1.1 driest, x0.9 coldest), graze (+30% wet .. -20% dry), heat (firewood for warmth +30% cold, -10% mild),
  mill (+20% windiest), wetSpring odds (0.1 .. 0.17), drySummer odds (up to 0.1: harvest x0.67, grass x0.7, fords stay open),
  storm odds each autumn and winter (up to 0.3: catch down a quarter, trade boats kept in) and wetAutumn odds (fords high in autumn where
  the ford country is wet, `fordWet` >= FORD_RAINS). `world.climate` comes from homeland.js; the old map has none (MILD: today's
  weather, the same rolls, so old-map runs are unchanged). sim.js: `cx` in stepSettlement, `st.dry`, `st.storm`, `st.wetAutumn`,
  `grassX(st, world)` for the common herd and `pastureBears(p, gx)`. Ways: neighbourFor notes `passCold` (pass shuts in winter only
  at >= PASS_SNOW 0.3, autumn too at >= PASS_EARLY 0.75; older saves 1) and `fordWet`; `shutWhy(nb, season, st)`. The neighbour
  (rough.js) takes its own site's climate (`nb.climate`: wet springs, dry years, grain, grass). Shown on the start screen
  ('Weather: ...') and in the Ledger ('Weather' section, this year's, the neighbour's).
  The band's game grazes too (band food x graze). The far north (Dustin 2026-12-01: lives by herds and boats, not grain):
  `northOf(c)` 0 below cold 0.5 to 1 at 0.9; grain x(1 - 0.6 north), food other than grain and wild keeps `keepCold` (half
  the spoiling) in sim.js and rough.js; a village starting or a band settling where cold > 0.5 has three beasts per folk
  (`NORTH_HERD`; the first autumn culls past what the grass bears). Moor already grazes as open grass; the far north's herd
  also ranges the rough ground, so its common grass bears COMMON_BEASTS x (1 + north). simcheck's region player in the far
  north (cold > 0.75) hedges pastures instead of fields; seed 3's far-north band grows to ~125 by year 40.
- Herding pays (Dustin 2026-12-01, all picks as suggested): constants at the top of sim.js, shared with rough.js. Herd grows
  40% a year (HERD_GROW), flocks 45% (FLOCK_GROW); milk a season per tended beast HERD_MILK [0.6, 0.6, 0.3, 0], per ewe
  FLOCK_MILK [0.4, 0.4, 0.2, 0]; a culled beast gives 4 meat (HERD_MEAT), a sheep 2; 1 herder per 15 beasts (HERD_CARE).
  A beast of the herd at its limit feeds ~0.8 folk. Better everywhere, so hand sewing wastes more to keep the tannery and
  weaving shed worth having (HOME_WOOL 5, HOME_HIDES 2.5). No pastoral start of its own: the north is where herding pays.

- Living villages (Dustin 2026-12-02, yes to all 8 picks): every village on the region map runs the rough sim from year 0; the land
  in its reach sets its size; villages trade with each other (2 runs a year), ask their strongest near neighbour (us or a village)
  in hunger years and remember who helped; a village that outgrows its land sends ~25 folk to found a daughter on the best empty
  site within 5 days; a dead village stays a ruin until a party takes it; the Trade tab lists the villages we know (within 9 days
  or traded with) with folk, trend, plenty and short, runs go to any village within 9 days, and news lines; the clock pauses only
  for news of villages we trade with. Unchecked balance: the world of a left-alone home grows ~2.5x in 50 years, ~5.5x by 200.
- Voices, reeve and happenings (2026-12-02, PR #87; Dustin 'seems fine for now' to the overnight picks; a village with the reeve
  does not count as left alone, so simcheck's left-alone targets run without him, `REEVE=1` with): five voices (elders, young
  by age; field folk, herders and boatmen, crafts by last season's hands), mood 0-100 from base 55 plus hunger, rations, rags, cold,
  crowding, graves past the usual, full stores and each voice's own wants, moving a third of the way each season. The heart (moods
  weighed by size) sways work 0.94-1.06 and births 0.92-1.08. A voice under 20 for a year: 8% of the young and grown leave for the
  biggest near village (founding comes in phase 4). Petitions in spring, 2+ years apart (land, pasture, second workshop, granary,
  full rations, smithy, woodcutters, mill or bakehouse): Grant is a promise checked against the map (kept +12, broken -18), Refuse -8.
  Happenings (pedlar, holy man, wanderers, quarrel, wolves, harvest home, wedding offer, fire), likelier in easy years, a lull of
  6-12 seasons after each. Every card stops the clock until answered (not a setting) and shows the reeve's advice. The reeve runs
  the board on new games (keeps stewards at 1 per 40, aim from his leaning: careful, open-handed, builder, crafts; food when stores
  run under 3 seasons); old saves have none until named on the Folk tab (V). He proposes up to three works with a Set it button.
- Growth marks (Dustin 2026-12-02, yes to all 8 picks): `src/marks.js`. `st.marks` maps a tile to 'home' | 'land' | 'craft' |
  'clear', painted with a 3x3 brush (Works tab, key G). Each season but winter `reeveLays` (called in step after growHomes) takes the
  first of `reeveSays` that is off its cooldown (4 seasons a kind) and affordable from spare wood and stone (past two seasons'
  firewood, `houseWood` and builds owed), and lays it: strips from Farmland tiles nearest home, kept only if 60% lies in Farmland and
  none in Keep clear; buildings on Crafts tiles; camps, quarries, pits and mines anywhere not kept clear. One a season, a banner
  ('The reeve has laid out ...'), only once some ground is marked, only while `reeve.on` and `reeve.build !== false` (Folk tab switch).
  Cottages (growHomes): a spot in a Homes mark may stand 80 px further out and is taken first; with none free, one lane into
  the mark at a time (`branchLane(..., mustInto)`), and `markLaneStuck` stops that until marks are painted again. Keep clear tiles
  are not homeGround. simcheck's marks section: a player who marks once (folk ~155 at y20, ~240 at y60 vs ~100 left alone).

- Living map (Dustin 2026-12-02, yes to all 9 picks): zooming out past the whole home map goes into the region on the same iso slant
  (M there and back); villages drawn from existing iso art, sized by folk, acres and flock; carriers, boats, daughter parties and scouts walk
  the ways; faint borders, ours red; a tap on a village gives folk, trend, plenty/short, way and bearing (no house line until phase 5); fog
  over all but home's reach (NEAR 20 region tiles) and the way to the first neighbour; a tap in fog sends a scout (one grown hand, one
  season, reveals SIDE 5 either side of the route and 8 round the goal; max 3; refused on known land or with under 4 grown spare); trade
  partners tell of their links each winter; a pedlar ~1 year in 3 (autumn) brings word of 1-2 villages within PEDLAR_REACH 60 region
  tiles, 1 in 4 wrong (ruin, or folk x0.5/x1.5); villages not live show as last seen/heard with the year; live = within NEAR of home or traded with; the start screen shows
  only the lay of the land and unnamed places; the Trade tab and news lines show only known villages.
  With that, about a third of the villages are known by year 50 on seed 1 (levers PEDLAR_ODDS, PEDLAR_REACH). Fields round region
  villages (Dustin 2026-12-02: none in water) lie on cells round the village (a region tile near, larger as the view draws back): dry cells a tile clear of sea and lake
  (the finer land's shores wander), off rivers and crags, nearest this village, off the home map, grown in one piece; 2-3 strips a tile
  (FIELD_PAL colours, hedges, some fallow), two walled pastures a tile. Homes scale up less than the view (`ring`), fields keep outside them; the
  land within 36 region tiles of home is drawn finer (`landArt(g, part)` at 16 px a tile, made on the first zoom out, its edge faded).
- Founding daughters (Dustin 2026-12-02, yes to all 10 picks): `src/daughters.js` (no DOM). The player founds; the reeve only
  says so (Folk tab, `foundingAdvice`: home crowded, or short of food past 120 folk). On the living map (M) empty places on land we
  know carry a small label ('open land', `freeKnown`); a tap there or on a ruin opens the founding card (`ui.found`): `foundPlan`
  (known land, a way within FOUND_DAYS 9, home keeps HOME_KEEPS 60, not a band), party 15-40 (25 to start, steps of 5), mix as the
  villages' parties, the reeve packs half a year of food, seed for two fields, wood, a tool a grown hand, some clothing and hides,
  a tenth of the herd and flocks (`packFor`, which also says how many seasons of food home keeps); Grain +20 / Tools +5 add more;
  three reeves to pick from (`reeveChoices`, leanings careful / open-handed (hearty) / builder / crafty). `sendFounders` takes them
  from home now (a winter road costs 8% of the young, grown and elders) into `state.parties`; they walk the season (seen on the
  living map) and `stepDaughters` (trade.js, after stepWorld) founds the village as the next season begins (villages.js
  `settleParty`, shared with the villages' own parties), with `nb.daughter` {year, bond, order, lean, low, sent, contact}. The
  reeve's leaning adds to the rough village's hand shares (`LEAN_HANDS`). Orders (Folk tab): Grow; Send surplus home (each autumn
  30% of each spare good, 40% under an open-handed reeve, kin carry it so nothing spoils); Take settlers (each winter while home is
  over 95% of its room and the daughter is fed and has land: up to 4 young and 10 grown); Hold (no trade with other villages).
  Gifts (20 grain, 5 tools, 20 wood, 10 clothing) and a new reeve (bond -10) from the Folk tab. Bond 0-100 from 80, a word:
  close 70+, warm 45+, cool 20+, distant. Each year: -4 without contact (-3 open-handed), +6 with a trade run of ours, help in a
  hunger year +12 (refused -10), gifts by worth, Send surplus home -1 to -6 by what went. Distant: orders ignored; two distant
  years and it breaks away (`nb.brokeAway`). A daughter is ours on the map (red border, its land washed), counts as traded with
  (live, news), asks home first in hunger (even before trade opens), and trades with us at no loss on the way. simcheck's
  daughters section: party of 25 in year 15 on seeds 1-5 (scouting first if nothing is known), neglected breaks away, a gift a
  year keeps it close, determinism and resume mid-journey.
- Region map look (Dustin 2026-12-02, yes to all 8 picks): landArt paints the land as the home map does (tile values blended
  between tile middles, the sample point wandered by smooth noise, colours in steps with an ordered dither; `fieldsOf(g)` caches
  each tile's numbers): woods as crowns lit from the west, hill shading lit from the west, crags as cracked grey stone, snow caps
  on cold heights, sand and foam on shores, an earth bank on the far shores, round bog pools; whole land 4 px a tile. Woods within
  TREE_B 30 of home stand up as the home map's trees (x1.9) at the nearest region steps only, on known land. Fields and pastures
  grow with the view (`fsOf(ring)`), each cell checked dry and off rivers as drawn. Fog is pale parchment (feathered; sea clears
  7 tiles off shore), borders smooth (ours red, others dashed), labels with a crisp outline.

- Painterly look (Dustin 2026-12-02, after his reference shots; draw in their spirit, never copy): 64 px a tile (RES 4, `ISO_A` 4,
  textures mipmapped so far zooms do not sparkle). Iso grass is the sward painted dark olive (`GRASS_I`) with soft clumps of
  blades stamped on the screen's own pixel grid (`isoTufts` in art.js: column fx - fy, row (fx + fy) / 2); Dustin turned down a
  busy speckle and a bright fur, keep it calm. Water `WATER_I` teal to deep blue with level wavelets (`isoWaves`), beaches of
  speckled sand with surf and teal shallows off open water. Fields: dark furrowed earth, ridges 3 world px apart, upright wheat
  plants (`drawPlants`, screen grid) green to gold. Trees (isoart.js): crowns of many small leaf sprays round a ball with a dark
  inside, holes showing boughs, ragged pines. Cottages: half-timbered with braces, windows, stone plinth, limewash tints,
  slate/tile/thatch; blocks.js painters marked `.hi` paint at full RES, the rest at 2 a world px laid as squares (same look).
  Iso cottages are drawn turned square and nudged off any way they would overlap (`spotOf` in main.js, kept once worked out).
  Part 2 (Dustin 2026-12-02): folk and sheep at twice the pixels (cell 40 x 48 fine px; the poses stay on the old 16 x 20 frame,
  laid at K = 2 in drawFolkFigure: round head with eye, nose, ear, brow, hair or coif, sleeves and hands, cloth folds, belt and
  pouch, shoes; the folk sheet has no mipmaps, folk show only close up). The works' walls (stone in courses, boards, planks, clay,
  timber, barrels in blocks.js) paint at full RES; tannery and weaving shed are half-timbered like the cottages, smithy and
  granary stone, mills keep the tower and red cap. Snow (seasons.js) on the 64 px grain in soft drifts; block faces carry
  `aUp` so roofs and lids take an even blanket, not walls. Ground drifts (Dustin 2026-12-02 'make the snow look better'): broad
  noise lit from the west with cool blue shaded slopes, a two-step edge, glints; ways (tan earth) turn to slush; snow caps on lit leaves.
  Bigger buildings, same folk (Dustin 2026-12-02): HOUSE_SIZES a quarter larger, cottage walls 0.9 D, works' bodies taller
  (bodiesOf S), the mill tower WINDMILL_TOP 27 with longer sails, so folk stand about two thirds of a wall. Falling snow in winter (ambient.js flakes, iso), Settings 'Falling
  snow' (`settings.flakes`). Smoke puffs drawn at full RES.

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
- Pace (Dustin 2026-12-02): a season lasts 20 s at 1x (`PERIOD` in main.js; was 10, first 6), so a year is 80 s; speeds stay
  1x/2x/4x/8x of that. Only the clock slowed: the sim's rates are per season as before. A new game starts paused (Space or a
  speed sets it going). Settings: 'Pause on great events' and 'Pause each new year' (stops each spring), both off by default (Dustin 2026-12-02).
- Folk across a season's turn (2026-12-02): no one is ever set down out of sight of where they stood. Folk wade rivers where a
  road fords them; `markReach` floods the walkable ground from the village's heart each rebuild and spots, doors and takeovers
  keep to it (a yard shut in by houses is out of reach); a walker with no way stays put. The folk keep their own clock
  (`ft` in folk.js update, at most 0.1 s a frame), so the long frame when a season turns never jumps them ahead.
- Play is balanced for long sittings: 8x for quiet years, and, when turned on in Settings (off by default), the clock pauses itself on great events (a building
  raised, the smith's steps, fever, hunger deaths, rags, no firewood, a work worked out, the end).
- Map size stays 96x96 until the game grows into a full world of many villages with trade.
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
