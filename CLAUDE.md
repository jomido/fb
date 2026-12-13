# CLAUDE.md: fb

Pixel-art game. `web/` is TypeScript + Pixi.js 8 on Vite+ (`vp`, pnpm workspace). `server/` is Python 3.14 + FastAPI + SQLModel + sqlite + Alembic (uv). The README has the commands; `vp run verify` is the full gate.

**Where guidance goes.** This file is loaded in every session, so it holds only what applies to every task. Guidance for one area goes in that area's CLAUDE.md (loaded when working there): `web/`, `server/`, `server/src/fb/nfl/`. Facts about how code works go in its docstring. Long references go in `docs/`, with a one-line pointer. `server/tests/test_docs.py` caps each file's size: when one fills, move or prune, don't raise the cap.

**Plans.** The plan in progress is `plans/current.md`: read it at the start of a session, tick items and add to its log as work lands. A finished plan moves to `plans/retired/`.

## House rules (Jon's, non-negotiable)

- **Functional core, imperative shell.** Pure functions over plain data in the middle; Pixi, DOM, sockets, fetch, sessions and clocks at the edges, passed in.
- **TypeScript: no classes, ever.** Plain objects and closures (`createX()` returning an object). Enforced by `house/no-class` (tools/lint/house.js). Type closure objects with property syntax (`step: (dt: number) => void`, not `step(dt): void`), because there is no `this` and the `unbound-method` lint fails on method syntax.
- **Python: classes are data only** (pydantic/SQLModel/dataclass/Enum...). Behaviour lives in module functions; methods only for data-model semantics (dunders, properties, validators). Enforced by `server/tests/test_architecture.py`.
- **Git is Jon's.** Never run a git command that changes anything without the passphrase from his global CLAUDE.md. Suggest commit messages as a single lead line followed by short bullets.
- **No real names.** Real NFL people, play text and team identities never reach the DB or a client; see `server/src/fb/nfl/CLAUDE.md` before touching NFL data.

## Art

**Read `docs/art/pixel-art.md` before drawing anything.** In brief: 640x360, whole-number scale; a pure-overhead tactical region inside a classic 3/4 world, on one screen, with units crossing between them (two sprite sets, one anchor); 16px tiles, actors in 32x32 cells; strict Resurrect 64 (`web/src/gfx/palette.ts`, no colour literals elsewhere, test-enforced); painted light from the top left; alpha 0 or 1; no engine scale, rotation or mirroring on lit art; selective outlines on actors only; m5x7/m6x11 text via `createLabel`, never Pixi `Text`.

## Gotchas (whole repo)

- Pre-commit formats staged files (`vp staged`, globs in the root `vite.config.ts`, which holds nothing else), then checks, then tests.
- Format from `web/`, never the root: a root `.prettierignore` makes a root `vp fmt` a no-op, because it would restyle hand-formatted files and generated ones.
- `FB_API_PORT` points Vite's `/api` proxy at another port, so a second stack (an agent's) can run beside Jon's 8000/5173 without taking them over.
- `vp test` / `vp check` are built-ins; `vp run test` / `vp run check` are the project's tasks.
