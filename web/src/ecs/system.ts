/** A system: one named step of sim logic, closed over what it needs. */

export type System = {
  readonly name: string;
  update: (dt: number) => void;
};

/** Run systems in order for one fixed step. */
export const runSystems = (systems: readonly System[], dt: number): void => {
  for (let i = 0; i < systems.length; i++) systems[i]!.update(dt);
};
