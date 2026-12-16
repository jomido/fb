/**
 * THE SWEEP: draw a sample of real downs with the real choreographer and count
 * the rules each breaks (src/plays/rules.ts), by rule and kind of play, with the
 * worst downs and how long drawing took. Measures; changes nothing.
 *
 *   fb sample --season 2023 --out /somewhere/outside/the/repo/2023.jsonl
 *   node scripts/sweep.ts /somewhere/outside/the/repo/2023.jsonl [--worst 10] [--rule R7]
 *
 * Run from web/. Node runs the TypeScript itself; the hook below lets it find the
 * client's modules, which import without extensions as the bundler allows.
 */

import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { PlayCall } from '../src/plays/call';
import type { Broken, RuleId } from '../src/plays/rules';

registerHooks({
  resolve: (spec, context, next) => {
    const relative = spec.startsWith('.') && context.parentURL;
    if (relative && !/\.(ts|js|mjs|json)$/.test(spec))
      for (const ending of ['.ts', '/index.ts']) {
        const url = new URL(spec + ending, context.parentURL);
        if (existsSync(fileURLToPath(url))) return next(url.href, context);
      }
    return next(spec, context);
  },
});

/** One down's result. */
export type Swept = {
  readonly id: string;
  readonly kind: string;
  readonly broken: readonly Broken[];
  readonly ms: number;
  readonly error?: string;
};

const pct = (n: number, of: number): string => `${((100 * n) / Math.max(1, of)).toFixed(0)}%`;
const quantile = (xs: readonly number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

/** The report: downs breaking each rule, by kind of play; the worst downs; the draw times. */
export const report = (
  swept: readonly Swept[],
  rules: readonly RuleId[],
  names: Readonly<Record<RuleId, string>>,
  worst = 8,
): string[] => {
  const ok = swept.filter((s) => !s.error);
  const kinds = [...new Set(ok.map((s) => s.kind))].sort(
    (a, b) => ok.filter((s) => s.kind === b).length - ok.filter((s) => s.kind === a).length,
  );
  const of = (kind: string) => ok.filter((s) => s.kind === kind);
  const out = [`${swept.length} downs, ${ok.length} drawn, ${swept.length - ok.length} failed`];
  const head = ['rule', 'all', ...kinds.map((k) => `${k} (${of(k).length})`)];
  const rows = rules.map((r) => {
    const hit = (ss: readonly Swept[]) => ss.filter((s) => s.broken.some((b) => b.rule === r));
    return [r, hit(ok).length, ...kinds.map((k) => hit(of(k)).length)].map(String);
  });
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: readonly string[]) =>
    cells.map((c, i) => (i === 0 ? c.padEnd(width[i]!) : c.padStart(width[i]!))).join('  ');
  out.push('', 'downs breaking each rule:', line(head));
  for (const r of rows) out.push(`${line(r)}  ${names[r[0] as RuleId]}`);
  out.push(
    '',
    `clean: ${ok.filter((s) => s.broken.length === 0).length} (${pct(ok.filter((s) => s.broken.length === 0).length, ok.length)})`,
  );

  const score = (s: Swept) => new Set(s.broken.map((b) => b.rule)).size * 1000 + s.broken.length;
  const bad = [...ok].sort((a, b) => score(b) - score(a)).slice(0, worst);
  out.push('', 'worst:');
  for (const s of bad) {
    const by = [...new Set(s.broken.map((b) => b.rule))].join(' ');
    out.push(`  ${s.id}  ${s.kind}  ${s.broken.length} broken: ${by}`);
  }
  const failed = swept.filter((s) => s.error);
  if (failed.length) {
    out.push('', 'failed to draw:');
    for (const s of failed.slice(0, worst)) out.push(`  ${s.id}  ${s.error}`);
  }
  const ms = ok.map((s) => s.ms);
  out.push(
    '',
    `draw ms: median ${quantile(ms, 0.5).toFixed(1)}, 95th ${quantile(ms, 0.95).toFixed(1)}, worst ${Math.max(0, ...ms).toFixed(1)}`,
  );
  return out;
};

const main = async (): Promise<void> => {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) throw new Error('usage: node scripts/sweep.ts <sample.jsonl> [--worst N] [--rule R7]');
  const flag = (name: string) => {
    const i = flags.indexOf(name);
    return i >= 0 ? flags[i + 1] : undefined;
  };
  const { choreograph } = await import('../src/plays/choreo.ts');
  const { RULES, RULE_IDS, broken, playKind } = await import('../src/plays/rules.ts');
  const calls = readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => (JSON.parse(l) as { call: PlayCall }).call);
  const swept: Swept[] = [];
  for (const call of calls) {
    const t0 = performance.now();
    try {
      const strip = choreograph(call);
      const ms = performance.now() - t0;
      swept.push({ id: call.id, kind: playKind(call), broken: broken(strip, call), ms });
    } catch (e) {
      swept.push({ id: call.id, kind: playKind(call), broken: [], ms: 0, error: String(e) });
    }
  }
  for (const l of report(swept, RULE_IDS, RULES, Number(flag('--worst') ?? 8))) console.log(l);
  const only = flag('--rule') as RuleId | undefined;
  if (only) {
    console.log('', `${only}, each down:`);
    for (const s of swept)
      for (const b of s.broken.filter((x) => x.rule === only))
        console.log(`  ${s.id}  ${s.kind}  ${b.who}  ticks ${b.from}-${b.to}`);
  }
};

if (import.meta.main) await main();
