/**
 * The record beside the field, pure: a `Down`'s facts as rows (each true fill marked, by
 * `filled`: what the record lacks but the play surely had), its beats with the men named
 * from the game's roster, and the marks on the timeline under the scrubber. The timeline
 * shows the record's beats where the record times them (seconds after the snap) above the
 * drawn strip's events, so a beat drawn away from its time shows.
 */

import type { Beat, Down } from '../plays/down';
import { type Break, RULES } from '../plays/rules';
import { HZ, type ActionStrip } from '../plays/strip';
import type { Marks } from '../plays/view';
import type { GameRecord } from './situation';

export type Row = { readonly label: string; readonly value: string; readonly filled: boolean };

/** A value as shown: what the record lacks is a dash. */
const shown = (v: string | number | boolean | null | undefined): string =>
  v === null || v === undefined ? '-' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v);

/** The down's facts, in reading order; `filled` marks each true fill. */
export const factRows = (d: Down): Row[] => {
  const filled = new Set(d.filled);
  const row = (label: string, key: string, v: string | number | boolean | null): Row => ({
    label,
    value: shown(v),
    filled: filled.has(key),
  });
  const l = d.look;
  const men = (unit: 'offense' | 'defense') => d.players.filter((m) => m.unit === unit).length;
  return [
    row('down', 'down', d.down === null ? null : `${d.down} & ${shown(d.distance)}`),
    row('yardline', 'yardline', d.yardline),
    row('hash', 'hash', d.hash),
    row('two-point', 'two_point', d.two_point),
    row('formation', 'look.formation', l.formation),
    row('offense personnel', 'look.offense_personnel', l.offense_personnel),
    row('linemen', 'look.linemen', l.linemen),
    row('backfield', 'look.backfield', l.backfield),
    row('motion', 'look.motion', l.motion),
    row('no huddle', 'look.no_huddle', l.no_huddle),
    row('defense personnel', 'look.defense_personnel', l.defense_personnel),
    row('box', 'look.box', l.box),
    row('rushers', 'look.rushers', l.rushers),
    row('blitzers', 'look.blitzers', l.blitzers),
    row('coverage', 'look.coverage', l.coverage),
    row('man', 'look.man', l.man),
    row('concept', 'concept', d.concept),
    row('dropback', 'dropback', d.dropback),
    row('gap', 'gap', d.gap),
    row('route', 'route', d.route),
    row('pressure', 'pressure', d.pressure),
    row('passer hit by', 'qb_hit', d.qb_hit.length ? d.qb_hit.join(' ') : null),
    row('out of pocket', 'out_of_pocket', d.out_of_pocket),
    row('thrown away', 'throwaway', d.throwaway),
    row('dropped', 'drop', d.drop),
    row('contested', 'contested', d.contested),
    row('created', 'created', d.created),
    row('length', 'length', d.length === null ? null : `${d.length} s`),
    row('wiped', 'wiped', d.wiped),
    row('snapped by', 'snapped', d.snapped),
    row(
      'men',
      'players',
      d.players.length ? `${men('offense')} on offense, ${men('defense')} on defense` : null,
    ),
  ];
};

/** A man by his ref, as the game names him: '#12 A. Name QB'; a ref the roster lacks, bare. */
export const namer = (record: GameRecord): ((ref: string) => string) => {
  const by = new Map(record.roster.map((p) => [p.ref, p]));
  return (ref) => {
    const p = by.get(ref);
    if (!p) return ref;
    return [
      p.number === null || p.number === undefined ? '' : `#${p.number}`,
      p.short,
      p.position ?? '',
    ]
      .filter(Boolean)
      .join(' ');
  };
};

export type BeatRow = {
  readonly kind: string;
  /** Seconds after the snap, or '-' when the record does not time it. */
  readonly when: string;
  readonly who: string;
  /** Where: yards past the line and the lane. */
  readonly at: string;
  /** How it ended, a kick's result, a foul. */
  readonly more: string;
  /** Which of its parts are true fills ('t', 'at'). */
  readonly filled: readonly string[];
  /** In the chain after a bar (after a fumble or a lateral). */
  readonly chain: boolean;
};

const beatRow = (
  b: Beat,
  path: string,
  filled: ReadonlySet<string>,
  name: (r: string) => string,
  chain: boolean,
): BeatRow => ({
  kind: b.kind,
  when: b.t === null ? '-' : `${b.t.toFixed(2)} s`,
  who: b.who.map(name).join(', ') || '-',
  at:
    b.at === null
      ? '-'
      : [b.at.x === null ? '' : `${b.at.x} yd`, b.at.lane ?? ''].filter(Boolean).join(' ') || '-',
  more: [b.how, b.result, b.foul, b.dead ? 'dead' : null].filter(Boolean).join(', '),
  filled: ['t', 'at'].filter((k) => filled.has(`${path}.${k}`)),
  chain,
});

/** The beats, then the chain, in order, men named. */
export const beatRows = (d: Down, name: (ref: string) => string): BeatRow[] => {
  const filled = new Set(d.filled);
  return [
    ...d.beats.map((b, i) => beatRow(b, `beats.${i}`, filled, name, false)),
    ...d.chain.map((b, i) => beatRow(b, `chain.${i}`, filled, name, true)),
  ];
};

export type Mark = {
  readonly tick: number;
  readonly label: string;
  /** A beat at the record's time (above), or an event as drawn (below). */
  readonly record: boolean;
};

/** The timeline's marks: the record's timed beats, and the strip's events, by tick. */
export const marks = (d: Down, strip: ActionStrip): Mark[] => {
  const snap = strip.snap;
  const timed =
    snap === null
      ? []
      : [...d.beats, ...d.chain]
          .filter((b) => b.t !== null && b.kind !== 'foul')
          .map((b) => ({ tick: snap + Math.round(b.t! * HZ), label: b.kind, record: true }));
  const drawn = strip.events.map((e) => ({ tick: e.tick, label: e.kind, record: false }));
  return [...timed, ...drawn].toSorted((a, b) => a.tick - b.tick);
};

/**
 * Rows for labels along a line so none overlaps the one before it in its row: each label
 * from `x` for `width` px, in order of x; the first row it fits. Pure.
 */
export const lanes = (labels: readonly { x: number; width: number }[], gap = 4): number[] => {
  const ends: number[] = [];
  return labels.map(({ x, width }) => {
    let row = ends.findIndex((end) => x >= end + gap);
    if (row < 0) row = ends.length;
    ends[row] = x + width;
    return row;
  });
};

export type BreakRow = {
  readonly n: number;
  readonly says: string;
  readonly men: readonly string[];
  readonly from: number;
  readonly to: number;
};

/** The rules a strip breaks, one row a rule and span, its men named, in the rules' order. */
export const breakRows = (breaks: readonly Break[], name: (ref: string) => string): BreakRow[] => {
  const rows = new Map<
    string,
    { n: number; says: string; men: string[]; from: number; to: number }
  >();
  for (const b of breaks) {
    const rule = RULES.find((r) => r.id === b.rule)!;
    const key = `${rule.n}/${b.from}/${b.to}`;
    const row = rows.get(key) ?? { n: rule.n, says: rule.says, men: [], from: b.from, to: b.to };
    row.men.push(name(b.who));
    rows.set(key, row);
  }
  return [...rows.values()].toSorted((a, b) => a.n - b.n || a.from - b.from);
};

/** The men breaking a rule at a tick, outlined in `colour` (plays/view.ts marks). */
export const marksAt = (breaks: readonly Break[], tick: number, colour: number): Marks => ({
  outline: new Map(
    breaks.filter((b) => b.from <= tick && tick <= b.to).map((b) => [b.who, colour]),
  ),
});
