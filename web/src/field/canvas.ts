/**
 * A pixel buffer to draw a pixmap into: whole-pixel sets, gets and fills,
 * anything outside ignored. The drawing passes (field.ts, grass.ts) share it.
 */

export type Canvas = {
  readonly width: number;
  readonly height: number;
  readonly pixels: (number | null)[];
  set: (x: number, y: number, c: number) => void;
  get: (x: number, y: number) => number | null;
  fill: (x: number, y: number, w: number, h: number, c: number) => void;
};

export const createCanvas = (width: number, height: number): Canvas => {
  const pixels: (number | null)[] = Array.from({ length: width * height }, () => null);
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height;
  const set = (x: number, y: number, c: number): void => {
    if (inside(x, y)) pixels[y * width + x] = c;
  };
  return {
    width,
    height,
    pixels,
    set,
    get: (x, y) => (inside(x, y) ? (pixels[y * width + x] ?? null) : null),
    fill: (x, y, w, h, c) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, c);
    },
  };
};
