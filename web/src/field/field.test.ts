import { describe, expect, it } from 'vite-plus/test';
import { darker, inPalette } from '../gfx/palette';
import { pixelAt } from '../gfx/pixmap';
import {
  FIELD_COLOURS,
  FIELD_SCALES,
  TILE,
  drawField,
  drawGround,
  drawMarkings,
  fieldGeometry,
  fieldLeft,
  fieldRight,
  arrowRows,
  yardX,
} from './field';
import { DIGIT_SETS, FIELD_DIGIT_CHARS } from './digits';
import { scatterFeatures } from './grass';

const { paint } = FIELD_COLOURS;

it('refuses a scale that is not a whole number, or too small for the marks', () => {
  expect(() => fieldGeometry(5.5)).toThrow();
  expect(() => fieldGeometry(3)).toThrow();
});

describe.each(DIGIT_SETS)('the $height px digits', (set) => {
  it.each(FIELD_DIGIT_CHARS)('%s fills its box, paint and turf only', (c) => {
    const rows = set.glyphs[c];
    expect(rows).toHaveLength(set.height);
    for (const row of rows) expect(row).toMatch(new RegExp(`^[#.]{${set.width}}$`));
    // Touches the box's top and bottom; nothing is drawn at a smaller size than its neighbours.
    expect(rows[0]).toContain('#');
    expect(rows.at(-1)).toContain('#');
  });
});

it('draws arrows half as tall as the numbers, odd, with 45 degree sides', () => {
  expect(arrowRows(11)).toEqual(['..#', '.##', '###', '.##', '..#']);
  expect(arrowRows(16)).toHaveLength(7);
  expect(arrowRows(32)).toHaveLength(15);
  expect(arrowRows(32)[7]).toBe('#'.repeat(8));
});

it('paints each level with digits nearest 6 ft, at x1', () => {
  expect(FIELD_SCALES.map((y) => fieldGeometry(y).digits.height)).toEqual([11, 16, 32]);
});

describe.each(FIELD_SCALES)('the field at %i px per yard', (yard) => {
  const g = fieldGeometry(yard);
  const field = drawField(g);
  // The markings alone: grass detail may share the paint's white (a seed head), so paint is found here.
  const marks = drawMarkings(g);
  const [left, right] = [fieldLeft(g), fieldRight(g)];
  const bottom = g.top + g.breadth;
  const ft = (feet: number): number => (feet * yard) / 3;
  const isPaint = (x: number, y: number): boolean => pixelAt(marks, x, y) === paint;
  const numberHeight = g.digits.height;
  const inNumbers = (y: number): boolean =>
    (y >= g.numbersFar && y < g.numbersFar + numberHeight) ||
    (y >= g.numbersNear && y < g.numbersNear + numberHeight);

  it('fills whole tiles with palette colours, nothing clear', () => {
    expect(g.width % TILE).toBe(0);
    expect(g.height % TILE).toBe(0);
    expect([field.width, field.height]).toEqual([g.width, g.height]);
    expect(field.pixels.every((c) => c !== null && inPalette(c))).toBe(true);
  });

  it('keeps every tile of ground within the 8-colour budget', () => {
    const ground = drawGround(g);
    const over: string[] = [];
    for (let ty = 0; ty < g.height / TILE; ty++)
      for (let tx = 0; tx < g.width / TILE; tx++) {
        const used = new Set<number | null>();
        for (let y = 0; y < TILE; y++)
          for (let x = 0; x < TILE; x++) used.add(pixelAt(ground, tx * TILE + x, ty * TILE + y));
        if (used.size > 8) over.push(`tile ${tx},${ty}: ${used.size}`);
      }
    expect(over).toEqual([]);
  });

  it('is 120 yards by 160 ft, with apron beyond the border on every side', () => {
    expect(yardX(g, 110) - yardX(g, -10)).toBe(120 * yard);
    expect(Math.abs(g.breadth - ft(160))).toBeLessThan(2);
    expect(left - g.border).toBeGreaterThan(0);
    expect(g.top - g.border).toBeGreaterThan(0);
    expect(g.width - 1 - (right + g.border)).toBeGreaterThan(0);
    expect(g.height - 1 - (bottom + g.border)).toBeGreaterThan(0);
  });

  it('sets the hashes 18 ft 6 in apart, 70 ft 9 in from each sideline', () => {
    expect(Math.abs(g.hashBottom - g.hashTop - ft(18.5))).toBeLessThan(2);
    expect(Math.abs(g.hashTop - g.top - ft(70.75))).toBeLessThan(1);
  });

  it('mirrors its paint about the 50 and about the middle row, numbers aside', () => {
    const wrong: string[] = [];
    // Inside the end lines and sidelines, clear of the pylons' and posts' shadows.
    for (let y = g.top + 1; y < bottom; y++) {
      if (inNumbers(y)) continue;
      for (let x = left + g.line; x <= right - g.line; x++) {
        if (isPaint(x, y) !== isPaint(left + right - x, y)) wrong.push(`${x},${y} across`);
        if (isPaint(x, y) !== isPaint(x, g.top + bottom - y)) wrong.push(`${x},${y} down`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('paints a yard line every 5 yards, sideline to sideline', () => {
    for (let y = -10; y <= 110; y += 5) {
      if (y < 0 && y > -10) continue;
      if (y > 100 && y < 110) continue;
      for (let row = g.top + 1; row < bottom; row++)
        // The left crossbar's shadow falls across the end line, a step darker.
        if (!inNumbers(row))
          expect([paint, darker(paint)], `${y} at ${row}`).toContain(
            pixelAt(field, yardX(g, y), row),
          );
    }
  });

  it('grows grass under and around the paint, never over it', () => {
    const allowed = [paint, darker(paint), ...FIELD_COLOURS.post, ...FIELD_COLOURS.pylon];
    const covered: string[] = [];
    for (let i = 0; i < marks.pixels.length; i++)
      if (marks.pixels[i] === paint && !allowed.includes(field.pixels[i]!))
        covered.push(`${i % g.width},${Math.floor(i / g.width)}`);
    expect(covered.slice(0, 5)).toEqual([]);
  });

  it('textures the turf, and the seed decides how', () => {
    const turf = new Set(marks.pixels);
    const detailed = field.pixels.filter((c) => !turf.has(c)).length;
    expect(detailed / field.pixels.length).toBeGreaterThan(0.01);
    expect(drawField(g, 7).pixels).toEqual(drawField(g, 7).pixels);
    expect(drawField(g, 7).pixels).not.toEqual(drawField(g, 8).pixels);
  });

  it('places each feature in the same yards at every scale', () => {
    expect(scatterFeatures(3)).toEqual(scatterFeatures(3));
    expect(scatterFeatures(3)).not.toEqual(scatterFeatures(4));
    for (const f of scatterFeatures(3)) {
      if (f.y < 0 || f.y > 160 / 3 || f.x < -10 || f.x > 110) continue;
      // Every feature inside the lines lands inside the lines at this scale.
      const [x, y] = [Math.round(yardX(g, f.x)), g.top + Math.round((3 * f.y * g.breadth) / 160)];
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x).toBeLessThanOrEqual(right);
      expect(y).toBeGreaterThanOrEqual(g.top);
      expect(y).toBeLessThanOrEqual(bottom);
    }
  });

  it('ticks the other yards at the sidelines and the hashes, and nowhere between', () => {
    for (let y = 1; y < 100; y++) {
      if (y % 5 === 0 || y === 2 || y === 98) continue;
      const x = yardX(g, y);
      expect(isPaint(x, g.top + g.tickGap)).toBe(true);
      expect(isPaint(x, bottom - g.tickGap)).toBe(true);
      expect(isPaint(x, g.hashTop)).toBe(true);
      expect(isPaint(x, g.hashBottom)).toBe(true);
      expect(isPaint(x, g.top + g.tickGap + g.tick)).toBe(false);
      expect(isPaint(x, g.hashTop + 2 * g.tick)).toBe(false);
    }
  });

  it('borders the field in paint, outside the lines', () => {
    // Pylons stand on the border, and shade it.
    const allowed = [paint, darker(paint), ...FIELD_COLOURS.pylon];
    for (let x = left - g.border; x <= right + g.border; x++)
      for (let i = 1; i <= g.border; i++)
        for (const y of [g.top - i, bottom + i]) expect(allowed).toContain(pixelAt(field, x, y));
  });
});
