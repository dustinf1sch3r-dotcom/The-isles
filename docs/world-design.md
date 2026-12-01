# The Isles: world, regions and trade

Design doc for the next big phase. No code yet. Written 2026-12-01.

## What Dustin has decided

1. **The world.** An original archipelago of **two islands**, one larger and one smaller, inspired by the
   British Isles but not a copy of their shapes or names. It starts at about 8 to 10 times today's map
   area with 12 to 20 settlements, and grows over time (more isles later).
2. **Prominence.** Your **standing** comes from your folk, your hold on trade, and the villages that owe
   you allegiance. It earns three titles in turn: **Local Lord**, **Petty King**, **King**.
3. **Other villages are living villages.** They grow, starve, trade and found new villages on the same
   rules as yours, run in less detail. They trade, and they can also make war.
4. **The view.** You start zoomed in on your own village, as now, with the wider world dim at the edges.
   Trade opens around year 20 to 30, once you have a surplus and a dock or a cart track out. Then you can
   zoom out to a region map of villages, routes and goods. Your home village stays in full detail; villages
   sworn to you are run through stewards and orders, not tile by tile.
5. **Geography decides** soil fertility and where deposits lie (section 1).
6. **War comes early**, as a second way to allegiance beside trade, and is more than raiding (section 4).

Everything below is a proposal built on those four answers. Numbers are first guesses to be tuned.

---

## 1. The world and its regions

### Shape

- **The larger island** runs long from south to north. A warm, wide lowland in the south and east, a
  spine of hills and moor up the middle, and high rough country in the far north with deep sea lochs.
- **The smaller island** lies across a narrow sea to the west. Wet, green, low in the middle with bogs and
  lakes, with hills round its edges.
- A handful of rocks and islets off the coasts, mostly empty at first. They are where the world grows later.

The coast, hills and rivers are generated from the seed, like today's map, so every game has its own isles.
The generator holds the broad layout (big island east, small island west, lowland south, highland north) so
the regions always mean something, while every coastline, river and bay is new.

### Size

Today's map is 96 by 96 tiles. Proposed world: about **300 by 300 tiles** (about 10 times the area), of
which roughly half is sea. Each settlement needs a patch about the size of today's map to grow into, which
gives room for 12 to 20 settlements with wild land between them.

This size is the first thing to test (see section 6): at today's art scale it is far too large to draw in
full detail at once, so the world must be drawn at two levels.

### Regions

Six to eight regions, each with a character that comes from what it has and lacks:

| Region (working name) | Land | Has plenty of | Short of |
|---|---|---|---|
| Southern lowland | open, rich soil, rivers | grain, clay, cattle | stone, iron, good timber |
| Eastern fen and coast | wet, flat, marsh | fish, reeds, salt pans, bog iron | grain land, stone |
| Middle woods | heavy forest, hills | timber, charcoal, hides | grain, salt |
| Hill country | uplands, thin soil | sheep and wool, stone, copper | grain, timber |
| The far north | high, rough, sea lochs | fish, stone, iron rock | grain, almost everything soft |
| Western isle, middle | bog and lake | peat for fire, bog iron, cattle | stone, timber, copper |
| Western isle, coasts | hills and bays | fish, sheep, some copper | grain |

Names in play would be made up per seed in a plain, old-sounding style (for example "Coldmoor" or "Greywater").

### Where the player starts

The three starts stay, and each picks a fitting region: the farming village in the southern lowland, the
fishing hamlet on the fen coast or the western isle, the wandering band in the middle woods or hills.
The start chooses a spot with what that start needs to live, and lacks at least two things it will want later.

### Geography decides soil and deposits (settled 2026-12-01)

The land is generated first (height, rivers, rain, warmth), and soil and deposits are read off it, never
scattered by chance.

**Soil, tile by tile.** Every land tile has a fertility worked out from:

- **Height and slope.** River valleys and lowland plains are rich; hill slopes and moor are thin and stony,
  better for sheep than grain.
- **Water.** Ground along rivers is the best. Bog and fen are poor for grain until drained (a later work),
  but good grazing.
- **North and south.** The north has a shorter growing season and colder winters: lower yields, more
  firewood burned, herds that need more winter fodder.
- **East and west.** The west is wetter: better grass, worse grain. The east is drier and better for grain.

A field's yield comes from the soil under it, so where you plough matters. Soil shows as a soft change in
the drawn ground (dark, deep earth against pale, stony ground), never as icons. Clicking a tile names it:
"Good deep soil", "Thin and stony", "Wet ground".

**Crops.** One grain stock for now; soil and climate shape its yield. Crop kinds (wheat in the south, oats
and barley in the north and on hills) come later.

**Deposits follow the rock and water:**

| Deposit | Found in |
|---|---|
| Stone | hills and high ground, sea cliffs |
| Copper | old hard rock in the hills |
| Iron rock | the high north |
| Bog iron | wet low ground, fens and bogs |
| Clay | along rivers and in valleys |
| Salt | flat, sheltered coasts (salt pans) |
| Peat | bog and moor (with the world map) |

**On today's map:** phase 2 gives the 96x96 trial map a soil layer and rivers, and simcheck gets growth
targets for good ground and for poor ground.

---

## 2. Scarcity: why anyone trades

**The rule:** every region can **live** on its own, but no region can **thrive** on its own.

Today every seed has every deposit. On the world map that changes:

- **Food** is everywhere, but in different forms (grain, fish, herds). Nobody starves for lack of trade
  in a normal year. Bad harvests strike by region, which makes grain relief one of the strongest trade ties.
- **Firewood** is local everywhere except the far north and the fens, where peat stands in.
- **Building stone** is near endless where it exists, absent in the lowland and the fens. The lowland
  builds in timber and clay until it trades for stone.
- **Copper** sits in a few hill places only. **Iron** comes from bogs (common but poor) and iron rock
  (rare, northern). The iron age is something you trade into, not dig into, for most starts.
- **Wool** is a hill good, **hides** a woods good, **salt** a coast good.
- **New good: salt.** It keeps fish and meat from spoiling, so it turns a fishing coast's catch into a
  tradeable good. The old game used salt the same way and it worked.

### Making scarcity bite without becoming a wall

The risk is a region that simply cannot progress. Three guards:

1. **A poor substitute always exists.** Without stone you build in timber (slower, burns, rots); without
   iron you keep copper tools; without wool you wear hides. Trade is better, never the only way.
2. **The sim shows the gap.** The Ledger says plainly what the village lacks and where it is found
   ("No stone in our lands. The hill folk quarry it.").
3. **The balance check proves every start can reach Local Lord** on every test seed (section 7).

---

## 3. Trade and logistics

### Goods move as stocks

Goods are already named stocks in each settlement's `store`, and the sim was written so trade can move
them. Trade is a transfer from one store to another, with a cost in hands, time and losses on the way.

### Barter first, coin later

No coin to start. A trade is a swap: our grain for their stone. What a good is **worth** to a village
comes from how scarce it is nearby, as the old game did: worth = base worth x a scarcity factor
(the old game used `0.6 / (0.1 + share)`, clamped 0.5 to 6, where share is the part of nearby villages
holding plenty). Lessons from that round worth keeping:

- Cap what a village will take of one good, or the richest village hoards everything.
- Rare goods that sit at the top of the worth scale everywhere never move; keep the cap high enough.
- The worth promised when a trade is set up can differ from what comes back if the other village's stock
  changes on the way. Show "about", not exact numbers.

Coin, markets and towns come in a later phase, once villages trade enough that barter becomes the bottleneck.

### How goods travel

| Way | Needs | Carries | Speed | Risk |
|---|---|---|---|---|
| Carriers on foot | nothing | little | slow | weather |
| Pack beasts | a herd, a track | more | slow | |
| Carts | a cart road (a new, wider track the player lays) | much | fair | breaks in mud seasons |
| Boats | a dock, boatwrights | most | fast along coasts | storms, lost boats in winter |

Travel time counts in **seasons**: a neighbour by track is in the same season; across an island is one
or two; across the narrow sea is a season by boat, not at all in winter. Perishables spoil on long trips
unless salted. This is what makes ports and roads worth building.

### What the player does

- **A trade run** is a standing order: "Each autumn, send 40 grain to Coldmoor for stone." Set once, kept
  until changed or until one side cannot pay. No haggling screens.
- **Carriers and boat crews** are rows on the Jobs board, like any other work. A trade run that has no
  crew does not go.
- **Keep** marks, as in the old game: goods marked kept are never traded.
- **Other villages trade with each other** on their own, so the world's goods move whether or not you take
  part. Taking a big share of that trade is one of the three parts of standing.

---

## 4. Living villages

### What each village is

Each other village runs the same rules as yours, in a rough form (section 5): age bands, food, a store,
houses, fields, works, tools, clothing, births and deaths. It has a region, a size, a leaning (farm, fish,
herd, wood, crafts) and a **bearing towards you** (from wary to sworn).

### What they do on their own

- Grow or shrink with food, firewood and sickness.
- Set up trade runs with their neighbours to cover what they lack.
- Send out daughter villages when crowded (this is how the world fills up over centuries).
- Turn to a stronger neighbour in hard times. That is where allegiance comes from.

### How allegiance is won by trade and care

A village's bearing towards you rises when you:

- feed it in a hunger year (the strongest pull),
- carry most of its trade, steadily, year after year,
- are much larger and closer than any other great village,
- marry into it (counted in aggregate, as a tie between villages, never as named folk).

When the bearing is high enough the village **swears to you**. A sworn village:

- sends **tribute** each autumn, a share of its surplus (player sets the ask; asking too much sours it),
- follows broad **orders** (grow food, cut timber, quarry stone, send carriers),
- keeps its own stewards and jobs board; you do not place its fields.

It can **break away** if neglected: no relief in a hunger year, tribute set too high, or a rival great
village courting it. That keeps a large holding from running itself.

Other great villages gather sworn villages by the same rules, so there are rival lords to outgrow.

### War: the other way to allegiance (settled 2026-12-01: early, more than raiding)

War arrives with allegiance (phase 5), not after King. It is counted in aggregate like everything else:
no named warriors, no battle screen.

**The levy.** A Levy row on the Jobs board calls grown hands to arms. Every hand in the levy is a hand
out of the fields, so a summer war costs a harvest. A small standing **war band** can be kept later,
fed from the store all year.

**Arms.** The smithy makes **spears and shields** (wood and copper, later iron). Arms work like tools:
a levy with iron arms is worth far more than one with sharpened sticks. Leather and cloth count as
padding. This gives the iron age and the tannery a second purpose.

**What a war is for.** The player declares a war with an aim, and the aim sets the terms of peace:

| Aim | If won |
|---|---|
| Raid | Carry off goods from their store; they hate you, others fear you |
| Tribute | They pay a share each autumn for some years, without swearing |
| Submission | They swear to you by force (low bearing, quick to break away unless held) |
| Land | You take a deposit, wood or stretch of coast from them |

**How it plays out.** A war runs over seasons. Each campaigning season (spring to autumn, never winter)
the two sides' strength is compared: levy size x arms x food in hand x home ground (defenders gain;
a palisade or wall gains more). Losses fall on the grown band as deaths. A side that runs short of food
or loses most of its levy sues for peace. The result is told in a few plain lines, and the clock pauses.

**Defence.** Palisade, then stone wall, as big builds. Sworn villages can be called to send levies, and
expect you to come when they are attacked: failing them is the quickest way to lose them.

**The world goes to war too.** Living villages and rival lords raid and fight each other and you. Sea
raiders strike coasts from phase 5. A strong neighbour can demand your tribute.

**Costs that keep war from being the easy road.** Lost hands and harvests; villages taken by force break
away more easily; a long war brings hunger and sickness. War does not sour trade: other villages
keep trading with you whatever wars you wage (settled 2026-12-01). Trade and care stay the cheaper path for most of the game; war is faster and riskier.

**Balance check.** worldcheck runs a trading player and a warring player on the same seeds: both should
reach Local Lord, and the warring one should lose more folk getting there.

### Standing and titles

Standing = folk you hold (home plus sworn) + your share of the region's trade + villages sworn to you.

| Title | Proposed threshold | Rough time with good play |
|---|---|---|
| Local Lord | 3 or more villages sworn, the largest holding in your region | year 60 to 100 |
| Petty King | most of a region and part of a second, or a whole coast | year 150 or so |
| King | most of the larger island, or the greater part of both | year 250 or more |

Each title should change what you can do, not only the name: a Local Lord can call hands from sworn
villages for big builds; a Petty King can lay roads between villages and set laws (rations, tribute);
a King founds towns and later strikes coin.

---

## 5. Two levels of sim, for speed

Today's sim works tile by tile on one 96x96 map, and a new game already takes about 3.8 seconds to load
headless after the art went to two canvas pixels a world pixel. Twenty villages in full detail would be
far too slow, and twenty full maps of art would not fit in memory.

### Full detail: your home village only

Your home village keeps everything it has now: tiles, fields, works, tracks, cottages, villagers on the map.
Its patch is drawn at today's art scale.

### Rough detail: every other village

A rough village has no tiles. It has numbers: age bands, store, acres of field, pasture and woodland,
deposits in reach and how worn they are, number of houses, tools. One season of a rough village is a few
dozen sums, so twenty of them cost almost nothing per tick.

The rough rules must give the same answers as the full ones on average. Section 7's check holds them
together: a village run both ways for 50 years must land within about 15% on folk and stores.

### Sworn villages

Sworn villages stay rough. You see them on the region map as drawn villages (houses, fields, smoke) that
grow with their numbers, but you never place their fields. If later play shows you want to visit them,
a full-detail view can be built from their numbers on demand.

### Drawing the world

- **Close:** today's art around your home village.
- **Region view:** the whole world drawn at low detail: coast, hills, woods, rivers, each village drawn as
  a small cluster scaled by size, trade routes as lines with goods moving along them. One small texture,
  not a full-art map.
- Land outside your home patch is never drawn at full detail.

---

## 6. Pacing and zooming out

### Three views

1. **Village** (today's view): your fields, works and folk.
2. **Region**: villages, routes, goods on the move, bearing towards you, rival lords.
3. **The isles**: the whole world, titles held, which lord holds which region.

Mouse wheel zooms out through all three. A new key (M) jumps to the region map.

### Keeping it from turning into busywork

- Sworn villages are run by orders, not by hand.
- Trade runs are standing orders, not one-off trips.
- The clock already pauses itself on great events. New ones: a village swears or breaks away, a boat is
  lost, hunger in a sworn village, war declared on you or a sworn village, a battle's end, peace, a rival
  takes a title, you take a title.
- 8x speed for quiet years stays the main tool for long play.

### When things open up

| Year (rough) | What opens |
|---|---|
| 0 to 20 | Your village only, as now. Neighbours are names at the map edge. |
| 20 to 30 | First trade run with a neighbour (needs surplus and a dock or cart track). Region view opens. |
| 40 to 80 | More partners, boats across the sea, first sworn village; war and the levy open. |
| 60 to 100 | Local Lord. |
| 150 or so | Petty King. |
| 250+ | King. |

A full game to King is long. That fits "balanced for long sittings". The pace is kept as it is and looked
at again once allegiance is playable (settled 2026-12-01).

---

## 7. Saves and balance checks

### Saves

- A world save holds the home village (as now) plus each rough village's numbers, the trade runs and the
  world seed. Rough villages are small, so saves stay well under a megabyte.
- New keys, `isles3.*`, so old saves stay readable. An old `isles2` save loads as the trial map it was
  made on, not on the new world. No conversion.
- Every save carries a version number from now on, so later phases can update old saves.

### Balance checks

- `tools/simcheck.mjs` keeps checking the home village alone, as now. Its targets stay.
- New `tools/worldcheck.mjs` runs the whole world headless for 300 years over several seeds and all
  three starts and checks:
  - the world does not empty out or swell without limit (total folk within a band),
  - no region dies out on every seed,
  - goods actually move (trade volume above a floor in every region),
  - a well-played start reaches Local Lord by year 120 on every seed,
  - rough and full villages agree (section 5),
  - same seed, same world (determinism), and save and resume give the same result,
  - one season of the world takes under a set time (a speed check).

---

## 8. Devil's advocate: problems we will hit

1. **Scale and speed.** Covered by two levels of sim and art. Risk: the rough rules drift from the full
   rules. Guard: worldcheck's agreement test.
2. **An empty world.** Living villages fill it. Risk: they all grow alike and feel the same. Guard: region
   leanings and scarcity give each village its own trade.
3. **Trade needs a reason.** Covered by scarcity. Risk: one start lands next to everything. Guard: the
   start picker makes sure each start lacks at least two goods.
4. **Snowballing.** A large village gets every sworn village and the game ends early. Guard: allegiance
   decays without care; tribute asks sour bearing; distance weakens hold; rivals court your villages.
5. **Exploits.** Buy cheap here, sell dear there, forever. Guard: worth changes as stocks move; caps on
   what a village takes; carriers and travel cost hands and time.
6. **The player loses the village feel.** The game's charm is the drawn village. Guard: the home village
   stays the heart of play; the region view is for orders, the village view for living in.
7. **Art and load time.** Loading is already about 4 seconds. Guard: region art is one low-detail
   texture; home art as now.
8. **Determinism.** More villages means more chances of using `Math.random` by mistake. Guard: rough
   villages draw from the seeded RNG only; worldcheck tests it.
9. **Scope creep.** War, religion, law, coin, towns all want in. Guard: war is kept in aggregate (levy,
   arms, seasons, terms) with no battle screen; religion waits; law, towns and coin come with the titles.
10. **War swamps trade.** If fighting is cheaper than trading, nobody trades. Guard: war costs harvests
    and hands, and land taken by force is harder to hold; worldcheck compares a trading and a warring player.
11. **Copying.** The isles must not trace the real British Isles' coasts or use real names. The generator
    shapes them from noise around a broad layout only.

---

## 9. Roadmap

Each phase is its own thread and PR, with screenshots and Dustin's OK before merging.

1. **One neighbour.** On today's 96x96 map: one rough village off the map edge, reached by a road or by
   sea. Trade runs as standing orders, a Carriers row on the Jobs board, worth by scarcity, Keep marks.
   This proves the rough sim and trade on a small scale. The fishing hamlet's hides problem gets its fix
   here (fish for hides).
2. **Geography and scarcity.** On the trial map: rivers, a soil layer that sets each field's yield,
   deposits read off the land (seeds that lack stone or copper), salt pans and salt as a new good, the
   Ledger's "we lack" line, simcheck targets for good and poor ground.
3. **The world map.** Generate the two islands at low detail with height, rivers, rain and warmth, region
   view and the M key, your home patch placed inside it, 12 to 20 rough villages, peat, `isles3` saves,
   worldcheck.
4. **Living villages.** Villages trade with each other, grow, starve, send out daughter villages.
5. **Allegiance, war and Local Lord.** Bearing, swearing, tribute, orders, breaking away; the levy, arms,
   palisades, wars with aims and terms, sea raiders; the first title.
6. **Petty King and King.** Laws, roads between villages, towns, then coin and markets.
7. **Later.** Standing war bands, stone walls and keeps, crop kinds, draining bogs, more isles.

---

## 10. Settled questions (Dustin, 2026-12-01)

1. **The first neighbour** sits off the map edge: a marker and a road or sea lane out, so the 96x96 map
   and its balance stay as they are.
2. **New goods:** salt only for now; peat with the world map.
3. **Pace:** titles keep the pace above; looked at again after allegiance is playable.
4. **Sworn villages** are not visited in full detail; they stay drawn villages on the region map unless
   play shows a need.
5. **War** comes early, with allegiance in phase 5, and is more than raiding (section 4).
6. **Fertility** comes from the land: river valleys and plains rich, hills thin, bogs poor until drained,
   the north shorter-seasoned, the west wetter.
7. **Soil is tile by tile**, shown in the drawn ground and named on a click.
8. **Deposits follow geology** (section 1's table).
9. **One grain stock** for now; crop kinds later.
10. **Soil and rivers reach today's map in phase 2**, with simcheck targets for good and poor ground.
