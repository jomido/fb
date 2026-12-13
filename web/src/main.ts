/**
 * THE SHELL: everything effectful is wired here, once. The stage, the
 * keyboard, the socket and the loop are made and handed to the scene,
 * which is pure step logic over its world.
 */

import { type Keys, endKeyStep, attachKeys, createKeys } from './core/keys';
import { startLoop } from './core/loop';
import { type Stage, createStage } from './core/stage';
import { parseTarget, resolveSession } from './live/target';
import { createApi } from './net/api';
import { createInbox } from './net/inbox';
import type { NetEvent } from './net/messages';
import { createSocket, socketUrl } from './net/socket';
import { createPickerScene } from './scenes/picker';
import { createPlayScene } from './scenes/play';
import type { Scene } from './scenes/scene';

/** Mount a scene and drive it from the stage's ticker; returns the teardown. */
const run = (
  stage: Stage,
  keys: Keys,
  detachKeys: () => void,
  scene: Scene,
  closeNet: () => void,
): (() => void) => {
  stage.root.addChild(scene.container);
  const loop = startLoop(stage.app.ticker, {
    step: (dt) => {
      scene.step(dt);
      endKeyStep(keys);
    },
    render: (alpha) => scene.render(alpha),
  });
  return () => {
    loop.stop();
    closeNet();
    detachKeys();
    scene.destroy();
    stage.destroy();
  };
};

const boot = async (): Promise<() => void> => {
  const stage = await createStage();
  const keys = createKeys();
  const detachKeys = attachKeys(window, keys);
  const inbox = createInbox<NetEvent>();
  // ?game=<ref> starts a live session, ?session=<id> joins one (live/target.ts).
  // A bare URL shows the picker, which navigates to ?game=.
  const api = createApi();
  const target = parseTarget(window.location.search);
  if (!target) {
    // null when the API is unreachable (e.g. only the web half of `vp run dev` is up).
    const games = await api.GET('/api/games').then(
      (r) => r.data ?? null,
      () => null,
    );
    const scene = createPickerScene({
      width: stage.width,
      height: stage.height,
      keys,
      games,
      start: (search) => window.location.assign(search),
    });
    return run(stage, keys, detachKeys, scene, () => {});
  }
  const session = await resolveSession(api, target, (search) =>
    window.history.replaceState(null, '', search),
  );
  const socket = createSocket(socketUrl(window.location), inbox.push, () =>
    session ? [{ type: 'join', session }] : [],
  );

  const scene = createPlayScene({
    width: stage.width,
    height: stage.height,
    keys,
    inbox,
    live: session !== null,
  });
  return run(stage, keys, detachKeys, scene, () => socket.close());
};

const teardown = boot();

// HMR: tear the old game down whole before the new module boots its own.
import.meta.hot?.dispose(async () => (await teardown)());
