// render.js — draws everything: the striped pitch with markings and goals, players in their kits,
// the ball, the scoreboard HUD with the match clock, phase banners and the full-time screen.
// One flat, crisp style: solid fills, thin outlines, no gradients except a soft vignette.

import {
  VIEW_WIDTH, VIEW_HEIGHT, PITCH, PITCH_CX, PITCH_CY, PITCH_WIDTH, PITCH_HEIGHT,
  GOAL_DEPTH, GOAL_MOUTH_TOP, GOAL_MOUTH_BOTTOM, CENTER_CIRCLE_RADIUS,
  PENALTY_AREA, SIX_YARD_AREA, PENALTY_SPOT_OFFSET, PLAYER_RADIUS, BALL_RADIUS, TEAMS, MATCH,
} from './config.js';

const LINE = 'rgba(255,255,255,0.92)';
const SHADOW = 'rgba(10, 24, 12, 0.28)';

/** Draw one frame of the match. */
export function renderGame(ctx, state, aim) {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawSurroundings(ctx);
  drawPitch(ctx);
  drawGoals(ctx);
  drawBallShadow(ctx, state.ball);
  for (const player of state.players) drawPlayer(ctx, player, state);
  drawBall(ctx, state.ball);
  drawControlledRing(ctx, state);
  drawAimReticle(ctx, aim);
  drawHud(ctx, state);
  drawPhaseOverlays(ctx, state);
}

/** The area outside the touchlines: a dark surround with a subtle vignette so the pitch pops. */
function drawSurroundings(ctx) {
  ctx.fillStyle = '#0d1b12';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const gradient = ctx.createRadialGradient(PITCH_CX, PITCH_CY, 200, PITCH_CX, PITCH_CY, 760);
  gradient.addColorStop(0, 'rgba(38, 66, 44, 0.55)');
  gradient.addColorStop(1, 'rgba(4, 10, 6, 0.9)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
}

/** Mown stripes, touchlines, halfway line, centre circle, penalty and six-yard boxes, corner arcs. */
function drawPitch(ctx) {
  const stripes = 12;
  const stripeWidth = PITCH_WIDTH / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2e7d32' : '#35913a';
    ctx.fillRect(PITCH.left + i * stripeWidth, PITCH.top, stripeWidth + 1, PITCH_HEIGHT);
  }
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH_WIDTH, PITCH_HEIGHT);

  // Halfway line and centre circle with spot.
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, PITCH.top);
  ctx.lineTo(PITCH_CX, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, CENTER_CIRCLE_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  dot(ctx, PITCH_CX, PITCH_CY, 4);

  // Penalty boxes, six-yard boxes, penalty spots and arcs on both ends.
  for (const side of [-1, 1]) {
    const edge = side === -1 ? PITCH.left : PITCH.right;
    const inward = side === -1 ? 1 : -1;
    ctx.strokeRect(
      side === -1 ? edge : edge - PENALTY_AREA.width,
      PITCH_CY - PENALTY_AREA.height / 2,
      PENALTY_AREA.width,
      PENALTY_AREA.height,
    );
    ctx.strokeRect(
      side === -1 ? edge : edge - SIX_YARD_AREA.width,
      PITCH_CY - SIX_YARD_AREA.height / 2,
      SIX_YARD_AREA.width,
      SIX_YARD_AREA.height,
    );
    const spotX = edge + inward * PENALTY_SPOT_OFFSET;
    dot(ctx, spotX, PITCH_CY, 3.5);
    // The D: an arc outside the box centred on the spot, clipped to the pitch.
    ctx.save();
    ctx.beginPath();
    ctx.rect(PITCH.left, PITCH.top, PITCH_WIDTH, PITCH_HEIGHT);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(spotX, PITCH_CY, 92, side === -1 ? -Math.PI / 2.4 : Math.PI - Math.PI / 2.4, side === -1 ? Math.PI / 2.4 : Math.PI + Math.PI / 2.4);
    ctx.stroke();
    ctx.restore();
    // Corner arcs.
    for (const cornerY of [PITCH.top, PITCH.bottom]) {
      ctx.beginPath();
      ctx.arc(edge, cornerY, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/** Two goals: posts, crossbar shade, netting hatch and goal-line anchors. */
function drawGoals(ctx) {
  drawGoal(ctx, PITCH.left, -1);
  drawGoal(ctx, PITCH.right, 1);
}

function drawGoal(ctx, lineX, side) {
  const backX = lineX + side * GOAL_DEPTH;
  const top = GOAL_MOUTH_TOP;
  const bottom = GOAL_MOUTH_BOTTOM;
  // Net: faint diagonal hatch between the line and the back of the goal.
  ctx.save();
  ctx.beginPath();
  ctx.rect(Math.min(lineX, backX), top, GOAL_DEPTH, bottom - top);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(Math.min(lineX, backX), top, GOAL_DEPTH, bottom - top);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  const step = 8;
  for (let offset = -GOAL_DEPTH; offset < bottom - top + GOAL_DEPTH; offset += step) {
    ctx.beginPath();
    ctx.moveTo(Math.min(lineX, backX) + offset, top);
    ctx.lineTo(Math.min(lineX, backX) + offset + (bottom - top), bottom);
    ctx.stroke();
  }
  ctx.restore();
  // Frame: thick white posts and a crossbar line across the mouth.
  ctx.strokeStyle = '#f8f9fa';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lineX, top);
  ctx.lineTo(backX, top);
  ctx.moveTo(lineX, bottom);
  ctx.lineTo(backX, bottom);
  ctx.moveTo(backX, top);
  ctx.lineTo(backX, bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lineX, top);
  ctx.lineTo(lineX, bottom);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(248,249,250,0.85)';
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function drawPlayer(ctx, player, state) {
  const team = TEAMS[player.team];
  const x = player.x;
  const y = player.y;
  // Shadow first so bodies sit on the grass.
  ctx.fillStyle = SHADOW;
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 4, PLAYER_RADIUS + 2, PLAYER_RADIUS * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body: kit colour with a darker rim; keepers wear the accent colour.
  const isKeeper = player.role === 'keeper';
  ctx.beginPath();
  ctx.arc(x, y, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = isKeeper ? team.accent : team.kit;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = isKeeper ? team.kitDark : '#f8f9fa';
  ctx.stroke();
  // Facing tick: a short line from the centre toward the ball shows where each player looks.
  const dx = state.ball.x - x;
  const dy = state.ball.y - y;
  const len = Math.hypot(dx, dy) || 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + (dx / len) * 4, y + (dy / len) * 4);
  ctx.lineTo(x + (dx / len) * (PLAYER_RADIUS - 1), y + (dy / len) * (PLAYER_RADIUS - 1));
  ctx.stroke();
  // Shirt number, tiny but readable.
  ctx.fillStyle = isKeeper ? '#1a1a1a' : '#ffffff';
  ctx.font = 'bold 9px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.index + 1), x, y + 0.5);
}

/** The ring under the player the human controls, pulsing gently with the clock. */
function drawControlledRing(ctx, state) {
  const player = state.controlled;
  if (!player) return;
  const pulse = 3 + Math.sin(performance.now() / 240) * 1.4;
  ctx.strokeStyle = '#ffd43b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(player.x, player.y, PLAYER_RADIUS + pulse, 0, Math.PI * 2);
  ctx.stroke();
}

/** Where the human's shots and passes will go: a small crosshair at the mouse aim point. */
function drawAimReticle(ctx, aim) {
  if (!aim) return;
  ctx.strokeStyle = 'rgba(255, 212, 59, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(aim.x, aim.y, 9, 0, Math.PI * 2);
  ctx.moveTo(aim.x - 14, aim.y);
  ctx.lineTo(aim.x + 14, aim.y);
  ctx.moveTo(aim.x, aim.y - 14);
  ctx.lineTo(aim.x, aim.y + 14);
  ctx.stroke();
}

/** The ball: white with a rotating pentagon pattern so motion reads clearly. */
function drawBall(ctx, ball) {
  ctx.fillStyle = SHADOW;
  ctx.beginPath();
  ctx.ellipse(ball.x + 1.5, ball.y + 3, BALL_RADIUS + 1, BALL_RADIUS * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(ball.spin);
  ctx.beginPath();
  ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = '#f8f9fa';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#212529';
  ctx.stroke();
  // Three dark patches hint at the classic panel pattern.
  ctx.fillStyle = '#212529';
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * BALL_RADIUS * 0.55, Math.sin(angle) * BALL_RADIUS * 0.55, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBallShadow(ctx, ball) {
  // Already drawn inside drawBall; kept as a hook for a future ball trail.
  void ball;
}

function dot(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = LINE;
  ctx.fill();
}

/** The scoreboard bar across the top: team names, kits, score and the match clock. */
function drawHud(ctx, state) {
  const barHeight = 64;
  ctx.fillStyle = 'rgba(8, 14, 10, 0.88)';
  ctx.fillRect(0, 0, VIEW_WIDTH, barHeight);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, barHeight - 2, VIEW_WIDTH, 2);

  drawTeamPlate(ctx, TEAMS.home, state.score.home, 24, barHeight, 'left');
  drawTeamPlate(ctx, TEAMS.away, state.score.away, VIEW_WIDTH - 24, barHeight, 'right');

  // Clock in the middle.
  const minute = Math.min(90, Math.floor(state.clock / 60) + (state.half === 2 ? 45 : 0));
  const second = Math.floor(state.clock % 60);
  ctx.fillStyle = '#f8f9fa';
  ctx.font = 'bold 30px "Segoe UI", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const clockText = `${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
  ctx.fillText(clockText, PITCH_CX, barHeight / 2 + 1);
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText(state.half === 1 ? '1ST HALF' : '2ND HALF', PITCH_CX, barHeight - 10);
}

/** One side of the scoreboard: kit swatch, team name and score. */
function drawTeamPlate(ctx, team, score, x, barHeight, align) {
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  // Kit swatch.
  const swatchX = align === 'left' ? x : x - 46;
  ctx.fillStyle = team.kit;
  ctx.fillRect(swatchX, barHeight / 2 - 13, 26, 26);
  ctx.strokeStyle = team.kitDark;
  ctx.lineWidth = 2;
  ctx.strokeRect(swatchX, barHeight / 2 - 13, 26, 26);
  // Name.
  ctx.fillStyle = '#f8f9fa';
  ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  const nameX = align === 'left' ? x + 56 : x - 56;
  ctx.fillText(team.name.toUpperCase(), nameX, barHeight / 2 - 8);
  // Score.
  ctx.font = 'bold 30px "Segoe UI", Consolas, monospace';
  ctx.fillStyle = team.accent;
  ctx.fillText(String(score), nameX, barHeight / 2 + 16);
}

/** Big centred banners for kickoff, goals, half time and full time. */
function drawPhaseOverlays(ctx, state) {
  if (state.phase === 'fullTime') {
    drawFullTimeScreen(ctx, state);
    return;
  }
  if (state.phase === 'goal' && state.bannerTimer > 0) {
    drawBanner(ctx, 'GOAL!', `${TEAMS[state.scorer].name} score`, '#ffd43b');
    return;
  }
  if (state.phase === 'halfTime') {
    drawBanner(ctx, 'HALF TIME', `${TEAMS.home.short} ${state.score.home} — ${state.score.away} ${TEAMS.away.short}`, '#f8f9fa');
    return;
  }
  if (state.phase === 'kickoff' && state.phaseTimer > 0.4) {
    drawBanner(ctx, 'KICK OFF', 'WASD / arrows to move · Space or click to shoot · E to pass', '#f8f9fa', 0.75);
  }
}

function drawBanner(ctx, title, subtitle, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8, 14, 10, 0.72)';
  ctx.fillRect(0, PITCH_CY - 70, VIEW_WIDTH, 140);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.font = 'bold 64px "Segoe UI", Arial, sans-serif';
  ctx.fillText(title, PITCH_CX, PITCH_CY - 18);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(subtitle, PITCH_CX, PITCH_CY + 34);
  ctx.restore();
}

/** The end-of-match screen: result, final score and the restart hint. */
function drawFullTimeScreen(ctx, state) {
  ctx.fillStyle = 'rgba(6, 10, 8, 0.82)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const homeScore = state.score.home;
  const awayScore = state.score.away;
  const result = homeScore > awayScore ? 'YOU WIN!' : homeScore < awayScore ? 'YOU LOSE' : 'DRAW';
  const resultColor = homeScore > awayScore ? '#69db7c' : homeScore < awayScore ? '#ff8787' : '#ffd43b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8f9fa';
  ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  ctx.fillText('FULL TIME', PITCH_CX, 210);
  ctx.fillStyle = resultColor;
  ctx.font = 'bold 84px "Segoe UI", Arial, sans-serif';
  ctx.fillText(result, PITCH_CX, 300);
  ctx.font = 'bold 46px "Segoe UI", Consolas, monospace';
  ctx.fillStyle = TEAMS.home.kit;
  ctx.textAlign = 'right';
  ctx.fillText(`${TEAMS.home.short} ${homeScore}`, PITCH_CX - 30, 390);
  ctx.fillStyle = '#f8f9fa';
  ctx.textAlign = 'center';
  ctx.fillText('—', PITCH_CX, 390);
  ctx.fillStyle = TEAMS.away.kit;
  ctx.textAlign = 'left';
  ctx.fillText(`${state.score.away} ${TEAMS.away.short}`, PITCH_CX + 30, 390);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '20px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Press R to play again', PITCH_CX, 470);
}