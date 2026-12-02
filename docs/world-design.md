# The Isles: world, regions and trade

Design doc for the world phase. Written 2026-12-01, kept up to date as phases land (last: the living map, 2026-12-02).

## What Dustin has decided

1. **The world.** An original archipelago of **two islands**, one larger and one smaller, inspired by the
   British Isles but not a copy of their shapes or names. It starts at about 8 to 10 times today's map
   area with 12 to 20 settlements, and grows over time (more isles later).
2. **Prominence.** Your **standing** comes from your folk, your hold on trade, and the villages that owe
   you allegiance. It earns three titles in turn: **Local Lord**, **Petty King**, **King**.
3. **Other villages are living villages.** They grow, starve, trade and found new villages on the same
   rules as yours, run in less detail. They trade, and they can also make war.
4. **The view.** You start zoomed in on your own village, as now, with the wider world dim at the edges.
   Trade opens around year 20 to 30, once you have a surplus and a dock or a cart track out (as built: from
   year 12 with a way out, no surplus needed; Dustin 2026-12-01). Then you can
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

**The lord's purse (settled 2026-12-01).** Until a mint makes coin, the lord's wealth is counted in grain:
a house purse kept apart from the village stores. Coin is struck from copper and iron, later silver and
gold, which need mines and so new deposit kinds.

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

### Phase 1 of living villages (settled 2026-12-02)

1. **Every village runs.** Every village on the region map runs the rough sim from year 0, not only the
   first neighbour.
2. **Land sets size.** A village's fields and grazing grow up to what the land in its reach bears, so rich
   valleys grow big and hill and coast hamlets stay small. Before, a rough village's fields were capped at
   1.2 times its start.
3. **Villages trade with each other.** Each year a village sets up to 2 runs with near villages for what it
   lacks most, with the same worth by scarcity, travel days, fords and passes as the player's trade. Used
   tracks wear into roads. Nothing is drawn moving until the living map.
4. **Daughter villages.** A village that outgrows its land sends about 25 folk to found a new village on the
   best empty site within 5 days. New villages get names. This is how the isles fill over centuries.
5. **Ruins.** A village that dies out stays a ruin until a daughter party from elsewhere takes the site.
   Before, it was resettled after 10 years.
6. **Hard times.** In a hunger year a village asks its strongest neighbour in reach, the player or another
   village, and remembers who helped. That memory is the seed of allegiance; nothing is sworn yet.
7. **The Trade tab** lists the villages you know of (folk, growing or shrinking, plenty and short) until the
   living map comes, and runs can be opened with any village within 9 days, not only the first neighbour.
   Big news gets a line; the clock pauses only for news of villages you trade with.
8. **Slower pace:** a season at 1x lasts 10 seconds (section 6).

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

Every village on the region map runs this way from year 0, and its size comes from the land in its reach:
fields and grazing grow up to what that land bears (settled 2026-12-02).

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

### A ruler, not a foreman (settled 2026-12-01)

The design review found the foundations right, but play still a foreman's game. The player should be a
ruler. So a reeve runs the jobs board by default (hand placing is kept), and the reeve, the noble houses and
the folk voices only propose. The player still makes the big lasting decisions directly: walls, forts, a
castle as the house seat, manors granted to house members, founding villages, great works (a bridge, a
harbour, a market, a church, draining) and policy.

### Slower pace (settled 2026-12-01)

The game's pace slows so players have time to decide. A season at 1x lasts 10 seconds instead of 6. The
1x, 2x, 4x and 8x speeds and the pauses on great events stay.

### When things open up

| Year (rough) | What opens |
|---|---|
| 0 to 20 | Your village only, as now. Neighbours are names at the map edge. |
| 12 to 30 | First trade run with a neighbour (as built: from year 12 with a way out). Region view opens. |
| 40 to 80 | More partners, boats across the sea, first sworn village; war and the levy open. |
| 60 to 100 | Local Lord. |
| 150 or so | Petty King. |
| 250+ | King. |

A full game to King is long. That fits "balanced for long sittings". The years in the table stand, but each
season now takes 10 seconds at 1x instead of 6, so each stage takes longer in real time (settled 2026-12-01).
The pace is looked at again once allegiance is playable.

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

Phases 1 to 3 above are done on the region branch, with trade, ways between villages, climate and herding.
The old phases from 4 on are replaced by this order (settled 2026-12-01, after the design review):

0. **Finish the work in flight.**
1. **Many living villages** (this PR). Every village runs the rough sim, land sets its size, villages trade
   with each other, send out daughter villages and ask for help in hunger years (section 4).
2. **A living map.** Pan and zoom out from home to see the neighbours and the land you hold, drawn live
   from their rough sim. Click a village for its folk, stores, noble house and bearing. Land not held lies
   in fog, revealed by scouts or by news through trade. The start screen then shows only the lay of the
   land, with villages and deposits hidden.
3. **Voices, a reeve and happenings.** Folk voices with moods and petitions (still unnamed folk). A reeve
   runs the jobs board by default, with growth marks; hand placing is kept.
4. **Founding daughter villages.** The player sends a party out; the new village is then run by the reeve
   or a house member by orders.
5. **Noble houses.** A small named cast, one house per village of note, with heads and heirs, marriage,
   succession and cadet branches.
6. **Allegiance, war and Local Lord.** Bearing, swearing, tribute, orders, breaking away; the levy, arms,
   palisades, wars with aims and terms, sea raiders; the first title.
7. **Petty King and King.** Laws, roads between villages, towns, then a mint, coin and markets.

**Later.** Standing war bands, stone walls and keeps, crop kinds, more isles.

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

### From the design review (Dustin, 2026-12-01)

11. **A ruler, not a foreman.** The foundations are right, but play is still a foreman's game.
12. **Agency.** The player makes the big lasting decisions directly (walls, forts, a castle as the house
    seat, manors for house members, founding villages, great works, policy). The reeve, the houses and the
    folk voices only propose.
13. **The lord's purse** is counted in grain, kept apart from the village stores, until a mint makes coin
    from copper, iron, later silver and gold (new deposit kinds).
14. **Pace:** a season at 1x lasts 10 seconds instead of 6; the speeds and the pauses stay. This replaces
    answer 3 for now.
15. **The roadmap** after climate is the one in section 9.

### Living villages, phase 1 (Dustin, 2026-12-02)

16. Yes to all eight picks in section 4: every village runs from year 0, land sets size, villages trade
    with each other (up to 2 runs a year), daughter villages of about 25 folk within 5 days, ruins until
    resettled by a daughter party, hunger asks remembered, the Trade tab lists known villages with runs to
    any within 9 days, and the slower pace.

### The living map, phase 2 (Dustin, 2026-12-02)

17. Yes to all nine picks: zoom out past the whole home map into the region (M), drawn on the iso slant with the existing art;
    villages sized by folk and fields; carriers, boats, daughter parties and scouts seen on the ways; faint borders of the land each
    village holds; a tap on a village tells folk, trend, plenty and short, the way and its bearing (no house until phase 5); fog over
    all but home's reach and the way to the first neighbour; scouts sent by a tap in the fog (one grown hand for a season); word from
    trade partners each year and from pedlars about one year in three, a quarter of it wrong; what is not seen live shows as it was,
    with the year; the start screen shows only the lay of the land and unnamed places; the Trade tab lists only villages we know.

### Voices, a reeve and happenings, phase 3 (overnight draft, 2026-12-02, awaiting Dustin's OK)

Built while Dustin slept, with the picks made in line with this doc and the design review; each is listed in the draft
PR so it can be changed. Five voices (the elders, the young, the field folk, herders and boatmen, the crafts) with moods
from what the sim already counts; the heart sways work and births a little; the very unhappy leave for the biggest near
village. Petitions are promises checked against the map. Eight happenings, likelier in easy years, each a card that stops
the clock with the reeve's advice. The reeve runs the jobs board on new games and proposes works. Growth marks are not in
this draft; they come next, before founding.

### Growth marks, phase 3 (Dustin 2026-12-02, yes to all eight picks)

The player marks ground where the village should grow, and the reeve fills it. Four kinds of mark: Homes (new
cottages and their lanes go there first), Farmland (fields, coppice, pasture), Crafts (workshops, mills, bakehouses,
the granary) and Keep clear (the reeve lays nothing there and no cottage goes up). Marks are painted with a 3x3 brush
from the Works tab (key G; M is the region map) and show as a faint wash with a dashed edge only while marking or with
the Works tab open. Inside the marks the reeve lays what he would have proposed, without asking, at most one thing a
season and only from wood and stone not wanted for firewood, houses or builds already owed; a banner says what he laid
and the player can take it away. Gathering works go on the nearest deposit anywhere that is not kept clear, once any
ground is marked. Outside the marks he only proposes. He never pulls down a cottage and never lays great works. A switch
on the Folk tab stops him building. New games and old saves start with no marks.

### Founding daughter villages, phase 4 (Dustin 2026-12-02, yes to all ten picks)

18. The player founds, any time home can spare a party and still keep 60 folk; the reeve says when home is crowded, but only
    the player sends. A party goes to an empty place or a ruin on land we know, within 9 days (villages keep to 5); the card
    shows what the land could hold, its plenty and short, and the days. 15 to 40 folk (25 to start), mostly grown; the reeve
    packs half a year of food, seed for two fields, wood, a tool a grown hand, some clothing and a tenth of the beasts, and the
    player can send more grain or tools. The party is seen on the way and founds the village as the next season begins; a
    winter road costs a few. The daughter runs on the rough sim under its own reeve, picked from two or three by leaning, which
    shows in how it grows; replacing him costs a little bond. One standing order: Grow, Send surplus home, Take settlers or
    Hold, and gifts of goods. The bond (close, warm, cool, distant) rises with trade, help and gifts and falls with neglect and
    heavy sending; distant, it ignores orders, and after two distant years it breaks away and remembers where it came from. A
    daughter is land we hold (red border), trades with us with nothing lost on the way, and asks us first in hunger; it becomes
    allegiance in phase 6.
19. Zooming into a daughter (or any village) shows it at home-map detail, drawn from its rough numbers and updated each season.
    One seamless world map you can scroll across at village detail (Dustin: to watch daughters live) comes in its own thread,
    after the painterly graphics work: the world is about 1,500 by 1,500 home tiles, so it must be drawn in pieces as you pan.
