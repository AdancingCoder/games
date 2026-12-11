'use strict';

const { CONFIG, CHAPTERS, REDESIGN } = require('./config.js');
const field = require('./field.js');
const createRun = require('./run.js');
const createMeowGame = require('./meow-game.js');
const { W, H } = field;
const RENDER_LEVELS = [
  { fps: 60, particles: 500 },
  { fps: 30, particles: 100 },
  { fps: 30, particles: 36 },
];
const MAX_STEPS_PER_FRAME = 4;

module.exports = function startMiniGame(api, { createAudioContext, soundPlayer, sidebar, rewardedAds, redesigned = false, desktop = false } = {}) {
  let game, visible = true;
  const keyboard = desktop && typeof api.onKeyDown === 'function' && typeof api.onKeyUp === 'function';
  const mouse = desktop && [api.onMouseDown, api.onMouseMove, api.onMouseUp].every(event => typeof event === 'function');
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
  const viewport = { left: 0, top: 0, right: W, bottom: H, safeTop: 0, safeBottom: H };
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
    if (redesigned) pixelRatio = Math.min(2, pixelRatio);
    scale = Math.min(windowWidth / W, areaHeight / H);
    left = (windowWidth - W * scale) / 2;
    top = areaTop + (areaHeight - H * scale) / 2;
    if (redesigned) {
      Object.assign(viewport, desktop ? { left: 0, top: 0, right: W, bottom: H, safeTop: 0, safeBottom: H }
        : { left: -left / scale, top: -top / scale, right: (windowWidth - left) / scale,
          bottom: (windowHeight - top) / scale, safeTop: (areaTop - top) / scale, safeBottom: (areaTop + areaHeight - top) / scale });
    }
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
    ctx.rect(viewport.left, viewport.top, viewport.right - viewport.left, viewport.bottom - viewport.top);
    ctx.clip();
    try { draw(); } finally { ctx.restore(); }
  }

  fit();
  game = createMeowGame({
    CONFIG, CHAPTERS, field, createRun, ctx, present, viewport, redesign: redesigned ? REDESIGN : undefined,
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
    touchOnly: !keyboard,
    desktop,
    showAssetStatus: true,
    usePatterns: false,
    gameTitle: '橘猫冲出糖果潮',
    sidebar,
    rewardedAds,
  });

  function logicalPoint(touch) {
    const { x = touch.pageX, y = touch.pageY, clientX = x, clientY = y } = touch;
    return { x: (clientX - left) / scale, y: (clientY - top) / scale };
  }
  function pressPointer(id, point) {
    if (!visible || finger !== null || !game.pointerStart(id, logicalPoint(point))) return false;
    finger = id;
    return true;
  }
  function endPointer(point) {
    game.pointerEnd(finger, point ? logicalPoint(point) : undefined);
    finger = null;
  }
  function touchStart({ changedTouches = [] }) {
    if (finger !== null) return;
    for (const touch of changedTouches) {
      if (pressPointer(touch.identifier, touch)) break;
    }
  }
  function touchMove({ changedTouches = [] }) {
    if (finger === null) return;
    const touch = changedTouches.find(point => point.identifier === finger);
    if (touch) game.pointerMove(finger, logicalPoint(touch));
  }
  function releaseTouch({ touches = [], changedTouches = [] } = {}, confirm = false) {
    if (finger !== null && !touches.some(point => point.identifier === finger)) {
      const touch = confirm && changedTouches.find(point => point.identifier === finger);
      endPointer(touch);
    }
  }
  if (mouse) {
    api.onMouseDown(event => { if (event.button === 0) pressPointer('mouse', event); });
    api.onMouseMove(event => { if (finger === 'mouse') game.pointerMove(finger, logicalPoint(event)); });
    api.onMouseUp(event => { if (finger === 'mouse' && event.button === 0) endPointer(event); });
  } else {
    api.onTouchStart(touchStart);
    api.onTouchMove(touchMove);
    api.onTouchEnd(event => releaseTouch(event, true));
    api.onTouchCancel(event => releaseTouch(event));
  }
  if (keyboard) {
    api.onKeyDown(({ code }) => { if (visible && code) game.keyDown(code); });
    api.onKeyUp(({ code }) => { if (code) game.keyUp(code); });
  }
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
