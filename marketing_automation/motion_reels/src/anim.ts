import { Easing, interpolate, spring } from "remotion";
import { FPS } from "./theme";

export const easeOut = Easing.bezier(0.22, 1, 0.36, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const appear = (f: number, delay = 0, dur = 10) =>
  interpolate(f - delay, [0, dur], [0, 1], { ...clamp, easing: easeOut });
export const move = (f: number, delay = 0, dur = 14) =>
  interpolate(f - delay, [0, dur], [0, 1], { ...clamp, easing: easeInOut });
export const pop = (f: number, delay = 0) =>
  spring({ frame: f - delay, fps: FPS, config: { damping: 11, stiffness: 190, mass: 0.7 } });
export const soft = (f: number, delay = 0) =>
  spring({ frame: f - delay, fps: FPS, config: { damping: 22, stiffness: 140, mass: 0.8 } });
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const secToF = (s: number) => Math.round(s * FPS);
