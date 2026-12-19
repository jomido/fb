/**
 * THE LINEUP: where every man stands at the set, from the down's look and its men. Pure.
 *
 * Offense: the line around the center (1.5 yd apart, just behind the ball), tight ends on
 * its ends, the quarterback by the formation (under center, shotgun, pistol), the backs
 * behind or beside him, the receivers spread to both sidelines, the field side (the wider
 * one) first. Seven on the line: the outermost man on each side steps up when the line has
 * five. A kneel lines up in the victory formation instead: everyone tight, two up backs
 * beside the quarterback and one deep behind him.
 *
 * Defense: the front across from the line (its ends outside the tackles; a 3-4's outside
 * linebackers on the edge), linebackers behind, corners over the widest receivers (pressed
 * in man, off in zone), a nickel over a slot, and as many safeties deep as the coverage
 * keeps there (none for cover 0, one for cover 1 and 3, else two).
 */

import type { Facing } from '../players/body';
import type { StateName } from '../players/poses';
import type { Down } from './down';
import { HALF_WIDTH, middle, sideline } from './geometry';
import type { Player } from './men';
import type { Point } from './strip';

export type Spot = {
  readonly id: string;
  readonly at: Point;
  readonly facing: Facing;
  readonly stance: StateName;
};

/** Yards between linemen, centre to centre. */
export const SPLIT = 1.5;
/** How far inside the sideline the widest receiver stands. */
export const WIDE_IN = 8;

type Place = { at: Point; stance: StateName };

const byPos = (order: readonly string[]) => (a: Player, b: Player) =>
  (order.indexOf(a.pos) + 1 || 99) - (order.indexOf(b.pos) + 1 || 99);

/** The offensive line: the center at the ball, then out by pairs, an extra man right first. */
const line = (ol: readonly Player[]): Map<string, Place> => {
  const sorted = [...ol].sort(byPos(['C', 'G', 'OG', 'T', 'OT', 'OL']));
  const out = new Map<string, Place>();
  sorted.forEach((m, i) => {
    const k = Math.ceil(i / 2);
    const y = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * k * SPLIT;
    out.set(m.id, { at: [i === 0 ? -0.5 : -0.8, y], stance: i === 0 ? 'snap' : 'stance3' });
  });
  return out;
};

const edges = (placed: Map<string, Place>, ids: readonly string[]): [number, number] => {
  const ys = ids.map((id) => placed.get(id)!.at[1]);
  return [Math.min(0, ...ys), Math.max(0, ...ys)];
};

/** The quarterback and backs by the formation. */
const backfield = (
  formation: Down['look']['formation'],
  qb: Player | undefined,
  backs: readonly Player[],
  wide: 1 | -1,
): Map<string, Place> => {
  const out = new Map<string, Place>();
  const set = (m: Player | undefined, at: Point, stance: StateName = 'stance2') =>
    m && out.set(m.id, { at, stance });
  const sorted = [...backs].sort(byPos(['FB', 'RB', 'HB']));
  if (formation === 'shotgun') {
    set(qb, [-5, 0], 'shotgun');
    const spots: Point[] = [
      [-5, -1.8 * wide],
      [-5, 1.8 * wide],
      [-3, -1.8 * wide],
    ];
    [...sorted].reverse().forEach((m, i) => set(m, spots[i] ?? [-7, 0]));
  } else if (formation === 'pistol') {
    set(qb, [-4, 0], 'shotgun');
    const spots: Point[] = [
      [-7, 0],
      [-4, -1.8 * wide],
      [-4, 1.8 * wide],
    ];
    [...sorted].reverse().forEach((m, i) => set(m, spots[i] ?? [-9, 0]));
  } else {
    set(qb, [-1.2, 0], 'underCenter');
    const spots: Point[][] = [
      [],
      [[-6.5, 0]],
      [
        [-4, 0],
        [-6.8, 0],
      ],
      [
        [-4, -1.8],
        [-4, 1.8],
        [-6.8, 0],
      ],
    ];
    const row = spots[Math.min(3, sorted.length)]!;
    sorted.forEach((m, i) => set(m, row[i] ?? [-8.5, i % 2 ? 2 : -2]));
  }
  return out;
};

/** The offense, its line edges, and where its receivers stand on each side. */
const offense = (
  down: Down,
  men: readonly Player[],
): { placed: Map<string, Place>; wides: Map<-1 | 1, Point[]>; edge: [number, number] } => {
  const hash = down.hash ?? 0;
  const of = (g: string) => men.filter((m) => m.group === g);
  const ol = of('OL');
  const placed = line(ol);
  const edge = edges(
    placed,
    ol.map((m) => m.id),
  );
  // The field side, the wider one, gets the first receiver of each pair.
  const wide: 1 | -1 = hash > 0 ? -1 : 1;
  // The quarterback takes the snap, unless the record hands it or throws it to him (a trick
  // play: then he lines up as a receiver). Without one, a back not handed it takes it, else a
  // receiver, else anyone off the line (a fake from the kicking unit).
  const handed = new Set(down.beats.filter((b) => b.kind === 'handoff').flatMap((b) => b.who));
  const thrownTo = new Set(down.beats.filter((b) => b.kind === 'throw').flatMap((b) => b.who));
  const free = (m: Player) => !handed.has(m.id) && !thrownTo.has(m.id);
  const qb =
    of('QB').find(free) ??
    [...of('RB'), ...of('WR'), ...of('TE'), ...of('K'), ...of('QB')].find(
      (m) => free(m) && m.id !== down.snapped,
    ) ??
    of('QB')[0];
  const others = men.filter((m) => m.group !== 'OL' && m !== qb);
  // The backfield the record counts: the backs, then the man handed it (a receiver or an end
  // lined up as a back).
  const backs = others.filter((m) => m.group === 'RB');
  for (const m of others.filter((p) => p.group !== 'RB' && handed.has(p.id)))
    if (backs.length < (down.look.backfield ?? 0)) backs.push(m);
  const wides = new Map<-1 | 1, Point[]>([
    [-1, []],
    [1, []],
  ]);

  if (down.beats.some((b) => b.kind === 'kneel')) {
    // Victory: ends tight both sides, two up backs, one deep, the rest as wings.
    for (const [id, p] of backfield('under center', qb, [], wide)) placed.set(id, p);
    const rest = [...others].sort(byPos(['TE', 'WR', 'RB', 'FB']));
    const tight: Point[] = [
      [-0.9, edge[1] + 1.6],
      [-0.9, edge[0] - 1.6],
      [-2.6, 1.4],
      [-2.6, -1.4],
      [-8, 0],
      [-1.8, edge[1] + 2.8],
      [-1.8, edge[0] - 2.8],
    ];
    rest.forEach((m, i) =>
      placed.set(m.id, { at: tight[i] ?? [-3, i % 2 ? 4 : -4], stance: 'stance2' }),
    );
    return { placed, wides, edge };
  }

  for (const [id, p] of backfield(down.look.formation, qb, backs, wide)) placed.set(id, p);
  const ends = others.filter((m) => m.group === 'TE' && !backs.includes(m));
  const receivers = others.filter(
    (m) => m.group !== 'TE' && m.group !== 'RB' && !backs.includes(m),
  );
  const inner = { [-1]: edge[0], [1]: edge[1] } as Record<-1 | 1, number>;
  // Tight ends: right, then left, then a wing outside the first.
  const tight = new Map<-1 | 1, Player[]>([
    [-1, []],
    [1, []],
  ]);
  ends.forEach((m, i) => {
    const side: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const wing = i >= 2;
    const y = inner[side] + side * (wing ? 1.2 : 1.6);
    placed.set(m.id, { at: [wing ? -1.8 : -1.2, y], stance: wing ? 'stance2' : 'stance3' });
    inner[side] = y;
    if (!wing) tight.get(side)!.push(m);
  });
  // Receivers: alternate sides, the field side first; each side's spread out to the wide spot.
  const sides = new Map<-1 | 1, Player[]>([
    [-1, []],
    [1, []],
  ]);
  receivers.forEach((m, i) => sides.get(i % 2 === 0 ? wide : (-wide as -1 | 1))!.push(m));
  for (const side of [-1, 1] as const) {
    const group = sides.get(side)!;
    const far = sideline(hash, side) - side * WIDE_IN;
    const near = inner[side] + side * 3;
    group.forEach((m, i) => {
      // The first is the widest; the others step in toward the line.
      const s = group.length === 1 ? 1 : 1 - i / group.length;
      placed.set(m.id, { at: [-1.6, near + (far - near) * s], stance: 'stance2' });
    });
  }
  // Seven on the line: each side's end (its tight end, else its widest receiver), the left
  // first when only one is wanted (an extra lineman stands right), then more from the left.
  const candidates = ([-1, 1] as const).map((side) => [...tight.get(side)!, ...sides.get(side)!]);
  const up = [
    candidates[0]![0],
    candidates[1]![0],
    ...candidates[0]!.slice(1),
    ...candidates[1]!.slice(1),
  ];
  up.filter((m) => m !== undefined)
    .slice(0, Math.max(0, 7 - ol.length))
    .forEach((m) => {
      const p = placed.get(m.id)!;
      placed.set(m.id, { ...p, at: [-0.9, p.at[1]] });
    });
  for (const side of [-1, 1] as const)
    for (const m of sides.get(side)!) wides.get(side)!.push(placed.get(m.id)!.at);
  return { placed, wides, edge };
};

/** How many safeties a coverage keeps deep before the snap. */
export const deepFor = (coverage: string | null): number =>
  coverage === 'cover 0' ? 0 : coverage === 'cover 1' || coverage === 'cover 3' ? 1 : 2;

const defense = (
  down: Down,
  men: readonly Player[],
  edge: [number, number],
  wides: Map<-1 | 1, Point[]>,
): Map<string, Place> => {
  const hash = down.hash ?? 0;
  const placed = new Map<string, Place>();
  const set = (m: Player, at: Point, stance: StateName = 'stance2') =>
    placed.set(m.id, { at, stance });
  const dl = men.filter((m) => m.group === 'DL').sort(byPos(['DE', 'DT', 'NT', 'DL']));
  const lb = men
    .filter((m) => m.group !== 'DL' && m.group !== 'DB')
    .sort(byPos(['OLB', 'ILB', 'MLB', 'LB']));
  const db = men.filter((m) => m.group === 'DB');
  const [left, right] = edge;

  // The front: ends outside the tackles (over them in a three-man front), the rest inside.
  const ends =
    dl.length >= 4 ? [left - 1, right + 1] : dl.length === 3 ? [left + 0.2, right - 0.2] : [];
  // The rest evenly between the ends, at least a lineman's split apart; the ends move out
  // when the middle needs the room.
  const inside = dl.length - ends.length;
  const centre = ends.length ? (ends[0]! + ends[1]!) / 2 : 0;
  const span = ends.length ? Math.max(0, ends[1]! - ends[0]! - 2 * SPLIT) : 4.4;
  const gap = inside > 1 ? Math.max(SPLIT, span / (inside - 1)) : 0;
  const half = ((inside - 1) / 2) * gap;
  if (ends.length) {
    ends[0] = Math.min(ends[0]!, centre - half - SPLIT);
    ends[1] = Math.max(ends[1]!, centre + half + SPLIT);
  }
  dl.forEach((m, i) => {
    const k = i - ends.length;
    const y = k < 0 ? ends[i]! : centre + (k - (inside - 1) / 2) * gap;
    set(m, [0.9, dl.length === 2 ? (i ? 2.5 : -2.5) : y], 'stance3');
  });
  // A light front puts its outside linebackers on the edge.
  const edgeBackers = dl.length <= 3 && lb.length >= 4 ? 2 : 0;
  lb.forEach((m, i) => {
    if (i < edgeBackers) set(m, [1.2, i ? right + 2.2 : left - 2.2]);
    else {
      const n = lb.length - edgeBackers;
      const k = i - edgeBackers;
      const gap = n > 1 ? Math.max(1.6, 7 / (n - 1)) : 0;
      set(m, [4.5, (k - (n - 1) / 2) * gap]);
    }
  });

  // Corners over the widest receivers, a nickel over a slot, safeties deep.
  const corners = db.filter((m) => m.pos === 'CB');
  const safeties = db.filter((m) => m.pos !== 'CB');
  const man = down.look.man === true;
  const targets: Point[] = [
    ...[wides.get(-1)![0], wides.get(1)![0]].filter((p) => p !== undefined),
    ...wides.get(-1)!.slice(1),
    ...wides.get(1)!.slice(1),
  ];
  const deep = Math.min(deepFor(down.look.coverage), db.length);
  // Safeties first go deep; corners and any DB left over take receivers, then the box.
  const deepMen = [...safeties, ...corners.slice().reverse()].slice(0, deep);
  const cover = [...corners, ...safeties].filter((m) => !deepMen.includes(m));
  const mid = middle(hash);
  const quarters = down.look.coverage === 'cover 4' || down.look.coverage === 'cover 6';
  deepMen.forEach((m, i) => {
    const y = deep === 1 ? mid : mid + (i ? 1 : -1) * (quarters ? 8 : 10);
    set(m, [
      deep === 1 ? 13 : quarters ? 9 : 12,
      Math.max(-HALF_WIDTH - hash + 2, Math.min(HALF_WIDTH - hash - 2, y)),
    ]);
  });
  // Any left over with no receiver stand outside the box, alternating sides, outward.
  cover.forEach((m, i) => {
    const r = targets[i];
    const k = i - targets.length;
    const side = k % 2 ? 1 : -1;
    if (r) set(m, [man ? 1.5 : i < 2 ? 6 : 5, r[1]]);
    else set(m, [6, (side > 0 ? right : left) + side * (3 + 2.5 * Math.floor(k / 2))]);
  });
  return placed;
};

/** Every man's spot and stance at the set. */
export const lineup = (down: Down, men: readonly Player[]): Spot[] => {
  const o = offense(
    down,
    men.filter((m) => m.team === 'offense'),
  );
  const d = defense(
    down,
    men.filter((m) => m.team === 'defense'),
    o.edge,
    o.wides,
  );
  return men.map((m) => {
    const p = (m.team === 'offense' ? o.placed : d).get(m.id)!;
    return { id: m.id, at: p.at, facing: m.team === 'offense' ? 'E' : 'W', stance: p.stance };
  });
};

/**
 * The lineup with the named men moved nearer a point: each trades spots with the man of his
 * side and position whose spot is nearest it (which of two corners stands left is the
 * choreographer's choice; that one of them makes the tackle is the record's).
 */
export const nearer = (
  spots: ReadonlyMap<string, Spot>,
  men: readonly Player[],
  ids: readonly string[],
  point: Point,
  /** Which mates he may trade with: by default, those at his position. */
  may: (mate: Player, him: Player) => boolean = (mate, him) => mate.pos === him.pos,
): Map<string, Spot> => {
  const out = new Map(spots);
  const far = (id: string) => {
    const at = out.get(id)!.at;
    return Math.hypot(at[0] - point[0], at[1] - point[1]);
  };
  for (const id of ids) {
    const m = men.find((p) => p.id === id);
    if (!m || !out.has(id)) continue;
    const mates = men.filter((p) => p.team === m.team && may(p, m) && !ids.includes(p.id));
    const best = mates.reduce<Player | null>(
      (a, b) => (far(b.id) < (a ? far(a.id) : far(id)) ? b : a),
      null,
    );
    if (!best) continue;
    const [mine, theirs] = [out.get(id)!, out.get(best.id)!];
    out.set(id, { ...theirs, id });
    out.set(best.id, { ...mine, id: best.id });
  }
  return out;
};
