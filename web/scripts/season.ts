/**
 * A SEASON'S SWEEP: every down in a set of `fb downs` files through the choreographer, each
 * with its game's seed, checked against its facts (src/plays/facts.ts) and timed. Reports
 * how many it draws, each shape it does not (by the beats' kinds, most common first), each
 * fact broken, each rule broken (src/plays/rules.ts: downs and men, by kind of play, and the
 * downs with the most men breaking it, each with its lab link), and the draw times against
 * the budget (median under 30 ms, worst under 100).
 * Run from web/:
 *
 *   node scripts/season.ts /outside/the/repo/2023/*.json
 *
 * Options: --show N (shapes and facts to list, 20), --slow N (slowest downs to list, 5).
 * Downs and games are named by the game's ref and the down's seq, never anything real.
 */

import './resolve.ts';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: a, positionals: files } = parseArgs({
  allowPositionals: true,
  options: {
    show: { type: 'string', default: '20' },
    slow: { type: 'string', default: '5' },
  },
});
if (files.length === 0) {
  console.error('give the fb downs files to sweep');
  process.exit(1);
}

const { choreograph, kindOf, seedOf } = await import('../src/plays/choreograph.ts');
const { RULES, rulesBroken } = await import('../src/plays/rules.ts');
const { factsBroken } = await import('../src/plays/facts.ts');
type Down = import('../src/plays/down.ts').Down;

const BUDGET = { median: 30, worst: 100 };

/** A down's shape: its beats' kinds in order, the chain after a bar. */
const shapeOf = (down: Down): string => {
  const kinds = down.beats.filter((b) => b.kind !== 'foul').map((b) => b.kind);
  const chain = down.chain.map((b) => b.kind);
  return [kinds.join(' '), ...(chain.length ? [chain.join(' ')] : [])].join(' | ') || '(none)';
};

const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
const top = (m: Map<string, number>, n: number) =>
  [...m].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, n);

let untold = 0;
let total = 0;
let drawn = 0;
let clean = 0;
const undrawn = new Map<string, number>();
const broken = new Map<string, number>();
const brokenAt: string[] = [];
const times: { ms: number; at: string }[] = [];
/** By rule: downs breaking it by kind of play, men breaking it, and each down's men. */
const rules = new Map(
  RULES.map((r) => [
    r.id,
    {
      kinds: new Map<string, number>(),
      men: 0,
      downs: [] as { at: string; link: string; men: number }[],
    },
  ]),
);

for (const file of files) {
  const doc = JSON.parse(readFileSync(file, 'utf8')) as {
    game: { ref: string };
    downs: { seq: number; down: Down | null }[];
  };
  for (const { seq, down } of doc.downs) {
    if (!down) {
      untold++;
      continue;
    }
    total++;
    const at = `${doc.game.ref} #${seq}`;
    const t0 = performance.now();
    const strip = choreograph(down, seedOf(doc.game.ref, down));
    times.push({ ms: performance.now() - t0, at });
    if (!strip) {
      count(undrawn, shapeOf(down));
      continue;
    }
    drawn++;
    const byRule = new Map<string, number>();
    for (const b of rulesBroken(strip)) byRule.set(b.rule, (byRule.get(b.rule) ?? 0) + 1);
    for (const [rule, men] of byRule) {
      const r = rules.get(rule as (typeof RULES)[number]['id'])!;
      count(r.kinds, kindOf(down) ?? '?');
      r.men += men;
      r.downs.push({ at, men, link: `/lab.html?page=downs&game=${doc.game.ref}&seq=${seq}` });
    }
    const facts = factsBroken(down, strip);
    if (facts.length === 0) clean++;
    for (const f of facts) {
      // The fact without its numbers, so the same fact counts together.
      count(broken, f.replace(/-?\d+(\.\d+)?/g, 'N').replace(/\bp\d+\b/g, 'pN'));
      if (brokenAt.length < 40) brokenAt.push(`${at}: ${f}`);
    }
  }
}

const show = Number(a.show);
const ms = times.map((t) => t.ms).sort((x, y) => x - y);
const median = ms[Math.floor(ms.length / 2)] ?? 0;
const p95 = ms[Math.floor(ms.length * 0.95)] ?? 0;
const worst = ms.at(-1) ?? 0;
const pct = (n: number) => `${((100 * n) / Math.max(1, total)).toFixed(1)}%`;

console.log(`${files.length} games, ${total + untold} downs: ${untold} the record cannot tell`);
console.log(`drawn ${drawn} of ${total} (${pct(drawn)}); facts all met in ${clean}`);
console.log(
  `draw time: median ${median.toFixed(1)} ms (budget ${BUDGET.median}), 95th ${p95.toFixed(1)}, ` +
    `worst ${worst.toFixed(1)} (budget ${BUDGET.worst})`,
);
if (undrawn.size) {
  console.log(`\nnot drawn, ${undrawn.size} shapes:`);
  for (const [k, n] of top(undrawn, show)) console.log(`  ${String(n).padStart(5)}  ${k}`);
}
if (broken.size) {
  console.log(`\nfacts broken, ${broken.size} kinds:`);
  for (const [k, n] of top(broken, show)) console.log(`  ${String(n).padStart(5)}  ${k}`);
  console.log('\nfirst downs breaking them:');
  for (const b of brokenAt.slice(0, show)) console.log(`  ${b}`);
}
for (const rule of RULES) {
  const r = rules.get(rule.id)!;
  const n = r.downs.length;
  console.log(`\nrule ${rule.n}, ${rule.says}: ${n} downs (${pct(n)} of drawn), ${r.men} men`);
  for (const [k, c] of top(r.kinds, show)) console.log(`  ${String(c).padStart(5)}  ${k}`);
  for (const d of [...r.downs].sort((x, y) => y.men - x.men).slice(0, 5))
    console.log(`  ${d.men} men  ${d.at}  ${d.link}`);
}
console.log('\nslowest:');
for (const t of [...times].sort((x, y) => y.ms - x.ms).slice(0, Number(a.slow)))
  console.log(`  ${t.ms.toFixed(1)} ms  ${t.at}`);
