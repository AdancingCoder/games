'use strict';

const params = new URLSearchParams(location.search);
const redesign = params.get('redesign') === '1' ? window.MEOW_REDESIGN : undefined;
const clock = window.GAME_CLOCK || { now: () => performance.now() / 1000 };
const { W, H } = meowField;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
function fit() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  const ratio = scale * (devicePixelRatio || 1);
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  canvas.style.width = Math.round(W * scale) + 'px';
  canvas.style.height = Math.round(H * scale) + 'px';
  canvas.style.marginTop = Math.max(0, Math.floor((innerHeight - H * scale) / 2)) + 'px';
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.imageSmoothingEnabled = true;
}
fit();

const game = window.game = createMeowGame({
  CONFIG, CHAPTERS, field: meowField, createRun: createMeowRun, ctx, clock,
  redesign, campaignOnly: Boolean(redesign),
  gameTitle: redesign ? '橘猫冲出糖果潮' : undefined,
  createCanvas: () => document.createElement('canvas'),
  createImage: () => new Image(),
  createAudioContext: () => window.GAME_AUDIO || new (window.AudioContext || window.webkitAudioContext)(),
  storage: {
    read: key => localStorage.getItem(redesign ? key + '-redesign' : key),
    write: (key, value) => localStorage.setItem(redesign ? key + '-redesign' : key, value),
  },
  spriteSource: name => window.SPRITES?.[name] || 'assets/' + name + '.png',
  fixedSeed: Number(params.get('seed')),
  initialScene: params.get('scene') || 'title',
});

function toLogical(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: (event.clientX - bounds.left) / bounds.width * W, y: (event.clientY - bounds.top) / bounds.height * H };
}
canvas.addEventListener('pointerdown', event => {
  if (!game.pointerStart(event.pointerId, toLogical(event))) return;
  canvas.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});
canvas.addEventListener('pointermove', event => game.pointerMove(event.pointerId, toLogical(event)));
const releasePointer = event => game.pointerEnd(event.pointerId);
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);
canvas.addEventListener('lostpointercapture', releasePointer);
addEventListener('keydown', event => {
  game.keyDown(event.code, event.repeat);
  if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
});
addEventListener('keyup', event => game.keyUp(event.code));
addEventListener('blur', game.clearInput);
addEventListener('tune', game.syncVolume);
addEventListener('resize', () => { fit(); game.drawFrame(); });
document.addEventListener('visibilitychange', () => document.hidden ? game.suspend() : game.resume());

game.drawFrame();
if (params.get('manual') !== '1') {
  function frame() {
    game.tick();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(() => { if (!document.hidden && clock.now() - game.lastFrameTime > 0.1) game.tick(); }, 50);
}
