/**
 * THE SHELL: everything effectful is wired here, once. The stage, the
 * keyboard, the socket and the loop are made and handed to the scene,
 * which is pure step logic over its world.
 */

import { endKeyStep, attachKeys, createKeys } from './core/keys';
import { startLoop } from './core/loop';
import { createStage } from './core/stage';
import { parseTarget, resolveSession } from './live/target';
import { createApi } from './net/api';
import { createInbox } from './net/inbox';
import type { NetEvent } from './net/messages';
import { createSocket, socketUrl } from './net/socket';
import { createPlayScene } from './scenes/play';

const boot = async (): Promise<() => void> => {
  const stage = await createStage();
  const keys = createKeys();
  const detachKeys = attachKeys(window, keys);
  const inbox = createInbox<NetEvent>();
  // ?game=<ref> starts a live session, ?session=<id> joins one (live/target.ts).
  const target = parseTarget(window.location.search);
  const session = target
    ? await resolveSession(createApi(), target, (search) =>
        window.history.replaceState(null, '', search),
      )
    : null;
  const socket = createSocket(socketUrl(window.location), inbox.push, () =>
    session ? [{ type: 'join', session }] : [],
  );

  const scene = createPlayScene({ width: stage.width, height: stage.height, keys, inbox });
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
    socket.close();
    detachKeys();
    scene.destroy();
    stage.destroy();
  };
};

const teardown = boot();

// HMR: tear the old game down whole before the new module boots its own.
import.meta.hot?.dispose(async () => (await teardown)());
