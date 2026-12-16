import type { Transition } from "motion/react";

// Apple の UI に近い、弾みすぎないバネ
export const spring: Transition = { type: "spring", stiffness: 420, damping: 36, mass: 0.8 };
export const soft: Transition = { type: "spring", stiffness: 260, damping: 30 };
export const snappy: Transition = { type: "spring", stiffness: 600, damping: 40 };
export const ease = [0.2, 0.8, 0.2, 1] as const;
