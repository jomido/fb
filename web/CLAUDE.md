# web/: the client

## Shape (ECS)

- **Loop.** `core/clock.ts` is a pure fixed-step accumulator at 60Hz with `MAX_STEPS = 3`; time past the cap is dropped. `core/loop.ts` runs N steps, then one render with `alpha`.
- **Frame.** 640x360 (`core/frame.ts`), integer-scaled in physical pixels (`core/stage.ts`), nearest-neighbour.
- **World.** `ecs/world.ts`: numeric entities, `defineComponent<T>(name)` tokens, sparse Map stores. `each([A, B], (e, a, b) => ...)` is the hot path; `query` returns a snapshot. Events are double-buffered per step: `emit` now, read via `events()` next step, swapped by `endStep()`.
- **Systems.** `{ name, update(dt) }` from factory functions closed over the world and their deps. Order lives in the scene and is the design. Keep each system's maths in exported pure helpers (`reflect`, `steer`, `between`) and test those.
- **Render.** `renderSystem.update` runs last in a step and records the trail; `render(alpha)` draws pixel-snapped between steps.
- **Network.** Sockets never touch the world. They push `NetEvent`s into an `Inbox`, and `netSystem` drains it at the top of a step. Wire types come from `net/schema.ts` (generated: `vp run gen:api`).
- **Live games.** `live/state.ts` reduces server messages; the client never holds future moments (but the one down being snapped, a `Down` from `plays/down.ts`: the record, which holds its outcome) and counts the clock down itself (`tick`). `ecs/systems/field.ts` draws a down's action strip (`plays/strip.ts`) through `plays/view.ts`; `live/drawing.ts` makes it once a down with the choreographer (`plays/choreograph.ts`, `docs/choreographer.md`); a play's text and score wait for its strip's whistle. Its one hard test is `plays/facts.ts` over `plays/downs.json`, real downs one of each shape (`vp run gen:downs`; stale fails a server test). `plays/rules.ts` reports how a strip looks wrong (`docs/rules.md`), never gating. `node scripts/sheet.ts` draws a down's contact sheet to a PNG. Help text is data in `ui/help.ts`: list any new key there.
- **Lab.** `lab.html` + `src/lab/` is a dev-only page for judging art (`/lab.html` under `vp dev`); the build takes only `index.html`. Pages by `?page=`: logos (`src/teams/`, rules in `docs/art/pixel-art.md` section 10), the overhead field (`src/field/`) players (`src/players/`, section 12), downs (`src/lab/downs.ts`: any down of the library, `fb library`, which the dev server alone serves at `/library/` through `scripts/library.ts`) and scores (`src/lab/scores.ts`: games' scores as they went, from the library's `scores.json`).

## Gotchas

- Fonts are rasterised offline (`vp run gen:fonts`), because canvas text anti-aliases; tests fail if `gfx/fonts/*.ts` is stale. Text may use only glyphs the font has (`glyphOf` falls back to `?` silently).
- `typescript` is 7 (Go), which has no compiler JS API. `.pnpmfile.cjs` gives openapi-typescript its own TS 5.9; leave it.
- `vp check` passes on lint warnings, so `check` is `vp fmt --check && vp lint --deny-warnings` instead. The type check is `lint.options.typeCheck` in `vite.config.ts`; keep it on.
