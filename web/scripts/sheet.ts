/**
 * A CONTACT SHEET: draw one down through the choreographer and the field's own drawing
 * (src/plays/view.ts), every few ticks side by side, to a PNG. For looking at a down
 * without a browser. Run from web/:
 *
 *   node scripts/sheet.ts --fixture '2019 handoff tackle' --out /tmp/sheet.png
 *   node scripts/sheet.ts --file /outside/the/repo/game.json --seq 42 --out /tmp/sheet.png
 *
 * `--file` reads `fb downs` output. Options: --seed N (else the down's own), --zoom 5|8|16
 * (8), --every N ticks (30), --columns N (4), --left (the offense going left), --lineup
 * (just the set, for any down with a scrimmage lineup, drawn or not), --from N --to N (ticks).
 */

import './resolve.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { encodePng } from './png.ts';

const { values: a } = parseArgs({
  options: {
    fixture: { type: 'string' },
    file: { type: 'string' },
    seq: { type: 'string' },
    seed: { type: 'string' },
    zoom: { type: 'string', default: '8' },
    every: { type: 'string', default: '30' },
    columns: { type: 'string', default: '4' },
    left: { type: 'boolean', default: false },
    lineup: { type: 'boolean', default: false },
    from: { type: 'string', default: '0' },
    to: { type: 'string' },
    out: { type: 'string' },
  },
});

const { FIXTURE } = await import('../src/plays/fixture.ts');
const { choreograph, seedOf, setOnly } = await import('../src/plays/choreograph.ts');
const { createDownView, ZOOMS } = await import('../src/plays/view.ts');
const { sheetOf } = await import('../src/plays/sheet.ts');
const { kitFor } = await import('../src/players/kit.ts');
const { TEAM_COLOURS } = await import('../src/teams/colours.ts');
type Down = import('../src/plays/down.ts').Down;

const fail = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const picked = ((): { game: string; down: Down } => {
  if (a.fixture !== undefined) {
    const named = FIXTURE.find((f) => f.name === a.fixture);
    return named ? { game: 'fixture', down: named.down } : fail(`no fixture down ${a.fixture}`);
  }
  if (a.file !== undefined && a.seq !== undefined) {
    const doc = JSON.parse(readFileSync(a.file, 'utf8')) as {
      game: { ref: string };
      downs: { seq: number; down: Down | null }[];
    };
    const found = doc.downs.find((d) => d.seq === Number(a.seq));
    if (!found?.down) fail(`no down ${a.seq} the record can tell in ${a.file}`);
    return { game: doc.game.ref, down: found!.down! };
  }
  return fail('give --fixture NAME, or --file PATH --seq N');
})();

const out = a.out ?? fail('give --out PATH.png');
const zoom = Number(a.zoom) as (typeof ZOOMS)[number];
if (!ZOOMS.includes(zoom)) fail(`--zoom is one of ${ZOOMS.join(', ')}`);
const { down } = picked;
const seed = a.seed ? Number(a.seed) : seedOf(picked.game, down);
const strip = a.lineup ? setOnly(down, seed) : choreograph(down, seed);
if (!strip) fail('the choreographer does not draw this down yet');
const size = [640, 360] as const;
const view = createDownView({
  strip: strip!,
  spot: { yardline: down.yardline ?? 50, hash: down.hash ?? 0 },
  size,
  kits: 'sheet',
  kitOf: (unit, skin) =>
    kitFor(
      TEAM_COLOURS[unit === 'offense' ? 'MON' : 'CAP']!,
      unit === 'offense' ? 'home' : 'away',
      skin,
    ),
  left: a.left,
});
const sheet = sheetOf(
  view,
  size,
  zoom,
  Number(a.every),
  Number(a.columns),
  Number(a.from),
  a.to === undefined ? undefined : Number(a.to),
);
writeFileSync(out, encodePng(sheet.width, sheet.height, new Uint8Array(sheet.pixels.buffer)));
console.info(`${strip!.ticks} ticks, ${sheet.width}x${sheet.height}, to ${out}`);
