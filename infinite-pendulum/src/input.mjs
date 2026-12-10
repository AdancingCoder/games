import { anchors } from './scene.mjs';
import { MAX_PULL, clamp, degrees, rightPush } from './rules.mjs';

export function bindInput(canvas, scene, controls) {
  let pointer = null;
  let peakPull = 0;
  let offsetX = 0;

  function drag(event) {
    const { puzzle } = controls.current();
    const point = scene.point(event);
    const anchor = anchors(puzzle.balls)[0];
    // Follow the finger horizontally while constraining the ball to its swing arc.
    const reach = clamp((anchor.x - point.x + offsetX) / anchor.length, 0, 1);
    const angle = Math.round(clamp(degrees(Math.asin(reach)), 0, MAX_PULL));
    peakPull = Math.max(peakPull, angle);
    controls.aim(angle, puzzle.boost ? rightPush(peakPull, angle) : 0);
  }

  function clear() {
    const id = pointer;
    pointer = null;
    peakPull = 0;
    if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  canvas.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    const { puzzle, pull, ready } = controls.current();
    if (!ready) return;
    const point = scene.point(event);
    const spot = scene.inputBall(puzzle, pull);
    if (Math.hypot(point.x - spot.x, point.y - spot.y) > Math.max(41, 25 / point.scale)) return;
    controls.begin();
    const next = controls.current();
    peakPull = next.pull;
    offsetX = point.x - scene.inputBall(next.puzzle, next.pull).x;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    event.preventDefault();
    if (event.pointerType === 'mouse') canvas.focus({ preventScroll: true });
    drag(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) drag(event);
  });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer) return;
    drag(event);
    clear();
    controls.release();
  });
  function cancel(event) {
    if (event.pointerId !== pointer) return;
    clear();
    controls.aim(0, 0);
  }
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);

  canvas.addEventListener('keydown', event => {
    if (!controls.current().ready || pointer !== null) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      controls.release();
      return;
    }
    if (event.key === 'Escape') {
      peakPull = 0;
      controls.aim(0, 0);
      return;
    }
    const direction = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    controls.begin();
    const { puzzle, pull } = controls.current();
    const angle = clamp(pull + direction, 0, MAX_PULL);
    peakPull = Math.max(pull ? peakPull : 0, angle);
    controls.aim(angle, puzzle.boost ? rightPush(peakPull, angle) : 0);
  });

  return clear;
}
