# CLAUDE.md: fb

Pixel-art game. `web/` is TypeScript + Pixi.js 8 on Vite+ (`vp`, pnpm workspace). `server/` is Python 3.14 + FastAPI + SQLModel + sqlite + Alembic (uv). The README has the commands; `vp run verify` is the full gate.

## House rules (Jon's, non-negotiable)

- **Functional core, imperative shell.** Pure functions over plain data in the middle; Pixi, DOM, sockets, fetch, sessions and clocks at the edges, passed in.
- **TypeScript: no classes, ever.** Plain objects and closures (`createX()` returning an object). Enforced by `house/no-class` (tools/lint/house.js). Type closure objects with property syntax (`step: (dt: number) => void`, not `step(dt): void`), because there is no `this` and the `unbound-method` lint fails on method syntax.
- **Python: classes are data only** (pydantic/SQLModel/dataclass/Enum...). Behaviour lives in module functions; methods only for data-model semantics (dunders, properties, validators). Enforced by `server/tests/test_architecture.py`.
- **Git is Jon's.** Never run a git command that changes anything without the passphrase from his global CLAUDE.md. Suggest commit messages as a single lead line followed by short bullets.

## Art

**Read `docs/art/pixel-art.md` before drawing anything.** In brief: 640x360, whole-number scale; a pure-overhead tactical region inside a classic 3/4 world, on one screen, with units crossing between them (two sprite sets, one anchor); 16px tiles, actors in 32x32 cells; strict Resurrect 64 (`web/src/gfx/palette.ts`, with no colour literals elsewhere, which a test enforces); painted light from the top left; alpha 0 or 1; no engine scale, rotation or mirroring on lit art; selective outlines on actors only; m5x7/m6x11 text via `createLabel` (gfx/label.ts), never Pixi `Text`.

## Frontend shape (ECS, modelled on ~/code/rebounder)

- **Loop.** `core/clock.ts` is a pure fixed-step accumulator at 60Hz with `MAX_STEPS = 3`; time past the cap is dropped. `core/loop.ts` runs N steps, then one render with `alpha`.
- **Frame.** 640x360 (`core/frame.ts`), integer-scaled in physical pixels (`core/stage.ts`), nearest-neighbour.
- **World.** `ecs/world.ts`: numeric entities, `defineComponent<T>(name)` tokens, sparse Map stores. `each([A, B], (e, a, b) => ...)` is the hot path; `query` returns a snapshot. Events are double-buffered per step: `emit` now, read via `events()` next step, swapped by `endStep()`.
- **Systems.** `{ name, update(dt) }` from factory functions closed over the world and their deps. Order lives in the scene and is the design. Keep each system's maths in exported pure helpers (`reflect`, `steer`, `between`) and test those.
- **Render.** `renderSystem.update` runs last in a step and records the trail; `render(alpha)` draws pixel-snapped between steps.
- **Network.** Sockets never touch the world. They push `NetEvent`s into an `Inbox`, and `netSystem` drains it at the top of a step.

## Backend shape

- `app.create_app(settings, engine?, now?)`. Routes are closures; tests inject an in-memory engine and a fixed clock.
- WS messages are pydantic unions in `messages.py`, merged into OpenAPI as `ServerMessage` / `ClientMessage`.
- After changing models or routes: `vp run server#migration "<msg>"` if tables changed, then `vp run gen:api`. Tests fail on migration drift and on a stale `openapi.json` or `schema.ts`.

## NFL data (server/src/fb/nfl/)

Real NFL games from nflverse (nflreadpy), replayed under fictional identities. Decided with Jon on 2026-12-13:
- **IDs only.** Real identity is stored only as IDs (gsis ids, team codes, stadium ids, hashed coach and referee keys). No real name or real play text ever enters the DB: `transform.py` reads named fields only, and `test_ingest.py` dumps the whole DB to prove planted names never survive. Real names exist only in memory, in `source.real_names()`, as the banned set for generation.
- **Identity sticks, names change.** Franchise identity follows relocations (`franchises.py`). Names, cities, nicknames, stadiums and jersey numbers are generated deterministically from the real ID (`names.py`); `curated=True` marks a hand-set value that regeneration never touches.
- **Catalog all, plays on demand.** Every game's schedule and result is in `cataloggame`; its rows are captured when a game is selected. Criteria propose candidates (`criteria.py`); a person approves with `select`.
- **Source, build, session** (Jon, 2026-12-13). Selecting captures the game's nflverse rows into `gamesource`, name-free (`capture.py`: numbers, listed codes, ids; descriptions are scanned in memory for a few keywords, kept as `fb_*` flags). `build.py` turns a source into a `Timeline` (`timeline.py`): plays, the clock as running spans, every stop with a reason, breaks, and the moments a session sends. It is stored in `builtgame` with `VERSION` and the source digest; `fb build` rebuilds, `fb audit` measures a season. The builder explains, never simulates: facts that don't fit (clock, scores, timeouts) fail the build with reasons; guessed labels (TV breaks, unknown stops, repaired timestamps) are warnings. Bump `VERSION` whenever output for the same source changes.
- **Method findings** (nflverse, 2019-2025): `play_id` order is not the order of play (late and corrected rows are appended, even after END_GAME), but quarter, clock and `time_of_day` are right: rows go by quarter, clock running down, then real time; an untimed timeout goes where its counts fit; comment rows keep their listed place (their quarter can be wrong); some timestamps are garbage (trusted only if real time runs forward and the clock never beats it by more than 2.5 s, else placed by the clock); a timeout or pre-snap foul row is stamped when announced, after the clock stopped (the stop before it is its own); timeouts-remaining are post-row; no two-minute-warning rows exist (inferred); UNSPECIFIED no_play rows are pre-snap fouls. Only snaps carry the score (a foul row's can be stale); a timeout entered twice at one instant is dropped. Officials putting the clock back (one in 2016-2025) is a reset: a reading higher than the last, stamped forward within 10 min, that the quarter already showed; it starts a new stretch of the quarter. 2025 builds 284/285 (a timeout count of -1), 2019 267/267.
- **Pure core, thin shell.** `transform`, `capture`, `build`, `audit`, `names` and `criteria` are pure; `ingest` writes; `source` is the only network code.
- **Live sessions** (`pacing`, `text`, `live`, `sessions`, `durable`, `api`). POST /api/sessions starts one on a selected game's newest build (speed 0.25-64, optional trim of stops over 40 s); a runner sends each moment (play, clock start/stop, break start/end) when its time comes. Every `join` answers with the whole game so far plus the clock and any break, so a client that fell behind is simply refreshed. The client never holds future moments, and counts the clock down itself while it runs. Play text is generated from structured fields only (`text.describe`).
- **The server owns each game** (Jon, 2026-12-13). It is multiplayer: clients only watch, and joining or leaving never changes a running game. A session is a build, an origin and a speed (`sessionrecord`); its position is (now - origin) * speed, from real time alone, so a restart lands where the game would have been (downtime is played through). A speed change rebases the origin. Changing a running game belongs to a future admin view; today only PATCH speed exists.
- **Clients see only opaque handles.** A game is its `ref` (random, set on selection), a player is `p1..` per game, a session a random id. Never send `game_id` (real team codes), franchise keys or gsis ids; `wire.py` holds every client shape, and `test_live.py` checks for leaks.
- Pacing is pure over real time; `create_app` takes `now` and `sleep` so tests drive time (`tests/nfl/fixtures.Wall`). Routes that start tasks must be `async` (the loop lives there, not in the threadpool).

## Gotchas

- Fonts are rasterised offline (`vp run gen:fonts`), because canvas text anti-aliases; tests fail if `gfx/fonts/*.ts` is stale.
- `typescript` is 7 (Go), which has no compiler JS API. `.pnpmfile.cjs` gives openapi-typescript its own TS 5.9; leave it.
- `vp check` passes on lint warnings, so web's `check` script is `vp fmt --check && vp lint --deny-warnings` instead.
- `fb` (server/src/fb/cli.py, Typer) is installed editable via `vp run cli:install`; the default DB is anchored to `server/fb.db` via `config.SERVER_DIR`, so it must stay editable. New dependencies need a reinstall.
- Pre-commit formats staged files (`vp staged`, globs in the root `vite.config.ts`, which holds nothing else), then checks, then tests. Web's type check is `lint.options.typeCheck` in web/vite.config.ts; keep it on.
- Format from `web/`, never the root: a root `.prettierignore` makes a root `vp fmt` a no-op, because it would restyle hand-formatted files and generated ones.
- `FB_API_PORT` points Vite's `/api` proxy at another port, so a second stack (an agent's) can run beside Jon's 8000/5173 without taking them over.
- `vp test` / `vp check` are built-ins; `vp run test` / `vp run check` are the project's tasks.
