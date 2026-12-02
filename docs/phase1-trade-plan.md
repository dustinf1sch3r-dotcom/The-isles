# Phase 1 build plan: the first neighbour and trade runs

Build plan for phase 1 of `docs/world-design.md` (section 9): one rough neighbour village off the map edge,
trade runs as standing orders, a Carriers row on the Jobs board, worth by scarcity, and Keep marks.
Written 2026-12-01, overnight, while the pasture and flocks work was changing the sim. Build it once pastures
have merged, on top of them.

Nothing here is built yet. Numbers are first guesses for simcheck to tune.

---

## 0. Picks (settled 2026-12-01)

Written while Dustin was asleep with a pick for each question; on 2026-12-01 he chose the suggested pick for P1, P3
and P8 and let the rest stand. Build to the picks below. Also settled the same morning: the region map keeps copper
on every seed, in a few small spots.

| # | Question | Pick | Other ways |
|---|---|---|---|
| P1 | What kind of neighbour does each start get? | One that has what the start lacks: the **farm** gets an upland herding village (wool, stone, hides, some copper ore); the **fishing hamlet** gets a woodland village (hides, wood, grain); the **band**, once settled, gets a farming village (grain, wool) | One kind for every start; or picked at random per seed |
| P2 | Where does it sit? | Off the map edge at the end of a road for the farm, across the water from the dock for the hamlet, at the end of a new track for a settled band. A drawn waymark (cairn and signpost) stands where the way leaves the map | A neighbour inside the map (dropped: Dustin settled "off the map edge") |
| P3 | When does trade open? | From **year 12** once the village has **a year of food in store** and a way out (a road, or a dock with boats). Before that the neighbour is a name on the waymark | Year 20 as in the doc's table (slower); from the start (no build-up) |
| P4 | How is a trade run set? | A standing order: *send N of a good, each chosen season, for a good of theirs.* The neighbour sets the rate from what each good is worth to it; the order shows "about N" back | Haggling, one-off trips (both dropped in the design doc) |
| P5 | Where does the player set runs? | A new **Trade** tab (key **T**) beside Works, Ledger and Jobs | A section in the Ledger (crowded already) |
| P6 | Who carries? | A **Carriers** row on the Jobs board. A run takes the hands it needs that season (12 measures a hand on foot, 60 a boat with 4 hands). Carriers are away the whole season | Carriers free (no cost: makes trade too cheap) |
| P7 | What is kept back by default? | Tools of every kind, and **a year of food** (grain, fish and the rest counted together). The player can mark or unmark any good | Nothing kept (easy to starve by mistake) |
| P8 | Does the neighbour ask for things? | Yes, but only in its hunger years: "Coldmoor asks for 60 grain; they offer 40 wool." Pauses the clock as a great event. Answer Give or Refuse. Giving raises its **bearing** (kept for phase 5, shown as a word only) | Never asks (the neighbour feels dead); asks every year (nagging) |
| P9 | Saves | Keep the `isles2.*` keys; the save gets `v: 2` and a `neighbours` list. Old saves get their neighbour on load | Move to `isles3.*` now (the doc keeps that for the world map, phase 3) |
| P10 | Can the neighbour die out? | Yes, on the same rules as yours. If it does, the waymark says so and a new household group settles there 10 years later, small | It can never fail (no stakes) |

---

## 1. What the player sees

### Early years (before trade opens)

- A **waymark** stands where the road (or the sea lane) leaves the map: a cairn and a leaning signpost, drawn
  in the map's art. Clicking it tells: *"The road runs on to Coldmoor, two days' walk. Hill folk, with sheep and stone."*
- The Ledger's folk page gains one line under the village: *"Neighbours: Coldmoor, about 60 folk, hill herders."*

### When trade opens (year 12 or later, with a year of food in store)

- A great event, the clock pauses: **"Folk from Coldmoor"**: *"Three men of Coldmoor came down the road with wool
  and asked what we had to spare. The Trade tab is open."*
- The **Trade** tab (key T) appears.

### The Trade tab

Top to bottom:

1. **The neighbour.** Name, kind, about how many folk, and how they fare in plain words ("well fed", "short of food",
   "hungry"). One line on what they have plenty of and what they lack, from their store: *"Plenty: wool, stone.
   Short: grain, cloth."*
2. **Trade runs.** One row per run:
   `Send 40 Grain  for  Wool (about 30)  ·  Autumn  ·  4 carriers  ·  [x]`
   Each part is a small button: the good and amount step with a click, the season toggles Spring / Summer / Autumn /
   Winter / Every season, the x stops the run. Under each row, in small italic, how it went last time:
   *"Last autumn: sent 40 grain, came back with 31 wool."* or *"Last autumn: Coldmoor had no wool to spare."*
3. **New run** button: adds a row with the good we hold most of past our needs and the good we lack most that they have.
4. **Kept.** A short list of goods with a tick each: ticked goods are never sent. Tools and a year of food ticked
   to start with (P7). Tooltip: *"Kept goods are never sent away."*

Words: "Send", "for", "about", "carriers", "kept", "came back with". No "trade route", "price", "market",
"export". A run is called a **trade run** in the Ledger and the tooltips.

### On the map

- When zoomed in, carriers walk the road out with packs on their backs in the season they go, and come back
  (folk.js figures with a bundle, as hunters carry spears). For a sea run, a boat leaves the dock and sails
  off the edge.
- Nothing else is drawn of the neighbour in phase 1. The dim world at the edges waits for the region map (phase 3).

### The Ledger

- Goods page: two new columns in the stores table, **in** and **out** this year by trade.
- A **Trade** line per year in the history: *"Year 23: sent 120 grain, 30 hides; got 85 wool, 40 stone."*

---

## 2. The rough village

A rough village has no tiles. It is numbers only, run once a season after the home village, with the same
rates as the home village where it can, so the two agree (section 6).

### State (`state.neighbours[i]`)

```js
{
  id: 1, name: 'Coldmoor', kind: 'hill',          // hill | wood | farm | fish (P1)
  way: 'road',                                   // road | sea
  edge: { x, y, side: 'n' },                    // where the waymark stands (world px) and the map side
  seasonsAway: 0,                                // road: same season; sea: same season, none in winter
  bands: [6, 10, 22, 12, 6],                     // the same five age bands as ours
  store: { grain, fish, meat, milk, wild, wood, stone, ..., irontools },   // the same goods as ours
  acres: 9,          // fields, in tiles' worth
  pasture: 40,       // tiles of grazing
  herd: 40, flock: 120,                          // (flock once pastures land)
  woods: 300,        // standing forest tiles in reach; felled tiles regrow over ~40 years as ours do
  deposits: { stone: 3000, clay: 0, copper: 600, bogiron: 0, ironrock: 0 },   // what is left in reach
  houses: 12, clad: 0.8, tooled: 0.8, copperShare: 0, ironShare: 0,
  leaning: { fields: 0.35, herd: 0.3, wood: 0.15, quarry: 0.1, crafts: 0.1 },  // share of hands
  bearing: 0,        // towards us, -1 wary .. 1 sworn; phase 5 uses it, phase 1 only shows a word
  dead: false, last: { fed: 1, births: 0, deaths: 0 },
  rng: 12345,        // its own mulberry32 counter, so ours is untouched
}
```

### A season of a rough village (`stepRough` in a new `src/rough.js`)

Pure, no DOM, no tiles. Same order as `stepSettlement`, much shorter:

1. **Weather**: its own roll in spring from its own rng (bad years strike villages apart, as the doc wants).
2. **Hands** from the bands with the same labour weights (0 / 0.3 / 1 / 1 / 0.3).
3. **Tools wear** as ours (`TOOL_WEAR`), worn tools slow everything by the same curve.
4. **Hands to work** by its leaning; fields and herd first in their seasons, as our stewards would. Food short
   means no crafts and no building, as ours.
5. **Production** with our rates and seasonal multipliers, scaled by acres, pasture, woods and deposits in reach:
   grain from acres (sown spring, reaped autumn, the same yield per tile and weather), milk and meat from the herd,
   wool from the flock, wood by felling (woods shrink and regrow), stone, clay and ore from deposits (which wear thin).
   Workshops are counted, not built: a village of 60+ folk has a tannery and a weaving shed, 120+ a smithy, each
   working at our crafts' rates on its own stock.
6. **Clothing, eating, firewood, births and deaths** by our rules and our `GROWTH` table, with ration Careful.
7. **Growth**: new houses when crowded (wood permitting); acres grow by one when food ran short two years in
   five and there are idle hands (a rough "break a new field").
8. **Hunger asks** (P8): in a season it eats less than 75% of need with a store under one season's food,
   it asks us once that year.

To keep the two sims together, the shared numbers move out of `sim.js` into exports the rough sim imports
(`GROWTH`, `FUEL`, `CLOTH_WEAR`, `TOOL_WEAR`, yields, work rates). This is the one change inside `sim.js` that
phase 1 needs beyond the two hooks in section 4, so it should be done right after pastures merge, in one small PR,
to keep clear of other work.

### Starting numbers per kind (P1)

| Kind | Folk | Acres | Herd | Flock | Woods | Deposits | Leaning |
|---|---|---|---|---|---|---|---|
| hill (farm's neighbour) | 60 | 6 | 30 | 120 | 120 | stone 4000, copper 800 | herd and flock heavy, quarry |
| wood (hamlet's neighbour) | 55 | 8 | 15 | 20 | 600 | clay 1500 | wood, hunting (hides +), fields |
| farm (settled band's neighbour) | 70 | 14 | 25 | 40 | 150 | clay 1000, stone 1000 | fields heavy |
| fish (later starts) | 50 | 3 | 8 | 10 | 150 | none | boats |

---

## 3. Trade runs

### What a run is

```js
st.trade = {
  open: false, openedYear: null,
  runs: [{ id: 1, to: 1, give: 'grain', n: 40, get: 'wool', when: [2], last: null }],  // when: seasons 0..3
  keep: { tools: true, coppertools: true, irontools: true, food: true },   // food = a year of food (P7)
  tally: { year: 23, in: {}, out: {} },
}
```

### Worth by scarcity

Each village values each good by how short of it it is, after the old game's rule (world-design section 3),
adapted for a single partner:

- `share` = what the village holds of a good / what it wants of it (a year of food, a year of firewood, two years
  of clothing, tools for every hand, and for materials a set want: 60 stone, 40 clay, 30 hides, 40 wool,
  20 leather, 20 cloth, 20 ore).
- `scarcity = clamp(0.6 / (0.1 + min(share, 2) / 2), 0.5, 6)`: a good it holds just what it wants of is worth its
  base; one it has none of is worth up to six times; one it holds twice its want of is worth half.
- `worth(g) = BASE[g] * scarcity(g)`.

Base worths (one measure): grain 1, fish 1, meat 1.2, milk 0.8, wild 0.8, wood 0.5, stone 0.6, clay 0.5,
hides 1.5, wool 1.2, leather 2.5, cloth 3, clothing 4, tools 4, copper ore 2, copper 5, copper tools 8,
charcoal 0.8, iron ore 2, iron 6, iron tools 10.

### How a run goes, each season it is due

1. **Carriers.** The run asks for `ceil(n / 12)` carriers on foot (sea runs: one boat and 4 hands per 60). The
   Carriers row on the Jobs board takes them in its turn (section 4). Short of carriers, the run sends what they
   can carry.
2. **Kept goods.** It never sends a kept good, or food that would leave us under a year of food (P7).
3. **The neighbour decides.** It takes what we send if it is worth something to it (scarcity above 0.7) and
   it has room (no more than three times its want). It sends back `n * worth_them(give) / worth_them(get)` of
   the good asked for, at most what it can spare (what it holds past its own want, and never its last season of food).
   This is "about" on the Trade tab: the tab shows the rate as it stands, the season's result can differ.
4. **On the way.** Perishables (fish, meat, milk, wild) lose a fifth on a road run, a third by sea. Winter road
   runs carry half; no sea runs in winter.
5. **Back home.** Goods land in the store the same season. The run's `last` line says what happened. The tally
   counts in and out for the Ledger.

If the neighbour has nothing to spare three seasons running, the run stays but its line says so plainly; the clock
does not pause for it.

### The hamlet's hides (the known gap)

The fishing hamlet's woodland neighbour is short of food and long on hides. A run of fish for hides is the first
one the New run button suggests for the hamlet. simcheck checks the hamlet's clad share rises with it (section 6).

---

## 4. Hooks in the existing code

Kept small so it sits cleanly on top of the pasture work.

### sim.js

- `JOB_ROWS` gains `'carry'` after `'build'`; `JOB_NEED.carry = 'trade'`. `baseCrew` for carry is what the runs
  due this season ask for (like `fish` asks `dockHands`), so it is an as-needed row with a lock but no crew to set.
  Stewards treat it like fields: what the season's runs ask for, first after food.
- In `stepSettlement`, after step 5 (the jobs board) and before production: `runTrade(state, st, world, hands.carry)`
  from a new `src/trade.js`. That is the only call. It moves goods in `st.store` and the neighbour's store.
- In `step()`, after the home village: `for (const nb of state.neighbours) stepRough(state, nb)`.
- `newSim` puts in one neighbour (P1, P2). `upgrade()` adds it to old saves and sets `state.v = 2` (P9).
- `GREAT` events (main.js): trade opens, a neighbour asks, a neighbour dies out.

### New files

- `src/rough.js` the rough village (section 2). No DOM.
- `src/trade.js` worth, runs, keeps, asks, the tally. No DOM.
- Both go in `sw.js` FILES, cache name bumped.

### ui.js

- Trade tab (T), shown once `st.trade.open`. Built like the Jobs tab: rows of small buttons, redrawn on change.
- Ledger: in/out columns, the trade line in the history, the neighbour line on the folk page.
- Help in the Esc menu gains `T: Trade`.

### art.js, folk.js, main.js

- `drawWaymark` (cairn, signpost, a few trodden stones) at the road end or on the shore past the dock, laid into the
  works layer so it costs nothing extra to draw.
- Carriers as folk figures with a pack, walking the road out over the season and back. Sea runs: a boat leaves the
  dock and sails off the edge, using the boats already drawn.
- The waymark answers a click with the neighbour's line.

---

## 5. Build steps

Each step is its own commit, screenshots at the end, simcheck and shot.js green after each.

1. **Shared numbers out of sim.js** (small, separate PR right after pastures): export the rates the rough sim needs.
   No behaviour change; simcheck numbers identical.
2. **The rough village** (`src/rough.js`) and a headless check that one left alone lives 100 years on each kind,
   grows a little and levels off, as an untended home village does.
3. **Agreement check**: run the home sim with simcheck's 'all' player and a rough village started from the same
   numbers for 50 years; folk and the main stores within 15% at years 10, 25 and 50 on three seeds.
4. **Neighbour in the save**: `newSim`, `upgrade`, `state.v = 2`, save and resume test.
5. **Trade runs** (`src/trade.js`), the carry row, keeps, worth, asks; simcheck's trading player.
6. **Trade tab** and Ledger lines.
7. **Waymark and carriers** on the map.
8. Screenshots: the waymark close up, the Trade tab with three runs, the Ledger with in/out, carriers on the road,
   the hunger ask card, the hamlet's fish-for-hides run.

---

## 6. Checks

New sections in `tools/simcheck.mjs` (it must still exit 0):

- **Rough village alone**: each kind lives 100 years on 5 seeds, ends between 40 and 250 folk.
- **Agreement**: as step 3 above.
- **Trading player**: on each start and seeds 1 to 5, a player that sets the obvious runs (our surplus for what
  we lack most) ends year 60 with more folk than the same player without trade, and never sends a kept good.
- **Hamlet clothing**: with the fish-for-hides run, the hamlet's clad share at year 50 is at least 0.6 on 4 of 5 seeds.
- **No pump**: a player sending the same good back and forth gains nothing over 20 years (worth shifts as stocks move).
- **Determinism and resume**: same seed, same result with a neighbour; save at year 30 and resume gives the same year 60.
- **Speed**: a season with one neighbour costs under 2 ms more than without.

`tools/shot.js` gains: press T opens the Trade tab, a run can be added and stopped, the waymark answers a click.

---

## 7. Left for later

- Carts, cart roads and pack beasts (the table in world-design section 3): phase 1 has carriers and boats only.
- Salt and salted fish: phase 2 with geography.
- More than one neighbour, neighbours trading with each other, the region map: phases 3 and 4.
- Bearing changing anything, sworn villages, tribute, war: phase 5.
- Coin and markets: phase 6.

## 8. Risks

1. **The rough sim drifts from the full one** and the neighbour starves or swells. Guard: the agreement check,
   and shared numbers imported, never copied.
2. **Trade too strong**: grain for everything ends every shortage. Guards: carriers cost hands, scarcity falls as
   their store fills, room caps, the neighbour keeps its own food.
3. **Trade too weak to bother with.** Guard: the trading player must beat the same player without trade in simcheck.
4. **Clash with the pasture work.** Guard: two hooks in `sim.js` only, after pastures merge; rough and trade logic
   in their own files.
5. **Words drift modern** ("export", "route", "price"). Guard: the word list in section 1.
