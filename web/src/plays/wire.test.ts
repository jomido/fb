import { describe, expect, it } from 'vite-plus/test';
import type { components } from '../net/schema';
import type { PlayCall } from './call';

type WireCall = components['schemas']['PlayCall'];

/** Type-checked (the lint's type check): what the server sends is a call the choreographer takes. */
const drawable = (c: WireCall): PlayCall => c;

describe('the PlayCall on the wire', () => {
  it('is the PlayCall the choreographer draws', () => {
    expect(drawable).toBeTypeOf('function');
  });
});
