/**
 * Searching the library's downs (`index.json`, lab/situation.ts), pure. Each facet reads
 * values off a down (none when the record lacks it: such a down never matches a value of
 * it); a search picks at most one value a facet, and words the play's text must hold. The
 * counts beside each value are of the downs that meet every other choice, so a value shows
 * what picking it would leave. Raw facts, bucketed where a number reads better as a range;
 * an outcome is what the beats say, and "gained the distance" is only yards against the
 * distance (a first down by penalty is not one).
 */

import type { DownEntry } from './situation';

export type Group = 'situation' | 'look' | 'play' | 'outcome';
export const GROUPS: readonly { group: Group; label: string }[] = [
  { group: 'situation', label: 'Situation' },
  { group: 'look', label: 'Look' },
  { group: 'play', label: 'Play' },
  { group: 'outcome', label: 'Outcome' },
];

export type Facet = {
  /** Its name in the URL. */
  readonly key: string;
  readonly label: string;
  readonly group: Group;
  readonly of: (e: DownEntry) => readonly string[];
  /** Values in this order; otherwise the commonest first. */
  readonly order?: readonly string[];
};

const one = (v: string | number | null | undefined): readonly string[] =>
  v === null || v === undefined ? [] : [String(v)];
const yesNo = (v: boolean | null | undefined): readonly string[] =>
  v === null || v === undefined ? [] : [v ? 'yes' : 'no'];
const bucket =
  (edges: readonly (readonly [number, string])[]) =>
  (n: number | null | undefined): readonly string[] => {
    if (n === null || n === undefined) return [];
    const hit = edges.find(([top]) => n <= top);
    return hit ? [hit[1]] : [];
  };

const DISTANCE = [
  [1, '1'],
  [3, '2-3'],
  [6, '4-6'],
  [10, '7-10'],
  [Infinity, '11+'],
] as const;
const ZONE = [
  [10, 'own 1-10'],
  [49, 'own 11-49'],
  [79, '50 to opp 21'],
  [94, 'red zone 20-6'],
  [99, 'opp 5-1'],
] as const;
const MARGIN = [
  [-9, 'down 9+'],
  [-1, 'down 1-8'],
  [0, 'level'],
  [8, 'up 1-8'],
  [Infinity, 'up 9+'],
] as const;
const GAINED = [
  [-1, 'a loss'],
  [0, 'none'],
  [4, '1-4'],
  [9, '5-9'],
  [19, '10-19'],
  [Infinity, '20+'],
] as const;
const labels = (edges: readonly (readonly [number, string])[]): string[] => edges.map(([, l]) => l);

/** 'Q4, last 2 min' and the like: the clocks that change the calls. */
const clockOf = (e: DownEntry): readonly string[] => {
  if (e.qtr === null || e.clock === null) return [];
  const half = e.qtr === 2 || e.qtr === 4;
  if (e.qtr > 4) return ['overtime'];
  if (half && e.clock <= 120) return ['last 2 min of a half'];
  if (e.qtr === 4 && e.clock <= 300) return ['Q4, 5 to 2 min'];
  return ['earlier'];
};

const beatsOf = (e: DownEntry) => [...e.down.beats, ...e.down.chain];

/** What came of it, by the beats: every kind but the plain ones, and the distance gained. */
const outcomeOf = (e: DownEntry): readonly string[] => {
  const kinds = new Set(beatsOf(e).map((b) => b.kind));
  for (const plain of ['handoff', 'throw', 'catch', 'tackle', 'dead', 'foul', 'attempt'] as const)
    kinds.delete(plain);
  const out = [...kinds].map(String);
  const d = e.down;
  if (
    !d.wiped &&
    d.distance !== null &&
    e.yards !== null &&
    e.yards >= d.distance &&
    !kinds.has('touchdown')
  )
    out.push('gained the distance');
  if (beatsOf(e).some((b) => b.how === 'touchback')) out.push('touchback');
  if (d.wiped) out.push('no play (a foul)');
  return out;
};

/** The facet of the game a down is in: its values are refs, which the panel names. */
export const GAME_FACET = 'game';

export const FACETS: readonly Facet[] = [
  { key: GAME_FACET, label: 'game', group: 'situation', of: (e) => [e.game] },
  {
    key: 'qtr',
    label: 'quarter',
    group: 'situation',
    of: (e) => one(e.qtr),
    order: ['1', '2', '3', '4', '5'],
  },
  {
    key: 'clock',
    label: 'clock',
    group: 'situation',
    of: clockOf,
    order: ['earlier', 'Q4, 5 to 2 min', 'last 2 min of a half', 'overtime'],
  },
  {
    key: 'down',
    label: 'down',
    group: 'situation',
    of: (e) => one(e.down.down),
    order: ['1', '2', '3', '4'],
  },
  {
    key: 'togo',
    label: 'to go',
    group: 'situation',
    of: (e) => bucket(DISTANCE)(e.down.down === null ? null : e.down.distance),
    order: labels(DISTANCE),
  },
  {
    key: 'zone',
    label: 'field',
    group: 'situation',
    of: (e) => bucket(ZONE)(e.down.yardline),
    order: labels(ZONE),
  },
  {
    key: 'margin',
    label: 'score',
    group: 'situation',
    of: (e) => bucket(MARGIN)(e.margin),
    order: labels(MARGIN),
  },
  { key: 'two', label: 'two-point try', group: 'situation', of: (e) => yesNo(e.down.two_point) },
  { key: 'formation', label: 'formation', group: 'look', of: (e) => one(e.down.look.formation) },
  {
    key: 'opers',
    label: 'offense personnel',
    group: 'look',
    of: (e) => one(e.down.look.offense_personnel),
  },
  {
    key: 'dpers',
    label: 'defense personnel',
    group: 'look',
    of: (e) => one(e.down.look.defense_personnel),
  },
  {
    key: 'backfield',
    label: 'in the backfield',
    group: 'look',
    of: (e) => one(e.down.look.backfield),
  },
  { key: 'box', label: 'in the box', group: 'look', of: (e) => one(e.down.look.box) },
  { key: 'rushers', label: 'rushers', group: 'look', of: (e) => one(e.down.look.rushers) },
  { key: 'blitzers', label: 'blitzers', group: 'look', of: (e) => one(e.down.look.blitzers) },
  { key: 'coverage', label: 'coverage', group: 'look', of: (e) => one(e.down.look.coverage) },
  { key: 'man', label: 'man coverage', group: 'look', of: (e) => yesNo(e.down.look.man) },
  { key: 'motion', label: 'motion', group: 'look', of: (e) => yesNo(e.down.look.motion) },
  { key: 'huddle', label: 'no huddle', group: 'look', of: (e) => yesNo(e.down.look.no_huddle) },
  { key: 'play', label: 'play', group: 'play', of: (e) => one(e.kind) },
  { key: 'concept', label: 'concept', group: 'play', of: (e) => one(e.down.concept) },
  { key: 'dropback', label: 'dropback', group: 'play', of: (e) => yesNo(e.down.dropback) },
  { key: 'gap', label: 'run gap', group: 'play', of: (e) => one(e.down.gap) },
  { key: 'route', label: 'route', group: 'play', of: (e) => one(e.down.route?.toLowerCase()) },
  { key: 'pressure', label: 'pressure', group: 'play', of: (e) => yesNo(e.down.pressure) },
  {
    key: 'hit',
    label: 'passer hit',
    group: 'play',
    of: (e) =>
      e.down.pressure === null && e.down.qb_hit.length === 0 ? [] : yesNo(e.down.qb_hit.length > 0),
  },
  {
    key: 'pocket',
    label: 'out of the pocket',
    group: 'play',
    of: (e) => yesNo(e.down.out_of_pocket),
  },
  { key: 'contested', label: 'contested', group: 'play', of: (e) => yesNo(e.down.contested) },
  { key: 'drop', label: 'dropped', group: 'play', of: (e) => yesNo(e.down.drop) },
  { key: 'throwaway', label: 'thrown away', group: 'play', of: (e) => yesNo(e.down.throwaway) },
  { key: 'created', label: 'created', group: 'play', of: (e) => yesNo(e.down.created) },
  { key: 'outcome', label: 'outcome', group: 'outcome', of: outcomeOf },
  {
    key: 'gained',
    label: 'yards',
    group: 'outcome',
    of: (e) => bucket(GAINED)(e.yards),
    order: labels(GAINED),
  },
  {
    key: 'kick',
    label: 'kick',
    group: 'outcome',
    of: (e) => beatsOf(e).flatMap((b) => one(b.result)),
  },
  {
    key: 'foul',
    label: 'foul',
    group: 'outcome',
    of: (e) => [...new Set(beatsOf(e).flatMap((b) => one(b.foul)))],
  },
];

/** A search: a value for some facets (by key), and words the text must hold. */
export type Search = { readonly picks: Readonly<Record<string, string>>; readonly text: string };
export const NO_SEARCH: Search = { picks: {}, text: '' };

export const searching = (s: Search): boolean =>
  Object.keys(s.picks).length > 0 || s.text.trim() !== '';

/** The index made ready to search: each facet's values for each down, and the text. */
export type Prepared = {
  readonly entries: readonly DownEntry[];
  readonly values: readonly (readonly (readonly string[])[])[];
  readonly text: readonly string[];
};

export const prepare = (entries: readonly DownEntry[]): Prepared => ({
  entries,
  values: FACETS.map((f) => entries.map(f.of)),
  text: entries.map((e) => e.text.toLowerCase()),
});

export type Found = {
  /** The downs that meet every choice, by their place in the index (its order). */
  readonly hits: readonly number[];
  /** For each facet, by key: how many downs meeting every other choice have each value. */
  readonly counts: ReadonlyMap<string, ReadonlyMap<string, number>>;
};

export const run = (p: Prepared, s: Search): Found => {
  const chosen = FACETS.map((f) => s.picks[f.key] ?? null);
  const words = s.text.toLowerCase().split(/\s+/).filter(Boolean);
  const counts = FACETS.map(() => new Map<string, number>());
  const add = (fi: number, i: number) => {
    for (const v of p.values[fi]![i]!) counts[fi]!.set(v, (counts[fi]!.get(v) ?? 0) + 1);
  };
  const hits: number[] = [];
  for (let i = 0; i < p.entries.length; i++) {
    if (!words.every((w) => p.text[i]!.includes(w))) continue;
    let failed = -1;
    let fails = 0;
    for (let fi = 0; fi < FACETS.length && fails < 2; fi++) {
      const want = chosen[fi] ?? null;
      if (want !== null && !p.values[fi]![i]!.includes(want)) {
        failed = fi;
        fails++;
      }
    }
    if (fails === 0) {
      hits.push(i);
      for (let fi = 0; fi < FACETS.length; fi++) add(fi, i);
    } else if (fails === 1) add(failed, i);
  }
  return { hits, counts: new Map(FACETS.map((f, fi) => [f.key, counts[fi]!])) };
};

/** A facet's values to offer, with their counts: in its order, or commonest first; a
 * value picked is always offered, even when nothing has it. */
export const optionsOf = (
  f: Facet,
  counts: ReadonlyMap<string, number>,
  picked: string | null,
): { value: string; count: number }[] => {
  const all = [...counts].map(([value, count]) => ({ value, count }));
  if (picked !== null && !counts.has(picked)) all.push({ value: picked, count: 0 });
  const order = f.order;
  return order
    ? all.toSorted((a, b) => rank(order, a.value) - rank(order, b.value))
    : all.toSorted((a, b) => b.count - a.count || a.value.localeCompare(b.value));
};
const rank = (order: readonly string[], v: string): number => {
  const i = order.indexOf(v);
  return i < 0 ? order.length : i;
};

/** The search in a URL: `f.KEY=value` for each pick, `q=` the text. */
export const searchOf = (q: URLSearchParams): Search => {
  const picks: Record<string, string> = {};
  for (const f of FACETS) {
    const v = q.get(`f.${f.key}`);
    if (v) picks[f.key] = v;
  }
  return { picks, text: q.get('q') ?? '' };
};

export const searchParams = (s: Search): [string, string][] => [
  ...FACETS.filter((f) => s.picks[f.key] !== undefined).map((f): [string, string] => [
    `f.${f.key}`,
    s.picks[f.key]!,
  ]),
  ...(s.text.trim() ? [['q', s.text.trim()] as [string, string]] : []),
];

/**
 * The found down `step` places on from the down shown (`game`, `seq`), in the library's
 * order (games by `rank`, then seq); from a down not found, the nearest found that way.
 * Stops at the ends; null when nothing is found.
 */
export const stepFound = (
  hits: readonly DownEntry[],
  rank: (game: string) => number,
  game: string,
  seq: number,
  step: number,
): DownEntry | null => {
  if (hits.length === 0) return null;
  const at = hits.findIndex((e) => e.game === game && e.seq === seq);
  if (at >= 0) return hits[Math.max(0, Math.min(hits.length - 1, at + step))]!;
  const here = rank(game);
  const after = (e: DownEntry) => rank(e.game) > here || (rank(e.game) === here && e.seq > seq);
  if (step > 0) return hits.find(after) ?? hits.at(-1)!;
  return hits.findLast((e) => !after(e)) ?? hits[0]!;
};
