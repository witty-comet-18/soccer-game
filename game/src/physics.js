// physics.js — the world's motion: accelerating players, friction and bouncing for the ball,
// player-ball control (the stick), player-player separation, goal-line reflection and goal detection.

import {
  PITCH, GOAL_DEPTH, GOAL_MOUTH_TOP, GOAL_MOUTH_BOTTOM,
  PLAYER_RADIUS, BALL_RADIUS, PHYSICS,
} from './config.js';

/** Clamp a value into [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Distance between two points. */
export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/** Unit vector from a to b, or {x:0,y:0} when they coincide. */
export function direction(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: dx / len, y: dy / len };
}

/** Accelerate a body toward a desired velocity, then apply exponential friction; keeps it under maxSpeed. */
export function accelerateToward(body, desiredVx, desiredVy, maxSpeed, dt, friction) {
  const currentSpeed = Math.hypot(body.vx, body.vy);
  if (currentSpeed < maxSpeed) {
    const accel = PHYSICS.playerAcceleration;
    body.vx += desiredVx * accel * dt;
    body.vy += desiredVy * accel * dt;
  }
  const damping = Math.exp(-friction * dt);
  body.vx *= damping;
  body.vy *= damping;
  const speed = Math.hypot(body.vx, body.vy);
  if (speed > maxSpeed) {
    body.vx = (body.vx / speed) * maxSpeed;
    body.vy = (body.vy / speed) * maxSpeed;
  }
}

/** Integrate a player body one fixed step; players cannot leave the pitch rectangle. */
export function integratePlayer(player, dt) {
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = clamp(player.x, PITCH.left + PLAYER_RADIUS, PITCH.right - PLAYER_RADIUS);
  player.y = clamp(player.y, PITCH.top + PLAYER_RADIUS, PITCH.bottom - PLAYER_RADIUS);
}

/**
 * Integrate the ball: friction, then bounce off the touchlines. Inside a goal mouth the ball travels
 * into the net and is stopped by the back of the net; otherwise the line reflects it. Returns true when
 * the ball has fully crossed the line between the posts (a goal).
 */
export function integrateBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const damping = Math.exp(-PHYSICS.ballFriction * dt);
  ball.vx *= damping;
  ball.vy *= damping;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }

  const inMouth = ball.y > GOAL_MOUTH_TOP && ball.y < GOAL_MOUTH_BOTTOM;
  if (ball.x - BALL_RADIUS < PITCH.left) {
    if (inMouth) {
      // Inside the left goal: stop at the back of the net. main.js detects the crossing separately.
      if (ball.x < PITCH.left - GOAL_DEPTH + BALL_RADIUS) {
        ball.x = PITCH.left - GOAL_DEPTH + BALL_RADIUS;
        ball.vx = Math.abs(ball.vx) * PHYSICS.ballBounce * 0.4;
      }
    } else {
      ball.x = PITCH.left + BALL_RADIUS;
      ball.vx = Math.abs(ball.vx) * PHYSICS.ballBounce;
    }
  } else if (ball.x + BALL_RADIUS > PITCH.right) {
    if (inMouth) {
      if (ball.x > PITCH.right + GOAL_DEPTH - BALL_RADIUS) {
        ball.x = PITCH.right + GOAL_DEPTH - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx) * PHYSICS.ballBounce * 0.4;
      }
    } else {
      ball.x = PITCH.right - BALL_RADIUS;
      ball.vx = -Math.abs(ball.vx) * PHYSICS.ballBounce;
    }
  }
  if (ball.y - BALL_RADIUS < PITCH.top) {
    ball.y = PITCH.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * PHYSICS.ballBounce;
  } else if (ball.y + BALL_RADIUS > PITCH.bottom) {
    ball.y = PITCH.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * PHYSICS.ballBounce;
  }
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;
}

/** True when the ball is fully past a goal line between the posts. */
export function ballCrossedGoalLine(ball) {
  const inMouth = ball.y > GOAL_MOUTH_TOP && ball.y < GOAL_MOUTH_BOTTOM;
  if (!inMouth) return false;
  if (ball.x + BALL_RADIUS < PITCH.left) return 'home'; // away team scored in the left goal
  if (ball.x - BALL_RADIUS > PITCH.right) return 'away'; // home team scored in the right goal
  return null;
}

/** Keep two circular players from overlapping: push them apart along the contact normal. */
export function separatePlayers(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = PLAYER_RADIUS * 2;
  const dist = Math.hypot(dx, dy);
  if (dist >= minDist || dist === 0) return;
  const push = (minDist - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
}

/**
 * The stick: when a player is close enough to the ball, nudge the ball ahead of them so they can
 * dribble. Returns the distance from player to ball. The kick cooldown stops the same player from
 * shovelling the ball repeatedly at kick range.
 */
export function applyBallControl(player, ball, dt) {
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist > PHYSICS.stickRadius) return dist;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed < 8) return dist;
  // Push the ball gently in front of the moving player, capped so dribbling stays readable.
  const nx = dx / (dist || 1);
  const ny = dy / (dist || 1);
  const aheadX = player.x + player.vx * 0.09;
  const aheadY = player.y + player.vy * 0.09;
  const pullX = aheadX - ball.x;
  const pullY = aheadY - ball.y;
  const pull = Math.hypot(pullX, pullY) || 1;
  const control = Math.min(1, PHYSICS.stickForce * dt / Math.max(pull, 1));
  ball.vx += (pullX / pull) * Math.min(speed * 1.05, 340) * control * 0.5;
  ball.vy += (pullY / pull) * Math.min(speed * 1.05, 340) * control * 0.5;
  return dist;
}

/**
 * Solid-body collision between the ball and a player: when they overlap, push the ball out along the
 * contact normal and reflect its velocity, adding a share of the player's own motion. This is what lets
 * keepers block shots and defenders deflect passes; the stick (applyBallControl) handles dribbling.
 */
export function resolveBallPlayerCollision(ball, player) {
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const minDist = BALL_RADIUS + PLAYER_RADIUS;
  const dist = Math.hypot(dx, dy);
  if (dist >= minDist) return false;
  const nx = dist === 0 ? 1 : dx / dist;
  const ny = dist === 0 ? 0 : dy / dist;
  ball.x = player.x + nx * minDist;
  ball.y = player.y + ny * minDist;
  const incoming = ball.vx * nx + ball.vy * ny;
  if (incoming < 0) {
    ball.vx -= (1 + PHYSICS.ballBounce) * incoming * nx;
    ball.vy -= (1 + PHYSICS.ballBounce) * incoming * ny;
  }
  // A moving player also shoves the ball along with them.
  ball.vx += player.vx * 0.35;
  ball.vy += player.vy * 0.35;
  return true;
}

/** Place a body at rest. */
export function rest(body, x, y) {
  body.x = x;
  body.y = y;
  body.vx = 0;
  body.vy = 0;
}