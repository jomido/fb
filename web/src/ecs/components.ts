/**
 * Components: plain data, no behaviour. Add new ones here as the game grows;
 * a component used by one scene only may live with that scene instead.
 */

import type { Container } from 'pixi.js';
import { defineComponent } from './world';

/** Top-left corner in art pixels. */
export const Position = defineComponent<{ x: number; y: number }>('Position');
/** Art pixels per second. */
export const Velocity = defineComponent<{ x: number; y: number }>('Velocity');
/** Axis-aligned extent in art pixels, from Position. */
export const Box = defineComponent<{ w: number; h: number }>('Box');
/** The display object renderSystem keeps in step with Position. */
export const View = defineComponent<{ view: Container }>('View');
/** Driven by the keyboard. */
export const Player = defineComponent<{ speed: number }>('Player');
/** Reflects off the frame's walls. */
export const Bouncer = defineComponent<Record<string, never>>('Bouncer');
/** Kept inside the frame. */
export const Confined = defineComponent<Record<string, never>>('Confined');
/** Destroyed when it runs out. */
export const Lifetime = defineComponent<{ remaining: number }>('Lifetime');
