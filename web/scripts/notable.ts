/**
 * Notable games: the lab's Scores page marks games to look at later, each with a note.
 * The dev server keeps the list as notable.json in the library's folder (library.ts),
 * outside the repo; the page reads and writes it whole. Pure, and free of Node, so the
 * dev server and the page share it.
 *
 * A game is its library ref, which `fb library` keeps while library.db lives; its label
 * (teams, final score, season and week) keeps an entry readable if the library is ever
 * made anew.
 */

export type NotableGame = {
  /** The game's ref in the library. */
  readonly game: string;
  /** How the game reads when marked, e.g. `FAU 23 - LAM 29, 2023 week 4, OT`. */
  readonly label: string;
  readonly note: string;
  /** When marked, ISO 8601. */
  readonly marked: string;
};

export type Notable = { readonly games: readonly NotableGame[] };

export const NOTABLE_FILE = 'notable.json';
/** The most the dev server takes for the list. */
export const NOTABLE_MAX_BYTES = 256 * 1024;

export const EMPTY: Notable = { games: [] };

const isEntry = (x: unknown): x is NotableGame => {
  if (typeof x !== 'object' || x === null) return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.game === 'string' &&
    /^[0-9a-f]{1,16}$/.test(e.game) &&
    typeof e.label === 'string' &&
    typeof e.note === 'string' &&
    typeof e.marked === 'string'
  );
};

/** The list, if `x` is one (each game once); otherwise null. */
export const notableOf = (x: unknown): Notable | null => {
  if (typeof x !== 'object' || x === null) return null;
  const games = (x as Record<string, unknown>).games;
  if (!Array.isArray(games) || !games.every(isEntry)) return null;
  const refs = new Set(games.map((g) => g.game));
  if (refs.size !== games.length) return null;
  return { games: games.map(({ game, label, note, marked }) => ({ game, label, note, marked })) };
};

export const isMarked = (n: Notable, game: string): boolean => n.games.some((g) => g.game === game);

export const noteOf = (n: Notable, game: string): string =>
  n.games.find((g) => g.game === game)?.note ?? '';

/** Marked at the end of the list, or unmarked, note and all. */
export const toggle = (n: Notable, entry: NotableGame): Notable =>
  isMarked(n, entry.game)
    ? { games: n.games.filter((g) => g.game !== entry.game) }
    : { games: [...n.games, entry] };

/** A marked game's note set; an unmarked game is left alone. */
export const withNote = (n: Notable, game: string, note: string): Notable => ({
  games: n.games.map((g) => (g.game === game ? { ...g, note } : g)),
});
