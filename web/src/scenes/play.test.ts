import { expect, it } from 'vite-plus/test';
import { STEP } from '../core/clock';
import { createKeys, endKeyStep, pressKey } from '../core/keys';
import { createInbox } from '../net/inbox';
import type { NetEvent } from '../net/messages';
import { createPlayScene } from './play';

it('runs a second of sim and moves the player', () => {
  const keys = createKeys();
  const scene = createPlayScene({ width: 640, height: 360, keys, inbox: createInbox<NetEvent>() });
  const player = () => scene.container.children[1]!.children[0]!; // entities, over the field
  for (let i = 0; i < 2; i++) scene.step(STEP);
  scene.render(0);
  const startX = player().x;
  pressKey(keys, 'ArrowRight');
  for (let i = 0; i < 60; i++) {
    scene.step(STEP);
    endKeyStep(keys);
  }
  scene.render(0);
  expect(player().x - startX).toBeGreaterThan(100);
  scene.destroy();
});

it('holds the demo player while the help is open', () => {
  const keys = createKeys();
  const scene = createPlayScene({ width: 640, height: 360, keys, inbox: createInbox<NetEvent>() });
  const player = () => scene.container.children[1]!.children[0]!; // entities, over the field
  scene.step(STEP);
  scene.render(0);
  const startX = player().x;
  pressKey(keys, 'Slash');
  scene.step(STEP);
  endKeyStep(keys);
  pressKey(keys, 'ArrowRight');
  for (let i = 0; i < 30; i++) {
    scene.step(STEP);
    endKeyStep(keys);
  }
  scene.render(0);
  expect(player().x).toBe(startX);
  scene.destroy();
});
