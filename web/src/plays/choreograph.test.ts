import { describe, expect, it } from 'vite-plus/test';
import { choreograph, seedOf } from './choreograph';
import { factsBroken } from './facts';
import { FIXTURE } from './fixture';

describe('the choreographer', () => {
  it('meets every fact of each real down it draws, and counts those it does not yet', () => {
    const broken: string[] = [];
    let undrawn = 0;
    for (const { name, down } of FIXTURE) {
      const strip = choreograph(down, seedOf('fixture', down));
      if (!strip) undrawn++;
      else broken.push(...factsBroken(down, strip).map((f) => `${name}: ${f}`));
    }
    console.info(`${FIXTURE.length - undrawn} of ${FIXTURE.length} fixture downs drawn`);
    expect(broken).toEqual([]);
    // About 2.4 s alone; the whole suite running beside it more than doubles that.
  }, 15_000);

  it('seeds by the game and the down', () => {
    const down = FIXTURE[0]!.down;
    expect(seedOf('g1', down)).toBe(seedOf('g1', down));
    expect(seedOf('g1', down)).not.toBe(seedOf('g2', down));
    expect(seedOf('g1', down)).not.toBe(seedOf('g1', FIXTURE[1]!.down));
  });
});
