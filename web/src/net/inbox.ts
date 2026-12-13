/**
 * A queue from the async world (sockets, fetches) into the fixed step.
 * Producers `push` whenever; the sim `take`s everything once per step.
 */

export type Inbox<T> = { push: (item: T) => void; take: () => T[]; readonly size: number };

export const createInbox = <T>(cap = 1024): Inbox<T> => {
  let items: T[] = [];
  return {
    push: (item) => {
      if (items.length < cap) items.push(item);
    },
    take: () => {
      if (items.length === 0) return items;
      const out = items;
      items = [];
      return out;
    },
    get size() {
      return items.length;
    },
  };
};
