# server/: the game server and the `fb` command

## Shape

- `app.create_app(settings, engine?, now?, sleep?)`. Routes are closures; tests inject an in-memory engine and a fixed or settable clock. Routes that start tasks must be `async` (the loop lives there, not in the threadpool).
- WS messages are pydantic unions in `messages.py`, merged into OpenAPI as `ServerMessage` / `ClientMessage`.
- After changing models or routes: `vp run server#migration "<msg>"` if tables changed, then `vp run gen:api`. Tests fail on migration drift and on a stale `openapi.json` or `schema.ts`.
- NFL data and live sessions: `src/fb/nfl/` (read its CLAUDE.md first).

## Gotchas

- `fb` (src/fb/cli.py, Typer) is installed editable via `vp run cli:install`; the default DB is anchored to `server/fb.db` via `config.SERVER_DIR`, so it must stay editable. New dependencies need a reinstall. `fb` writes repo files at fixed paths (`curated/teams.json`) even with `FB_DATABASE_URL` set: tests monkeypatch the path.
- Never test against Jon's `fb.db` or ports 8000/5173: use a scratch DB (`FB_DATABASE_URL`) and other ports.
- `vp run server#migration` autogenerates against `fb.db`, and fails when Jon's DB is behind head. Run `uv run alembic upgrade head` and then `uv run alembic revision --autogenerate -m "..."` with `FB_DATABASE_URL` set to a fresh scratch DB.
