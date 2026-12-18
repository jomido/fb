import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vite-plus/test';
import { encodePng } from './png';

describe('encodePng', () => {
  it('writes the signature, the size and every row unfiltered', () => {
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0]);
    const png = encodePng(2, 2, rgba);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([2, 2]);
    const idat = 8 + 25;
    const rows = inflateSync(png.subarray(idat + 8, idat + 8 + view.getUint32(idat)));
    expect([...rows]).toEqual([0, ...rgba.subarray(0, 8), 0, ...rgba.subarray(8)]);
  });
});
