'use strict';

const { CONFIG, CHAPTERS, REDESIGN } = require('./config.js');
const field = require('./field.js');
const createRun = require('./run.js');
const createMeowGame = require('./meow-game.js');
const { W, H } = field;
const RENDER_LEVELS = [
  { pixelRatio: 2, fps: 60, particles: 500 },
  { pixelRatio: 1.5, fps: 30, particles: 100 },
  { pixelRatio: 1, fps: 30, particles: 36 },
];
const MAX_STEPS_PER_FRAME = 4;

module.exports = function startMiniGame(api, { createAudioContext, soundPlayer, sidebar, redesigned = false } = {}) {
  let game, visible = true;
  let quality = 0, healthyWindows = 0;
  let previousFrame, sampleStart, sampleFrames = 0, slowFrames = 0, lastDrawAt = -Infinity;
  api.onShow(options => {
    visible = true;
    resetFrameSample();
    if (sidebar) sidebar.onShow(options);
    if (game) game.resume();
  });

  const canvas = api.createCanvas();
  const ctx = canvas.getContext('2d');
  let scale, left, top, pixelRatio;
  let finger = null;

  function fit() {
    const info = api.getWindowInfo ? api.getWindowInfo() : api.getSystemInfoSync();
    const windowWidth = info.windowWidth || info.screenWidth;
    const windowHeight = info.windowHeight || info.screenHeight;
    const capsule = api.getMenuButtonBoundingClientRect && api.getMenuButtonBoundingClientRect();
    const { top: safeTop = 0, bottom: safeBottom = windowHeight } = info.safeArea || {};
    const minTop = Math.max(0, safeTop, capsule && capsule.height ? capsule.bottom + 6 : 0);
    const maxBottom = Math.min(windowHeight, safeBottom);
    const areaTop = maxBottom > minTop ? minTop : 0;
    const areaHeight = maxBottom > minTop ? maxBottom - minTop : windowHeight;

    pixelRatio = info.pixelRatio || 1;
    if (redesigned) pixelRatio = Math.min(RENDER_LEVELS[quality].pixelRatio, pixelRatio);
    scale = Math.min(windowWidth / W, areaHeight / H);
    left = (windowWidth - W * scale) / 2;
    top = areaTop + (areaHeight - H * scale) / 2;
    canvas.width = Math.round(windowWidth * pixelRatio);
    canvas.height = Math.round(windowHeight * pixelRatio);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d2b22';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function present(draw) {
    ctx.save();
    const ratio = scale * pixelRatio;
    ctx.setTransform(ratio, 0, 0, ratio, left * pixelRatio, top * pixelRatio);
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    try { draw(); } finally { ctx.restore(); }
  }

  fit();
  game = createMeowGame({
    CONFIG, CHAPTERS, field, createRun, ctx, present, redesign: redesigned ? REDESIGN : undefined,
    createCanvas: () => api.createCanvas(),
    createImage: () => api.createImage(),
    createAudioContext,
    soundPlayer,
    clock: { now: () => Date.now() / 1000 },
    storage: {
      read: key => api.getStorageSync(key),
      write: (key, value) => api.setStorageSync(key, value),
    },
    campaignOnly: true,
    touchOnly: true,
    showAssetStatus: true,
    usePatterns: false,
    gameTitle: '橘猫冲出糖果潮',
    sidebar,
  });

  function logicalPoint(touch) {
    const { x = touch.pageX, y = touch.pageY, clientX = x, clientY = y } = touch;
    return { x: (clientX - left) / scale, y: (clientY - top) / scale };
  }
  api.onTouchStart(({ changedTouches = [] }) => {
    if (finger !== null) return;
    for (const touch of changedTouches) {
      if (game.pointerStart(touch.identifier, logicalPoint(touch))) {
        finger = touch.identifier;
        break;
      }
    }
  });
  api.onTouchMove(({ changedTouches = [] }) => {
    if (finger === null) return;
    const touch = changedTouches.find(point => point.identifier === finger);
    if (touch) game.pointerMove(finger, logicalPoint(touch));
  });
  function releaseTouch({ touches = [] } = {}) {
    if (finger !== null && !touches.some(point => point.identifier === finger)) {
      game.pointerEnd(finger);
      finger = null;
    }
  }
  api.onTouchEnd(releaseTouch);
  api.onTouchCancel(releaseTouch);
  if (api.onWindowResize) api.onWindowResize(() => {
    finger = null;
    game.clearInput();
    resetFrameSample();
    fit();
    game.drawFrame();
  });
  api.onHide(() => {
    visible = false;
    finger = null;
    game.suspend();
  });

  function resetFrameSample() {
    previousFrame = sampleStart = undefined;
    sampleFrames = slowFrames = healthyWindows = 0;
    lastDrawAt = -Infinity;
  }

  function adaptQuality(now) {
    if (sampleStart === undefined || now < previousFrame) {
      sampleStart = previousFrame = now;
      sampleFrames = slowFrames = 0;
      return;
    }
    if (now - previousFrame >= (quality ? 43 : 25)) slowFrames++;
    previousFrame = now;
    sampleFrames++;
    if (now - sampleStart < 1000) return;

    const overloaded = slowFrames >= 3 && slowFrames * 3 >= sampleFrames;
    const steady = slowFrames === 0 && sampleFrames * 1000 >= (now - sampleStart) * 52;
    healthyWindows = steady ? healthyWindows + 1 : 0;
    sampleStart = now;
    sampleFrames = slowFrames = 0;

    const next = overloaded && game.scene === 'play' ? Math.min(quality + 1, RENDER_LEVELS.length - 1)
      : healthyWindows >= 5 && game.scene !== 'play' ? Math.max(0, quality - 1) : quality;
    if (next === quality) return;
    quality = next;
    healthyWindows = 0;
    lastDrawAt = -Infinity;
    game.setParticleDrawLimit(RENDER_LEVELS[quality].particles);
    fit();
  }

  function frame() {
    if (visible && redesigned) {
      const now = Date.now();
      adaptQuality(now);
      const draw = now - lastDrawAt >= 1000 / RENDER_LEVELS[quality].fps - 2;
      if (draw) lastDrawAt = now;
      game.tick(draw, MAX_STEPS_PER_FRAME);
    } else if (visible) game.tick();
    requestAnimationFrame(frame);
  }
  game.drawFrame();
  requestAnimationFrame(frame);
};
