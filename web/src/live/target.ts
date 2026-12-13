/**
 * Which live session this page is for, from its URL. `?session=<id>` joins
 * one; `?game=<ref>` starts one (the shell then swaps the URL to the session,
 * so a reload rejoins rather than starting over).
 */

import type { Api } from '../net/api';

export type Target =
  | { kind: 'session'; id: string }
  | { kind: 'game'; ref: string; speed: number; trim: boolean };

/** Pure. Speed defaults to 1; `trim` is on when present and not '0'. */
export const parseTarget = (search: string): Target | null => {
  const q = new URLSearchParams(search);
  const id = q.get('session');
  if (id) return { kind: 'session', id };
  const ref = q.get('game');
  if (!ref) return null;
  const speed = Number(q.get('speed') ?? '1');
  const trim = q.has('trim') && q.get('trim') !== '0';
  return { kind: 'game', ref, speed: Number.isFinite(speed) && speed > 0 ? speed : 1, trim };
};

/** THE SHELL: the session id for a target, creating the session if asked. */
export const resolveSession = async (
  api: Api,
  target: Target,
  replaceSearch: (search: string) => void,
): Promise<string | null> => {
  if (target.kind === 'session') return target.id;
  const { data } = await api.POST('/api/sessions', {
    body: { game: target.ref, speed: target.speed, trim: target.trim },
  });
  if (!data) return null;
  replaceSearch(`?session=${encodeURIComponent(data.id)}`);
  return data.id;
};
