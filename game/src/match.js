// match.js — the match itself: state construction, the phase machine (kickoff, play, goal, half
// time, full time), scoring, restarts, and the world API that ai.js and physics.js act through.

import {
  PITCH, PITCH_CX, PITCH_CY, MATCH, PHYSICS, TEAMS, BALL_RADIUS,
  makeRng,
} from './config.js';
import { rest, distance } from './physics.js';
import { createAiTeam, createHomeFormation, updateAiPlayer, steerPlayer } from './ai.js';

const HALF_MINUTES = MATCH.halfMinutes;

/** Build a fresh match state; `seed` feeds the rng so a fixed seed replays the same match. */
export function createMatch(seed) {
  const state = {
    seed,
    rng: makeRng(seed),
    phase: 'kickoff',
    phaseTimer: MATCH.kickoffDelay,
    clock: 0, // match seconds elapsed in this half
    half: 1,
    score: { home: 0, away: 0 },
    scorer: null, // last goal, for the banner: { team, minute }
    bannerTimer: 0,
    players: [],
    ball: { x: PITCH_CX, y: PITCH_CY, vx: 0, vy: 0, spin: 0 },
    possessor: null,
    kickCooldowns: new Map(),
    controlled: null, // the human player main.js drives
    aim: { x: PITCH.right, y: PITCH_CY },
  };
  resetForKickoff(state, 'home');
  return state;
}

/** The goal a team attacks right now: home attacks right in the first half, left in the second. */
export function goalFor(state, team) {
  const attackRight = state.half === 1 ? team === 'home' : team === 'away';
  return { x: attackRight ? PITCH.right : PITCH.left, y: PITCH_CY };
}

/** Position every player for a kickoff; `team` takes the centre spot. */
export function resetForKickoff(state, team) {
  state.players.length = 0;
  const direction = state.half === 1 ? 1 : -1;
  const home = createHomeFormation(direction);
  const away = createAiTeam(direction);
  for (const player of home) {
    state.players.push(makePlayer(state, player, direction));
  }
  for (const player of away) {
    state.players.push(makePlayer(state, player, direction));
  }
  state.controlled = state.players.find((p) => p.team === 'home' && p.role === 'striker');
  state.possessor = null;
  state.kickCooldowns.clear();
  rest(state.ball, PITCH_CX, PITCH_CY);
  // The kicking team's striker stands on the ball, on their own side of halfway.
  const kicker = state.players.find((p) => p.team === team && p.role === 'striker');
  if (kicker) {
    const side = state.half === 1 ? (team === 'home' ? -1 : 1) : (team === 'home' ? 1 : -1);
    rest(kicker, PITCH_CX + side * 26, PITCH_CY);
  }
  state.phase = 'kickoff';
  state.phaseTimer = MATCH.kickoffDelay;
}

function makePlayer(state, slot, direction) {
  const homeSide = slot.team === 'home';
  const x = homeSide ? PITCH_CX + slot.hx * 1040 * direction : PITCH_CX - slot.hx * 1040 * direction;
  const y = PITCH_CY + slot.hy * 520;
  return {
    index: slot.index,
    team: slot.team,
    role: slot.role,
    maxSpeed: slot.maxSpeed,
    reaction: slot.reaction,
    decisionTimer: state.rng() * 0.2,
    target: { x, y },
    homeX: x,
    homeY: y,
    mode: 'hold',
    kickCooldown: 0,
    x,
    y,
    vx: 0,
    vy: 0,
  };
}

/** Advance the match one fixed step. Phases: kickoff -> play -> (goal -> kickoff | halfTime | fullTime). */
export function stepMatch(state, input, dt) {
  state.bannerTimer = Math.max(0, state.bannerTimer - dt);
  for (const [key, value] of state.kickCooldowns) {
    if (value <= dt) state.kickCooldowns.delete(key);
    else state.kickCooldowns.set(key, value - dt);
  }

  if (state.phase === 'fullTime') {
    if (input.restartPressed()) resetForKickoff(state, state.rng() < 0.5 ? 'home' : 'away');
    return;
  }
  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'play';
      // The kickoff team taps the ball back: give it a gentle touch toward its own half.
      const kicker = state.players.find((p) => p.role === 'striker' && p.team === kickoffTeamOf(state));
      if (kicker && distance(kicker.x, kicker.y, state.ball.x, state.ball.y) < 40) {
        const dir = state.half === 1 ? { x: 1, y: 0 } : { x: -1, y: 0 };
        kickBall(state, kicker, dir, 260, 0.02);
      }
    }
    return;
  }
  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) resetForKickoff(state, state.scorer === 'home' ? 'away' : 'home');
    return;
  }
  if (state.phase === 'halfTime') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.half = 2;
      state.clock = 0;
      resetForKickoff(state, state.rng() < 0.5 ? 'home' : 'away');
    }
    return;
  }

  // phase === 'play': the clock runs, players think, the ball moves.
  state.clock += dt * MATCH.timeScale * 60; // match seconds
  if (state.clock >= HALF_MINUTES * 60) {
    if (state.half === 1) {
      state.phase = 'halfTime';
      state.phaseTimer = MATCH.halftimeBreak;
      return;
    }
    state.phase = 'fullTime';
    state.phaseTimer = 0;
    return;
  }
  stepPlay(state, input, dt);
}

/** Which team kicks off first this half. */
function kickoffTeamOf(state) {
  return state.half === 1 ? 'home' : 'away';
}

/** One step of open play: human input, AI decisions, movement, ball control, goals. */
function stepPlay(state, input, dt) {
  driveControlledPlayer(state, input, dt);
  for (const player of state.players) {
    if (player === state.controlled) continue;
    if (player.team === 'away') updateAiPlayer(player, worldApi(state), dt);
    else updateHomeTeammate(player, state, dt);
    steerPlayer(player, dt);
  }
  integrateAll(state, dt);
  resolveContacts(state, dt);
  handleHumanActions(state, input);
  checkGoal(state);
}

/** The human striker: WASD moves, the aim point steers shots and passes. */
function driveControlledPlayer(state, input, dt) {
  const player = state.controlled;
  if (!player) return;
  const move = input.moveVector();
  const accel = PHYSICS.playerAcceleration;
  player.vx += move.x * accel * dt;
  player.vy += move.y * accel * dt;
  const damping = Math.exp(-PHYSICS.playerFriction * dt);
  player.vx *= damping;
  player.vy *= damping;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > player.maxSpeed) {
    player.vx = (player.vx / speed) * player.maxSpeed;
    player.vy = (player.vy / speed) * player.maxSpeed;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = Math.max(PITCH.left + 11, Math.min(PITCH.right - 11, player.x));
  player.y = Math.max(PITCH.top + 11, Math.min(PITCH.bottom - 11, player.y));
}

/** Human teammates (the two defenders and the keeper) hold a simple shape: chase or mark. */
function updateHomeTeammate(player, state, dt) {
  player.decisionTimer -= dt;
  if (player.decisionTimer > 0) return;
  player.decisionTimer = player.reaction;
  const ball = state.ball;
  const chaser = closestTeammateToBall(state, 'home');
  if (chaser === player) {
    player.target = { x: ball.x, y: ball.y };
    player.mode = 'chase';
  } else {
    player.target = { x: player.homeX, y: player.homeY };
    player.mode = 'hold';
  }
}

function closestTeammateToBall(state, team) {
  let best = null;
  let bestDist = Infinity;
  for (const player of state.players) {
    if (player.team !== team) continue;
    const d = distance(player.x, player.y, state.ball.x, state.ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = player;
    }
  }
  return best;
}

/** Integrate every player and the ball, then resolve overlaps and ball contacts. */
function integrateAll(state, dt) {
  for (const player of state.players) {
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = Math.max(PITCH.left + 11, Math.min(PITCH.right - 11, player.x));
    player.y = Math.max(PITCH.top + 11, Math.min(PITCH.bottom - 11, player.y));
  }
  // Separate overlapping players pairwise.
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      separate(state.players[i], state.players[j]);
    }
  }
  stepBall(state, dt);
}

function separate(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const min = 22;
  const d = Math.hypot(dx, dy);
  if (d >= min || d === 0) return;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
}

/** Move the ball, apply friction and the stick for whoever is closest, bounce off the lines. */
function stepBall(state, dt) {
  const ball = state.ball;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const damping = Math.exp(-PHYSICS.ballFriction * dt);
  ball.vx *= damping;
  ball.vy *= damping;
  if (Math.hypot(ball.vx, ball.vy) < 5) {
    ball.vx = 0;
    ball.vy = 0;
  }
  // Stick: the nearest player steers the ball, but only in the direction they are actually moving.
  // The old "pull toward a point ahead" shove could push the ball into the player's own goal; this
  // version only adds velocity along the player's motion, so dribbling can never score an own goal.
  let nearest = null;
  let nearestDist = Infinity;
  for (const player of state.players) {
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = player;
    }
  }
  if (nearest && nearestDist < PHYSICS.stickRadius) {
    const speed = Math.hypot(nearest.vx, nearest.vy);
    if (speed > 10) {
      const cap = Math.min(speed, PHYSICS.stickMaxSpeed);
      const control = Math.min(1, PHYSICS.stickForce * dt / Math.max(nearestDist, 6));
      ball.vx += (nearest.vx / speed) * cap * control * 0.5;
      ball.vy += (nearest.vy / speed) * cap * control * 0.5;
    }
  }
  // Clearance: a loose ball sitting in a goal mouth is hooved away by the nearest defender of the
  // team that defends that goal, so casual contact near the line does not roll in unchallenged.
  if (Math.hypot(ball.vx, ball.vy) < 120) clearBallFromGoalMouth(state, ball);
  // Bounce off the touchlines and goal frames.
  if (ball.y - BALL_RADIUS < PITCH.top) {
    ball.y = PITCH.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * PHYSICS.ballBounce;
  } else if (ball.y + BALL_RADIUS > PITCH.bottom) {
    ball.y = PITCH.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * PHYSICS.ballBounce;
  }
  const inMouth = ball.y > PITCH_CY - 80 && ball.y < PITCH_CY + 80;
  if (ball.x - BALL_RADIUS < PITCH.left && !inMouth) {
    ball.x = PITCH.left + BALL_RADIUS;
    ball.vx = Math.abs(ball.vx) * PHYSICS.ballBounce;
  } else if (ball.x + BALL_RADIUS > PITCH.right && !inMouth) {
    ball.x = PITCH.right - BALL_RADIUS;
    ball.vx = -Math.abs(ball.vx) * PHYSICS.ballBounce;
  }
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;
}

/**
 * Clearance: when a loose, slow ball sits inside a goal mouth, the nearest defender of the team
 * defending that goal hoof it back into play toward midfield. Without this, the ball can roll
 * unchallenged across the line while players jostle nearby.
 */
function clearBallFromGoalMouth(state, ball) {
  const inMouth = ball.y > PITCH_CY - 80 && ball.y < PITCH_CY + 80;
  if (!inMouth) return;
  const nearLeft = ball.x < PITCH.left + PHYSICS.clearanceRange;
  const nearRight = ball.x > PITCH.right - PHYSICS.clearanceRange;
  if (!nearLeft && !nearRight) return;
  // The team defending that goal clears: home defends the left goal in the first half.
  const defendingTeam = (nearLeft ? (state.half === 1 ? 'home' : 'away') : (state.half === 1 ? 'away' : 'home'));
  let clearer = null;
  let clearerDist = Infinity;
  for (const player of state.players) {
    if (player.team !== defendingTeam || player.role === 'keeper') continue;
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d < clearerDist) {
      clearerDist = d;
      clearer = player;
    }
  }
  if (!clearer || clearerDist > PHYSICS.clearanceRange) return;
  const key = `${clearer.team}:${clearer.index}:clear`;
  if (state.kickCooldowns.has(key)) return;
  state.kickCooldowns.set(key, PHYSICS.kickCooldown * 2);
  // Hoof it toward midfield, slightly toward the flanks so it does not come straight back.
  const towardMid = directionTo(ball.x, ball.y, PITCH_CX, PITCH_CY + (state.rng() - 0.5) * 200);
  ball.vx = towardMid.x * PHYSICS.clearanceSpeed;
  ball.vy = towardMid.y * PHYSICS.clearanceSpeed;
  ball.x = clearer.x + towardMid.x * 14;
  ball.y = clearer.y + towardMid.y * 14;
}

/** Human actions: Space/click shoots toward the aim, E passes to the nearest teammate ahead. */
function handleHumanActions(state, input) {
  const player = state.controlled;
  if (!player) return;
  const ball = state.ball;
  const near = distance(player.x, player.y, ball.x, ball.y) < PHYSICS.stickRadius + 6;
  if (!near) return;
  if (input.shootPressed()) {
    const aim = state.aim;
    const dir = directionTo(ball.x, ball.y, aim.x, aim.y);
    kickBall(state, player, dir, 640, PHYSICS.shotSpread);
  } else if (input.passPressed()) {
    const teammate = bestPassTarget(state, player);
    if (teammate) {
      const dir = directionTo(ball.x, ball.y, teammate.x, teammate.y);
      kickBall(state, player, dir, 460, 0.06);
    }
  }
}

function directionTo(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/** The teammate closest to the aim direction from the ball. */
function bestPassTarget(state, player) {
  let best = null;
  let bestScore = -Infinity;
  for (const other of state.players) {
    if (other.team !== player.team || other === player) continue;
    const d = distance(player.x, player.y, other.x, other.y);
    if (d < 40 || d > 520) continue;
    const score = -d + (other.role === 'striker' ? 60 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = other;
    }
  }
  return best;
}

/** Record a goal: score, banner, celebration phase. */
export function registerGoal(state, team) {
  state.score[team] += 1;
  state.scorer = team;
  state.bannerTimer = MATCH.goalCelebration;
  state.phase = 'goal';
  state.phaseTimer = MATCH.goalCelebration;
  rest(state.ball, PITCH_CX, PITCH_CY);
  for (const player of state.players) {
    player.vx = 0;
    player.vy = 0;
  }
}

/** Check whether the ball has crossed a line and register the goal. */
function checkGoal(state) {
  const ball = state.ball;
  const inMouth = ball.y > PITCH_CY - 80 && ball.y < PITCH_CY + 80;
  if (!inMouth) return;
  if (ball.x + BALL_RADIUS < PITCH.left) registerGoal(state, 'away');
  else if (ball.x - BALL_RADIUS > PITCH.right) registerGoal(state, 'home');
}

/** Kick the ball away from a player in a direction with a spread; shared by AI and human. */
export function kickBall(state, player, dir, speed, spread) {
  const key = `${player.team}:${player.index}`;
  if (state.kickCooldowns.has(key)) return false;
  state.kickCooldowns.set(key, PHYSICS.kickCooldown);
  const angle = (state.rng() - 0.5) * 2 * spread;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  state.ball.vx = (dir.x * cos - dir.y * sin) * speed;
  state.ball.vy = (dir.x * sin + dir.y * cos) * speed;
  state.ball.x = player.x + dir.x * 14;
  state.ball.y = player.y + dir.y * 14;
  return true;
}

/** Resolve ball-player contacts (blocks and deflections). */
function resolveContacts(state) {
  for (const player of state.players) {
    const ball = state.ball;
    const dx = ball.x - player.x;
    const dy = ball.y - player.y;
    const min = BALL_RADIUS + 11;
    const d = Math.hypot(dx, dy);
    if (d >= min) continue;
    const nx = d === 0 ? 1 : dx / d;
    const ny = d === 0 ? 0 : dy / d;
    ball.x = player.x + nx * min;
    ball.y = player.y + ny * min;
    const incoming = ball.vx * nx + ball.vy * ny;
    if (incoming < 0) {
      ball.vx -= (1 + PHYSICS.ballBounce) * incoming * nx;
      ball.vy -= (1 + PHYSICS.ballBounce) * incoming * ny;
    }
    ball.vx += player.vx * 0.3;
    ball.vy += player.vy * 0.3;
  }
}

/** The world object ai.js talks to: queries and actions scoped to one match state. */
function worldApi(state) {
  return {
    rng: state.rng,
    ball: state.ball,
    possessor: state.possessor,
    goalFor: (team) => goalFor(state, team),
    closestTeammateToBall: (team) => closestTeammateToBall(state, team),
    closestOpponentTo: (x, y) => {
      let best = null;
      let bestDist = Infinity;
      for (const player of state.players) {
        if (player.team === 'away') continue;
        const d = distance(player.x, player.y, x, y);
        if (d < bestDist) {
          bestDist = d;
          best = player;
        }
      }
      return best;
    },
    openTeammate: (player) => {
      let best = null;
      let bestDist = Infinity;
      for (const other of state.players) {
        if (other.team !== player.team || other === player) continue;
        const d = distance(player.x, player.y, other.x, other.y);
        if (d > 60 && d < bestDist) {
          bestDist = d;
          best = other;
        }
      }
      return best;
    },
    kickBall: (ball, player, dir, speed, spread) => kickBall(state, player, dir, speed, spread),
  };
}

/** Team metadata lookup for render and UI. */
export function teamOf(id) {
  return TEAMS[id];
}