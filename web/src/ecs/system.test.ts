import { expect, it } from 'vite-plus/test';
import { runSystems } from './system';

it('runs systems in order with dt', () => {
  const log: string[] = [];
  runSystems(
    [
      { name: 'a', update: (dt) => log.push(`a${dt}`) },
      { name: 'b', update: (dt) => log.push(`b${dt}`) },
    ],
    0.5,
  );
  expect(log).toEqual(['a0.5', 'b0.5']);
});
