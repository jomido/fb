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
```

NFL data (nflverse, under fictional names):

```sh
vp run server#nfl catalog                         # every game since 1999 (~4 s, 2 MB)
vp run server#nfl candidates --season 2025        # games worth replaying, ranked
vp run server#nfl select 2025_16_LA_SEA           # approve: import its plays (~70 KB)
vp run server#nfl selected
```

Per package: `vp run web#test`, `vp run server#check`, and so on. Server only:
`vp run server#migration "add thing"` autogenerates a migration; `vp run server#fix` applies ruff's fixes.

## Pre-commit

`.vite-hooks/pre-commit` runs every check and then every test.

- `FB_SKIP_TESTS=1 git commit ...` runs the checks but skips the tests.
- `VP_GIT_HOOKS=0 git commit ...` (or `--no-verify`) skips the hook entirely.

## Layout

```
web/                  Vite+ app (pnpm package "web")
  src/core/           frame, fixed-step clock, loop, stage, keys, rng
  src/ecs/            world, components, events, systems/
  src/scenes/         scenes compose a world and its system order
  src/net/            REST client, socket, inbox, generated schema.ts
  src/gfx/            palette (Resurrect 64), pixel text (fonts/, text.ts, label.ts)
  src/assets/fonts/   m5x7, m6x11 TTFs (read by the generator only, never shipped)
  scripts/            gen-api.ts (OpenAPI -> TS), gen-fonts.ts (TTF -> glyph tables)
server/               uv project (also a workspace package, for vp tasks)
  src/fb/             app factory, models, functional core (saves.py), shell (store.py, hub.py)
  src/fb/nfl/         nflverse import: catalog, plays, fictional identities, candidate criteria, CLI
  migrations/         Alembic
  openapi.json        committed; the frontend's source of types
tools/lint/house.js   oxlint plugin: house/no-class
art/palette/          palette for tools (.gpl for Aseprite, .hex)
docs/art/pixel-art.md the pixel-art rules: read before drawing
```
