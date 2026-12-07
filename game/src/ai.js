// ai.js — the away team's brain. Each AI player picks a role behaviour every frame: the chaser
// goes for the ball, markers shadow the human's closest threats, the keeper guards the goal, and
// the AI decides between shooting, passing and dribbling with simple geometric judgement.

import { PITCH, PITCH_CX, PITCH_CY, GOAL_MOUTH_TOP, GOAL_MOUTH_BOTTOM, ROLES, PHYSICS } from './config.js';
import { clamp, distance, direction } from './physics.js';

/**
 * Create the away team's formation: four players spread across the pitch in their home positions.
 * `direction` is +1 while the away team attacks to the right (first half), -1 after half time.
 */
export function createAiTeam(direction) {
  const formation = [
    { role: 'keeper', hx: -0.465, hy: 0 },
    { role: 'defender', hx: -0.28, hy: -0.26 },
    { role: 'defender', hx: -0.28, hy: 0.26 },
    { role: 'striker', hx: -0.06, hy: 0 },
  ];
  return formation.map((slot, index) => ({
    index,
    team: 'away',
    role: slot.role,
    reaction: ROLES[slot.role].reaction,
    maxSpeed: ROLES[slot.role].maxSpeed,
    decisionTimer: index * 0.05,
    target: { x: 0, y: 0 },
    mode: 'hold',
    ...slot,
  }));
}

/** Mirror formation x-positions for the human team so kickoff lines up on the other half. */
export function createHomeFormation(direction) {
  const formation = [
    { role: 'keeper', hx: -0.465, hy: 0 },
    { role: 'defender', hx: -0.26, hy: -0.28 },
    { role: 'defender', hx: -0.26, hy: 0.28 },
    { role: 'striker', hx: -0.05, hy: 0 },
  ];
  return formation.map((slot, index) => ({
    index,
    team: 'home',
    role: slot.role,
    maxSpeed: ROLES[slot.role === 'keeper' ? 'keeper' : slot.role === 'striker' ? 'striker' : 'defender'].maxSpeed,
    reaction: ROLES[slot.role].reaction,
    homeX: PITCH_CX + slot.hx * 1040 * direction,
    homeY: PITCH_CY + slot.hy * 520,
    ...slot,
  }));
}

/** Where an AI player wants to be this frame, and what they do with the ball when they reach it. */
export function updateAiPlayer(player, world, dt) {
  player.decisionTimer -= dt;
  if (player.decisionTimer > 0) return;
  player.decisionTimer = player.reaction * (0.75 + world.rng() * 0.5);

  const ball = world.ball;
  const ownsBall = world.possessor === player;
  const goalX = world.goalFor(player.team).x; // the goal this player attacks
  const ownGoalX = world.goalFor(player.team === 'home' ? 'away' : 'home').x;

  if (player.role === 'keeper') {
    updateKeeper(player, world, dt);
    return;
  }

  // Who is closest to the ball on this team? That player chases; the others hold shape.
  const chaser = world.closestTeammateToBall(player.team);
  if (chaser === player) {
    player.mode = 'chase';
    player.target = { x: ball.x, y: ball.y };
    if (ownsBall) decideWithBall(player, world);
    return;
  }

  // Off the ball: mark the closest opponent, or drop toward home position when nothing is near.
  player.mode = 'mark';
  const threat = world.closestOpponentTo(player.x, player.y);
  if (threat && distance(threat.x, threat.y, ball.x, ball.y) < 240) {
    // Stand between the threat and the goal we defend.
    const gx = ownGoalX;
    player.target = {
      x: clamp(threat.x * 0.55 + gx * 0.45, PITCH.left + 20, PITCH.right - 20),
      y: clamp(threat.y * 0.6 + PITCH_CY * 0.4, PITCH.top + 20, PITCH.bottom - 20),
    };
  } else {
    player.target = { x: player.homeX, y: player.homeY };
  }
}

/** Keeper behaviour: track the ball's y along the goal line, step out slightly, clear anything close. */
function updateKeeper(player, world) {
  const ball = world.ball;
  const goalX = world.goalFor(player.team).x;
  const side = goalX < PITCH_CX ? 1 : -1; // keeper stands just inside the pitch
  const standX = goalX + side * 26;
  const targetY = clamp(ball.y, GOAL_MOUTH_TOP + 6, GOAL_MOUTH_BOTTOM - 6);
  player.target = { x: standX, y: targetY };
  player.mode = 'keeper';
  // A loose ball inside the box is the keeper's to collect.
  const inBox = Math.abs(ball.x - goalX) < 150 && Math.abs(ball.y - PITCH_CY) < 150;
  if (inBox && world.possessor === null && distance(ball.x, ball.y, player.x, player.y) < 90) {
    player.mode = 'chase';
    player.target = { x: ball.x, y: ball.y };
  }
}

/** With the ball: shoot when close and on target, pass when covered, otherwise dribble at goal. */
function decideWithBall(player, world) {
  const ball = world.ball;
  const goal = world.goalFor(player.team);
  const distToGoal = distance(ball.x, ball.y, goal.x, goal.y);
  const rng = world.rng;
  if (distToGoal < 300 && rng() < 0.6) {
    // Aim at a corner of the mouth, past the keeper.
    const aimY = rng() < 0.5 ? GOAL_MOUTH_TOP + 14 : GOAL_MOUTH_BOTTOM - 14;
    const dir = direction(ball.x, ball.y, goal.x, aimY);
    world.kickBall(ball, player, dir, 620 + rng() * 140, PHYSICS.shotSpread);
    player.mode = 'shot';
    return;
  }
  const teammate = world.openTeammate(player);
  if (teammate && rng() < 0.5) {
    const dir = direction(ball.x, ball.y, teammate.x, teammate.y);
    world.kickBall(ball, player, dir, 430 + rng() * 120, 0.09);
    player.mode = 'pass';
    return;
  }
  // Dribble: steer toward the goal with a little randomness in the approach angle.
  const drift = (rng() - 0.5) * 120;
  player.target = { x: goal.x, y: clamp(PITCH_CY + drift, PITCH.top + 30, PITCH.bottom - 30) };
  player.mode = 'dribble';
}

/** Steer an AI player toward its target with the shared accelerate helper. */
export function steerPlayer(player, dt) {
  const dx = player.target.x - player.x;
  const dy = player.target.y - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 6) {
    player.vx *= 0.8;
    player.vy *= 0.8;
    return;
  }
  const speedFactor = clamp(dist / 60, 0.25, 1);
  player.vx += (dx / dist) * player.maxSpeed * 6 * dt * speedFactor;
  player.vy += (dy / dist) * player.maxSpeed * 6 * dt * speedFactor;
  const damping = Math.exp(-4.5 * dt);
  player.vx *= damping;
  player.vy *= damping;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > player.maxSpeed) {
    player.vx = (player.vx / speed) * player.maxSpeed;
    player.vy = (player.vy / speed) * player.maxSpeed;
  }
}