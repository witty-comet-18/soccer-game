// config.js — every tunable number in one place: canvas size, pitch geometry, physics, match rules,
// team kits, and the seeded random number generator that makes screenshot modes deterministic.

/** Logical canvas size in CSS pixels; everything is laid out against this. */
export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

/** The playable surface between the touchlines, in canvas pixels. */
export const PITCH = { left: 120, right: 1160, top: 120, bottom: 640 };
export const PITCH_WIDTH = PITCH.right - PITCH.left; // 1040
export const PITCH_HEIGHT = PITCH.bottom - PITCH.top; // 520
export const PITCH_CX = (PITCH.left + PITCH.right) / 2;
export const PITCH_CY = (PITCH.top + PITCH.bottom) / 2;

/** Goals sit just outside the touchlines; the mouth is the vertical span between the posts. */
export const GOAL_DEPTH = 34;
export const GOAL_MOUTH_TOP = PITCH_CY - 80;
export const GOAL_MOUTH_BOTTOM = PITCH_CY + 80;

/** Circle radii, in pixels. */
export const PLAYER_RADIUS = 11;
export const BALL_RADIUS = 7;
export const CENTER_CIRCLE_RADIUS = 78;
export const PENALTY_AREA = { width: 150, height: 260 };
export const SIX_YARD_AREA = { width: 56, height: 140 };
export const PENALTY_SPOT_OFFSET = 100;

/** Movement and ball physics, in pixels and seconds (the sim steps at a fixed 60 Hz). */
export const PHYSICS = {
  playerAcceleration: 1500,
  playerFriction: 5.8,
  ballFriction: 1.15,
  ballBounce: 0.72,
  playerBounce: 0.35,
  stickRadius: 30,
  stickForce: 900,
  stickMaxSpeed: 320,
  kickCooldown: 0.35,
  shotSpread: 0.05,
  /** A loose ball this close to a goal mouth makes its nearest defender clear it. */
  clearanceRange: 70,
  clearanceSpeed: 560,
};

/** Match rules. timeScale is match-minutes per real second, so a 90-minute match lasts 3 real minutes. */
export const MATCH = {
  halfMinutes: 45,
  timeScale: 0.5,
  kickoffDelay: 1.4,
  goalCelebration: 2.6,
  halftimeBreak: 3.2,
};

/** The two sides: the human plays the home team, the AI runs the away team. */
export const TEAMS = {
  home: {
    id: 'home',
    name: 'Crash United',
    short: 'CRU',
    kit: '#e5484d',
    kitDark: '#8f1d22',
    accent: '#ffd43b',
    attackDirection: 1, // which way this team attacks while `direction` is +1 (first half)
  },
  away: {
    id: 'away',
    name: 'Vector City',
    short: 'VEC',
    kit: '#3b82f6',
    kitDark: '#1e3a8a',
    accent: '#7dd3fc',
    attackDirection: -1,
  },
};

/** Per-role movement caps and how quickly each role decides. */
export const ROLES = {
  striker: { maxSpeed: 258, reaction: 0.16 },
  defender: { maxSpeed: 232, reaction: 0.22 },
  keeper: { maxSpeed: 215, reaction: 0.12 },
};

/**
 * mulberry32: a tiny seeded generator. Every random decision in the game flows through the state's rng,
 * so a fixed seed reproduces a match exactly — that is what makes ?shot= scenes deterministic.
 */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parse the ?seed= query parameter, falling back to 1 when it is missing or not a number. */
export function seedFromQuery(search) {
  const value = Number(new URLSearchParams(search).get('seed'));
  return Number.isFinite(value) ? value : 1;
}