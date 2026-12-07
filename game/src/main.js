// main.js — the entry point: builds the canvas, runs the fixed-timestep loop, wires mouse aim to
// the human team's shots, and implements the deterministic ?shot= screenshot modes (?shot=start,
// play, goal, end, each with ?seed=). Everything is offline: no network, no libraries.

import { VIEW_WIDTH, VIEW_HEIGHT, seedFromQuery, PITCH, PITCH_CX, PITCH_CY } from './config.js';
import { createInput } from './input.js';
import { createMatch, stepMatch, registerGoal } from './match.js';
import { renderGame } from './render.js';

const canvas = document.getElementById('pitch');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;

const query = new URLSearchParams(window.location.search);
const shotMode = query.get('shot');
const seed = seedFromQuery(window.location.search);

const state = createMatch(seed);
const input = shotMode ? createScriptedInput() : createInput(canvas);

// Expose the match state for debugging and deterministic-scene checks (window.__soccerState).
window.__soccerState = state;

// The human aims with the mouse: shots and passes fly toward the cursor, clamped to the pitch.
const aim = { x: PITCH.right + 20, y: PITCH_CY };
if (!shotMode) {
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    aim.x = ((event.clientX - rect.left) / rect.width) * VIEW_WIDTH;
    aim.y = ((event.clientY - rect.top) / rect.height) * VIEW_HEIGHT;
  });
}
state.aim = aim;

const FIXED_DT = 1 / 60;
let simTime = 0;

if (shotMode) {
  runScreenshotScene(shotMode);
} else {
  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    accumulator += Math.min(0.25, (now - last) / 1000);
    last = now;
    while (accumulator >= FIXED_DT) {
      stepMatch(state, input, FIXED_DT);
      simTime += FIXED_DT;
      accumulator -= FIXED_DT;
    }
    input.endFrame();
    renderGame(ctx, state, aim, simTime);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/** Advance the seeded match by a whole number of fixed steps. */
function simulateSeconds(seconds) {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    stepMatch(state, input, FIXED_DT);
    simTime += FIXED_DT;
    if (state.phase === 'fullTime') return;
  }
}

/**
 * Deterministic screenshot scenes. Each mode fast-forwards the seeded match with a scripted
 * controller in place of the human, so the same seed always produces the same frame.
 */
function runScreenshotScene(mode) {
  switch (mode) {
    case 'start':
      simulateSeconds(2.2); // just past the kickoff banner, play under way
      break;
    case 'play':
      simulateSeconds(26); // mid-match: possession changes, maybe a goal already
      break;
    case 'goal': {
      // Run until the first goal, then freeze on the celebration banner.
      const limit = Math.round((90 * 60) / FIXED_DT);
      for (let i = 0; i < limit && state.phase !== 'goal'; i++) {
        stepMatch(state, input, FIXED_DT);
        simTime += FIXED_DT;
      }
      if (state.phase !== 'goal') {
        // No goal came in 90 minutes: force one so the scene still shows the celebration.
        registerGoal(state, state.score.home <= state.score.away ? 'home' : 'away');
      }
      break;
    }
    case 'end': {
      // Play the full match to the final whistle. The clock runs at MATCH.timeScale * 60 match-
      // seconds per real second, so 90 match-minutes take 3 real minutes; allow generous headroom.
      const limit = Math.round((300 / FIXED_DT));
      for (let i = 0; i < limit && state.phase !== 'fullTime'; i++) {
        stepMatch(state, input, FIXED_DT);
        simTime += FIXED_DT;
      }
      break;
    }
    default:
      simulateSeconds(2.2);
      break;
  }
  renderGame(ctx, state, aim, simTime);
}

/**
 * A stand-in for the human input in screenshot modes: steer the controlled player at the ball and
 * shoot when close. No randomness of its own — the match rng stays the only source of chance.
 */
function createScriptedInput() {
  return {
    mouse: { x: 0, y: 0, inside: false, clicked: false },
    moveVector() {
      const controlled = state.controlled;
      if (!controlled) return { x: 0, y: 0 };
      const dx = state.ball.x - controlled.x;
      const dy = state.ball.y - controlled.y;
      const len = Math.hypot(dx, dy);
      if (len < 4) return { x: 0, y: 0 };
      return { x: dx / len, y: dy / len };
    },
    shootPressed() {
      const controlled = state.controlled;
      if (!controlled) return false;
      const nearBall = Math.hypot(state.ball.x - controlled.x, state.ball.y - controlled.y) < 34;
      return nearBall && Math.floor(simTime * 2) % 7 === 0;
    },
    passPressed() {
      return false;
    },
    restartPressed() {
      return false;
    },
    endFrame() {},
  };
}