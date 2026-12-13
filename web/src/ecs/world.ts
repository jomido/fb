/**
 * A minimal hand-rolled ECS, closures only.
 *
 * Entities are numbers. Components are plain objects keyed by a typed
 * token from `defineComponent`, one sparse Map per component type. Systems
 * (ecs/system.ts) are `{ name, update(dt) }` objects composed per scene.
 *
 * EVENTS are double-buffered per step: `emit` writes to the step in
 * progress, `events()` reads everything emitted during the PREVIOUS step,
 * and `endStep()` swaps. So every system sees the same events whatever its
 * place in the order, and nothing leaks past one step.
 *
 * Iteration: `each` walks the smallest of the stores asked for, live.
 * Destroying the current entity (or any other) mid-walk is safe; an entity
 * created mid-walk may or may not be visited. `query` returns a snapshot.
 */

export type Entity = number;

export type ComponentType<T> = {
  readonly id: number;
  readonly name: string;
  /** Phantom: carries the value type, never set. */
  readonly _value?: T;
};

type AnyComponent = ComponentType<unknown>;
type ValuesOf<Ts extends readonly AnyComponent[]> = {
  [K in keyof Ts]: Ts[K] extends ComponentType<infer V> ? V : never;
};

let nextTypeId = 0;

export const defineComponent = <T>(name: string): ComponentType<T> => ({ id: nextTypeId++, name });

/** Most events one step may queue; past it they are dropped (a world with
 * no consumer can never grow without bound). */
const EVENT_CAP = 256;

export type World<E extends { type: string }> = {
  create: () => Entity;
  destroy: (e: Entity) => void;
  isAlive: (e: Entity) => boolean;
  readonly entityCount: number;

  add: <T>(e: Entity, type: ComponentType<T>, value: T) => T;
  get: <T>(e: Entity, type: ComponentType<T>) => T | undefined;
  /** As `get`, but throws when absent: for components a system's query guarantees. */
  need: <T>(e: Entity, type: ComponentType<T>) => T;
  has: (e: Entity, type: AnyComponent) => boolean;
  remove: (e: Entity, type: AnyComponent) => void;
  count: (type: AnyComponent) => number;

  /** Entities holding every given component, as a snapshot array. */
  query: (...types: AnyComponent[]) => Entity[];
  /** Visit entities holding every given component, values passed in order. */
  each: <const Ts extends readonly AnyComponent[]>(
    types: Ts,
    fn: (e: Entity, ...values: ValuesOf<Ts>) => void,
  ) => void;
  /** The first entity holding every given component (singletons: the player). */
  first: (...types: AnyComponent[]) => Entity | undefined;

  emit: (event: E) => void;
  /** Events emitted during the previous step. */
  events: () => readonly E[];
  endStep: () => void;

  /** Called whenever the component leaves an entity, destroy included. Returns the unsubscribe. */
  onRemoved: <T>(type: ComponentType<T>, hook: (e: Entity, value: T) => void) => () => void;
};

export const createWorld = <E extends { type: string }>(): World<E> => {
  let nextEntity = 1;
  const living = new Set<Entity>();
  const stores = new Map<number, Map<Entity, unknown>>();
  const removedHooks = new Map<number, ((e: Entity, value: unknown) => void)[]>();
  let current: E[] = [];
  let previous: E[] = [];

  const storeOf = (type: AnyComponent): Map<Entity, unknown> => {
    let store = stores.get(type.id);
    if (!store) stores.set(type.id, (store = new Map()));
    return store;
  };

  const removed = (typeId: number, e: Entity, value: unknown): void => {
    for (const hook of removedHooks.get(typeId) ?? []) hook(e, value);
  };

  /** The smallest store among `types`, or none when any is empty. */
  const smallestOf = (types: readonly AnyComponent[]): Map<Entity, unknown> | undefined => {
    let smallest: Map<Entity, unknown> | undefined;
    for (const t of types) {
      const store = stores.get(t.id);
      if (!store || store.size === 0) return undefined;
      if (!smallest || store.size < smallest.size) smallest = store;
    }
    return smallest;
  };

  const matches = (e: Entity, types: readonly AnyComponent[]): boolean =>
    types.every((t) => stores.get(t.id)?.has(e) ?? false);

  const world: World<E> = {
    create: () => {
      const e = nextEntity++;
      living.add(e);
      return e;
    },
    destroy: (e) => {
      if (!living.delete(e)) return;
      for (const [typeId, store] of stores) {
        if (!store.has(e)) continue;
        const value = store.get(e);
        store.delete(e);
        removed(typeId, e, value);
      }
    },
    isAlive: (e) => living.has(e),
    get entityCount() {
      return living.size;
    },

    add: (e, type, value) => {
      // Onto a destroyed entity it would never be cleared: refuse silently.
      if (living.has(e)) storeOf(type).set(e, value);
      return value;
    },
    get: <T>(e: Entity, type: ComponentType<T>) => stores.get(type.id)?.get(e) as T | undefined,
    need: <T>(e: Entity, type: ComponentType<T>) => {
      const store = stores.get(type.id);
      if (!store?.has(e)) throw new Error(`entity ${e} has no ${type.name}`);
      return store.get(e) as T;
    },
    has: (e, type) => stores.get(type.id)?.has(e) ?? false,
    remove: (e, type) => {
      const store = stores.get(type.id);
      if (!store?.has(e)) return;
      const value = store.get(e);
      store.delete(e);
      removed(type.id, e, value);
    },
    count: (type) => stores.get(type.id)?.size ?? 0,

    query: (...types) => {
      if (types.length === 0) return [...living];
      const smallest = smallestOf(types);
      if (!smallest) return [];
      const out: Entity[] = [];
      for (const e of smallest.keys()) if (matches(e, types)) out.push(e);
      return out;
    },
    each: (types, fn) => {
      const smallest = smallestOf(types);
      if (!smallest) return;
      const typeStores = types.map((t) => storeOf(t));
      const values: unknown[] = Array.from({ length: types.length });
      outer: for (const e of smallest.keys()) {
        for (let i = 0; i < typeStores.length; i++) {
          const store = typeStores[i]!;
          if (!store.has(e)) continue outer;
          values[i] = store.get(e);
        }
        fn(e, ...(values as ValuesOf<typeof types>));
      }
    },
    first: (...types) => {
      const smallest = smallestOf(types);
      if (!smallest) return undefined;
      for (const e of smallest.keys()) if (matches(e, types)) return e;
      return undefined;
    },

    emit: (event) => {
      if (current.length < EVENT_CAP) current.push(event);
    },
    events: () => previous,
    endStep: () => {
      previous = current;
      current = [];
    },

    onRemoved: (type, hook) => {
      const hooks = removedHooks.get(type.id) ?? [];
      const h = hook as (e: Entity, value: unknown) => void;
      hooks.push(h);
      removedHooks.set(type.id, hooks);
      return () => {
        const at = hooks.indexOf(h);
        if (at >= 0) hooks.splice(at, 1);
      };
    },
  };
  return world;
};
