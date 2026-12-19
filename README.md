# fb

A pixel-art game: TypeScript + Pixi.js on the front, Python (FastAPI, SQLModel, sqlite) on the back, driven by [Vite+](https://viteplus.dev).

## Setup

Needs `vp` (Vite+) and `uv`. Both pin their own runtimes (Node via `devEngines`, Python 3.14 via `server/.python-version`).

```sh
vp install                      # JS deps (pnpm workspace: web/, server/)
(cd server && uv sync)          # Python deps
git init && vp hooks enable     # once per clone: installs the pre-commit dispatcher
```

## Commands (from the root)

```sh
vp run dev        # web on :5173 (proxies /api, incl. the socket) + API on :8000 (migrates first)
vp run test       # vitest + pytest
vp run check      # oxfmt + oxlint (type-aware, type-checked, warnings fail) + ruff + ty
vp run verify     # check, then test: what the pre-commit hook runs
vp run gen:api    # server/openapi.json -> web/src/net/schema.ts
vp run gen:fonts  # web/src/assets/fonts/*.ttf -> web/src/gfx/fonts/*.ts (exact pixel glyphs)
vp run gen:downs  # server/src/fb/nfl/contract.json, filled -> web/src/plays/downs.json (real downs)
```

NFL data (nflverse, under fictional names) goes through the `fb` command. Install it once with
`vp run cli:install` (an editable `uv tool install`, so it always runs the current code; re-run it only
when server dependencies change). `fb --install-completion` adds tab completion.

```sh
fb help
fb catalog                          # every game since 1999 (2 MB the first time)
fb candidates --season 2025         # games worth replaying, ranked (-s 2025 -n 5)
fb select 2025_16_LA_SEA            # approve: capture its data, build it, print its link
fb selected                         # selected games, their builds and links
fb build --all                      # rebuild every captured game with the current method (offline)
fb audit --season 2019              # how many of a season's games fit the method and what its downs fill, and why not
fb lengths                          # the median timed length of a down by kind and yards (lengths.json)
fb downs REF -o ~/g.json            # a built game as the client gets it: plays and downs (outside the repo only)
fb library 2023                     # build seasons into the lab's library (its own database, FB_LIBRARY)
fb teams name                       # pick each team's city, nickname, abbreviation (saved as you go)
fb teams apply                      # put them in the database and rebuild every game
fb refresh 2019 2023                # download nflverse data again (default: every season held)
```

nflverse downloads are cached until `fb refresh` (the user cache dir, ~30 MB a season): commands read
what they have, and note any source more than 30 days old. A refresh changes no selected game until it is
selected again.

Selecting a game stores a name-free copy of its nflverse rows and builds it: the full game clock
(interpolated between plays), timeouts, breaks (halftime, timeouts, the two-minute warning) and fouls, as
one document per build version. A game whose data does not fit the method, or with a down it can't draw
yet, is refused with the reasons (a rebuild that fails keeps the earlier build); change the method (`server/src/fb/nfl/build.py`, bump `VERSION`), then `fb build --all`.

`fb` works from any directory: the database defaults to `server/fb.db` (`FB_DATABASE_URL` overrides),
and every command migrates it to head first.

Watch one live: with `vp run dev` up, open `http://localhost:5173` and pick a game (up/down, left/right
for pace, T to play down time in full (each stop is cut to 10 s otherwise), Enter; `?` or the corner button lists every key). That starts a session at `?session=<id>`, which anyone can open to
join it; `fb selected` also prints each game's direct `?game=<ref>` link.
A session's position depends only on when it started and its speed, so the server plays through its own
downtime; it only ever sends what has happened, and every join gets the whole game so far.
`PATCH /api/sessions/<id>` with `{"speed": 4}` changes pace for everyone watching.

Per package: `vp run web#test`, `vp run server#check`, and so on. Server only:
`vp run server#migration "add thing"` autogenerates a migration; `vp run server#fix` applies ruff's fixes;
`vp run server#alembic <command>` runs any Alembic command (`current`, `history`, `heads`, `check`, `downgrade -1`…).

## Pre-commit

`.vite-hooks/pre-commit` runs, in order:

1. `vp staged`: formats your staged files and re-stages them (web with oxfmt and web's config, via
   `tools/staged/fmt-web.sh`; server with `ruff check --fix` and `ruff format`). The globs live in the root
   `vite.config.ts`. Unstaged changes are set aside meanwhile, so a partly staged file commits only what you
   staged, formatted.
2. Every check: format, lint and types for both halves (web type-checks through `vp lint`; server runs ty).
3. Every test.

- `FB_SKIP_TESTS=1 git commit ...` runs the checks but skips the tests.
- `VP_GIT_HOOKS=0 git commit ...` (or `--no-verify`) skips the hook entirely.

## Data and credits

Games are real NFL games from [nflverse](https://github.com/nflverse), replayed under fictional
names. Play-by-play, rosters and schedules come from nflverse. FTN charting (2022 on) and who was
on the field (2023 on) are **FTN Data via nflverse**; who was on the field 2016 to 2022 is **NFL
NextGenStats via nflverse**. Both are licensed
[CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The game's help (`?`) carries the
same credit.

## Layout

```
web/                  Vite+ app (pnpm package "web")
  src/core/           frame, fixed-step clock, loop, stage, keys, rng
  src/ecs/            world, components, events, systems/
  src/scenes/         scenes compose a world and its system order
  src/live/           live game state (pure reducer, feed fitting) and the ?game= / ?session= target
  src/net/            REST client, socket, inbox, generated schema.ts
  src/gfx/            palette (Resurrect 64), pixel text (fonts/, text.ts, label.ts)
  src/assets/fonts/   m5x7, m6x11 TTFs (read by the generator only, never shipped)
  scripts/            gen-api.ts (OpenAPI -> TS), gen-fonts.ts (TTF -> glyph tables)
server/               uv project (also a workspace package, for vp tasks)
  src/fb/             app factory, fb CLI (cli.py), models, functional core (saves.py), shell (store.py, hub.py)
  src/fb/nfl/         nflverse: catalog, captured sources, game builds, fictional identities, criteria;
                      live sessions: pacing, generated play text, the client view, session runner, routes
  migrations/         Alembic
  openapi.json        committed; the frontend's source of types
tools/lint/house.js   oxlint plugin: house/no-class
art/palette/          palette for tools (.gpl for Aseprite, .hex)
docs/art/pixel-art.md the pixel-art rules: read before drawing
docs/choreographer.md what the choreographer is (a Down to an action strip); docs/rules.md, its rules
```
