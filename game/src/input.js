// input.js — keyboard and mouse state for the human team: WASD/arrows move, Space or a left click
// shoots toward the aim, E passes, R restarts after full time. Edge-triggered actions are consumed
// once per frame by main.js.

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
]);
const ACTION_KEYS = new Set(['Space', 'KeyE', 'KeyR', 'ShiftLeft', 'ShiftRight']);

/** Attach listeners to the window and canvas; returns the input object main.js polls each frame. */
export function createInput(canvas) {
  const keys = new Set();
  const edges = new Set();
  const mouse = { x: 0, y: 0, inside: false, clicked: false };

  function onKeyDown(event) {
    if (MOVE_KEYS.has(event.code) || ACTION_KEYS.has(event.code)) event.preventDefault();
    if (!keys.has(event.code)) edges.add(event.code);
    keys.add(event.code);
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onBlur() {
    keys.clear();
  }
  function onMouseMove(event) {
    const point = toCanvasPoint(canvas, event.clientX, event.clientY);
    mouse.x = point.x;
    mouse.y = point.y;
    mouse.inside = true;
  }
  function onMouseDown(event) {
    if (event.button === 0) mouse.clicked = true;
  }
  function onMouseLeave() {
    mouse.inside = false;
  }
  function onContextMenu(event) {
    event.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('contextmenu', onContextMenu);

  return {
    mouse,
    /** Normalized movement vector from WASD/arrows; diagonal movement is not faster. */
    moveVector() {
      let x = 0;
      let y = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
      if (x !== 0 && y !== 0) {
        const scale = Math.SQRT1_2;
        x *= scale;
        y *= scale;
      }
      return { x, y };
    },
    /** True once per press: shoot is Space, Shift or a left click; pass is E. */
    shootPressed() {
      return consume(edges, 'Space') || consume(edges, 'ShiftLeft') || consume(edges, 'ShiftRight') || consumeClick(mouse);
    },
    passPressed() {
      return consume(edges, 'KeyE');
    },
    restartPressed() {
      return consume(edges, 'KeyR');
    },
    /** Call at the end of every frame so edge triggers fire once. */
    endFrame() {
      edges.clear();
      mouse.clicked = false;
    },
  };
}

function consume(edges, code) {
  if (!edges.has(code)) return false;
  edges.delete(code);
  return true;
}

function consumeClick(mouse) {
  if (!mouse.clicked) return false;
  mouse.clicked = false;
  return true;
}

/** Map client coordinates to the canvas's logical 1280x720 space, whatever its CSS size. */
function toCanvasPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * 1280,
    y: ((clientY - rect.top) / rect.height) * 720,
  };
}