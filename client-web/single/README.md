# Single player

The game server itself, bundled to run in a web worker of the player's own page, for when the real one is down (`../src/player/site.ts`
offers it; `?single=1` opens it). One player, the same rules: yard, quests, shop, both maps with their tribes, attacks, casino. What
needs other people (live matches, the Watch menu, other players' yards) isn't there. Its world is kept in that browser (IndexedDB),
apart from everything online, and is never sent anywhere.

| File | What it does |
| --- | --- |
| `worker.ts` | the worker: opens the database, makes the player's account (from a copy of their yard, if they choose), answers the page |
| `server.ts` | stands in for `server/src/server.ts`: the real routes and controllers, over the two below |
| `schema.sql`, `schema.ts` | the database's structure, from the server's own (never its rows) |
| `shims/` | Postgres (PGlite), Redis (in memory), and the bits of Node the server uses |
| `build.ts` | bundles it to `../dist-single/`; the parts left out (`STUBBED`) and those that must never be in it (`FORBIDDEN`) |

A server change needs nothing here: the bundle is made from `server/src` at each publish. A new Redis command, or a new Node module,
may need its line in `shims/`; `../tools/test/single-1222-test.mjs` plays through it.

## Safari and iPhones

Every browser on an iPhone or iPad runs on Safari's engine. Test there too: `npx playwright install webkit`, then the tests with `ENGINE=webkit`. (22 December: the package `depd` reads Chrome's stack traces while loading and stopped single player from starting there; `shims/depd.ts` stands in for it. The test browser's screenshots leave out the yard, which the graphics card draws: the game's own canvas has it.)
