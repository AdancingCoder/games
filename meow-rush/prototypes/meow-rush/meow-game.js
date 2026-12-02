'use strict';

function createMeowGame({
  CONFIG, CHAPTERS, field, createRun, ctx, createCanvas, createImage, createAudioContext, storage, clock,
  present = draw => draw(), spriteSource = name => 'assets/' + name + '.png', usePatterns = true,
  campaignOnly = false, touchOnly = false, showAssetStatus = false, fixedSeed, initialScene,
  gameTitle = '喵喵冲冲冲', sidebar,
}) {
  const { W, H, SPRITE_NAMES, paintGround, joystickInput, drawJoystick } = field;
  const run = createRun({
    CONFIG, CHAPTERS, W, H, storage, tone, campaignOnly, fixedSeed, initialScene,
  });
  const { tune, meta, KINDS, GEM, SHOP, events, reset, chapterAt, pickCard, shopCost, buy, saveMeta } = run;
  const STEP = 1 / 60;
  const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
  const CONTROLS = touchOnly
    ? ['按住屏幕拖动走位，攻击全自动', '拾取经验糖，升级时点击卡片', '躲开怪群，打倒蛋糕大魔王']
    : ['按住屏幕拖动：走位（攻击全自动）', '键盘：方向键 / WASD 移动', '升级：点卡片，或 ←→ 选 + Enter', 'P 暂停 · M 静音'];

  /** Draws outlined, rounded-look text: dark stroke under a light fill, the HUD's style. */
  function text(s, x, y, size, c, align = 'center', stroke = '#3a2418') {
    ctx.font = `bold ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
    ctx.fillStyle = c; ctx.fillText(s, x, y);
  }
  function roundRect(x, y, w, h, r, fill, line, lw = 4) {
    ctx.beginPath(); roundedPath(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (line) { ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke(); }
  }

  function roundedPath(x, y, w, h, radius) {
    if (typeof ctx.roundRect === 'function') {
      // The WeChat simulator's Canvas implementation accepts a list of radii.
      ctx.roundRect(x, y, w, h, [radius]);
      return;
    }
    const r = Math.min(radius, w / 2, h / 2);
    if (r === 0) { ctx.rect(x, y, w, h); return; }
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  const IMG = {};
  let pendingAssets = SPRITE_NAMES.length;
  let failedAssets = 0;
  function loadSprites() {
    for (const name of SPRITE_NAMES) {
      const image = createImage();
      const path = spriteSource(name);
      image.onload = () => {
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;
        const flash = createCanvas();
        flash.width = width;
        flash.height = height;
        const g = flash.getContext('2d');
        g.drawImage(image, 0, 0);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = '#fff';
        g.fillRect(0, 0, width, height);
        IMG[name] = { image, width, height, flash };
        pendingAssets--;
        drawFrame();
      };
      image.onerror = error => {
        pendingAssets--;
        failedAssets++;
        console.error('素材加载失败', name, error);
        drawFrame();
      };
      image.src = path;
    }
  }

  function sprite(name, x, y, h, face = 1, flash = false, sx = 1, sy = 1) {
    const asset = IMG[name];
    if (!asset) return;
    const w = h * asset.width / asset.height;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(face * sx, sy);
    ctx.drawImage(asset.image, -w / 2, -h / 2, w, h);
    if (flash) {
      ctx.globalAlpha = 0.7;
      ctx.drawImage(asset.flash, -w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  const groundTiles = new Map();
  function drawGround(camX, camY) {
    const pal = chapterAt(run.state.chapter).ground;
    let ground = groundTiles.get(pal);
    if (!ground) {
      const tile = paintGround(createCanvas(), pal);
      ground = { tile, pattern: usePatterns && ctx.createPattern(tile, 'repeat') };
      groundTiles.set(pal, ground);
    }
    const size = ground.tile.width;
    const ox = -((camX % size) + size) % size, oy = -((camY % size) + size) % size;
    if (ground.pattern) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = ground.pattern;
      ctx.fillRect(0, 0, W + size, H + size);
      ctx.restore();
    } else {
      for (let y = oy; y < H; y += size) {
        for (let x = ox; x < W; x += size) ctx.drawImage(ground.tile, x, y);
      }
    }
  }

  // ---- Drawn icons and projectiles (code-drawn, in the sprites' outlined cartoon style) -----
  function starShape(x, y, r, rot, fill, line = '#5a3a10', lw = 3) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (line) { ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.lineJoin = 'round'; ctx.stroke(); }
  }
  function fishShape(x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    ctx.lineWidth = 3; ctx.strokeStyle = '#5b3a1e'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-24, -9); ctx.lineTo(-24, 9); ctx.closePath(); ctx.fillStyle = '#e9b46a'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(2, 0, 18, 9, 0, 0, 7); ctx.fillStyle = '#f3c67e'; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#c98b43'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(0, 6); ctx.moveTo(4, -6); ctx.lineTo(8, 6); ctx.stroke();
    ctx.fillStyle = '#3a2418'; ctx.beginPath(); ctx.arc(13, -2, 2.2, 0, 7); ctx.fill();
    ctx.restore();
  }
  function yarnShape(x, y, r, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = '#ff8fb8'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#7a2f4c'; ctx.stroke();
    ctx.strokeStyle = '#ffd1e3'; ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.ellipse(0, 0, r * 0.85, r * 0.35, i * 1.05, 0, 7); ctx.stroke(); }
    ctx.strokeStyle = '#7a2f4c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(r * 0.7, r * 0.6); ctx.quadraticCurveTo(r * 1.4, r * 0.9, r * 1.2, r * 1.5); ctx.stroke();
    ctx.restore();
  }
  function bootShape(x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineWidth = 3; ctx.strokeStyle = '#3a2418'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-10, -18); ctx.lineTo(6, -18); ctx.lineTo(6, 4); ctx.lineTo(18, 8); ctx.lineTo(18, 16); ctx.lineTo(-12, 16); ctx.closePath();
    ctx.fillStyle = '#ff6b5a'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); roundedPath(-13, 10, 33, 7, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3a2418';
    ctx.beginPath(); ctx.moveTo(-10, -14); ctx.quadraticCurveTo(-24, -20, -26, -6); ctx.quadraticCurveTo(-18, -10, -10, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  function heartShape(x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.bezierCurveTo(-22, 0, -16, -18, 0, -8); ctx.bezierCurveTo(16, -18, 22, 0, 0, 14);
    ctx.fillStyle = '#ff4d6d'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#5c1a28'; ctx.stroke();
    ctx.fillStyle = '#ffb3c1'; ctx.beginPath(); ctx.ellipse(-7, -5, 3.5, 2.2, -0.6, 0, 7); ctx.fill();
    ctx.restore();
  }
  function clawIcon(x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.strokeStyle = '#3a2418'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-14 + i * 9, 16); ctx.lineTo(12 + i * 9, -16); ctx.stroke();
      ctx.strokeStyle = '#a8f0ff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-14 + i * 9, 16); ctx.lineTo(12 + i * 9, -16); ctx.stroke();
    }
    ctx.restore();
  }
  function waveIcon(x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    [20, 13, 6].forEach((r, i) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = ['#ff9ad5', '#ffc2e6', '#fff'][i]; ctx.stroke(); });
    ctx.beginPath(); ctx.arc(0, 0, 23, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#7a2f4c'; ctx.stroke();
    ctx.restore();
  }

  // ---- Weapons: names, levels, what each level adds ------------------------------------------
  const WEAPONS = {
    star: { name: '星星弹幕', icon: (x, y, s) => starShape(x, y, 20 * s, 0, '#ffe25a'),
      desc: l => ['朝最近的敌人发射星星', '多发射 1 颗星星', '射速 +25%', '再多 1 颗星星', '射速 +25%，伤害提升\n满级 + 加速靴 → 进化：流星雨'][l - 1] },
    fish: { name: '环绕鱼干', icon: (x, y, s) => fishShape(x, y, s * 1.1, -0.4),
      desc: l => l === 1 ? '鱼干绕着你转，碰到就疼' : '再多 1 条鱼干，转圈更大' },
    wave: { name: '冲击波', icon: waveIcon, desc: l => l === 1 ? '定时向四周震开怪物' : '冲击波更大、更频繁' },
    claw: { name: '穿透猫爪', icon: clawIcon, desc: l => l === 1 ? '朝最近的怪挠出穿透一切的爪痕' : l === 3 ? '前后同时挠，更长更痛' : '爪痕更长、更痛、更快' },
    yarn: { name: '毛线球炸弹', icon: (x, y, s) => yarnShape(x, y, 18 * s, 0.3), desc: l => l === 1 ? '朝最近的怪扔毛线球，落地爆炸' : l === 4 ? '同时对附近的怪扔出 2 个毛线球' : '爆炸更大、更痛' },
    boots: { name: '加速靴', icon: bootShape, desc: () => `移动速度 +${Math.round(tune.boots_bonus * 100)}%\n配合满级星星弹幕可进化` },
  };

  const down = new Set(), hit = new Set();
  const pressed = code => hit.has(code);
  let pointerId = null, joy = null, tap = null;

  function pointerStart(id, point) {
    if (pointerId !== null || !inRect(point, 0, 0, W, H)) return false;
    pointerId = id;
    startAudio();
    tap = point;
    if (run.scene === 'play' && !(point.x > W - 130 && point.y < 120)) {
      joy = { ax: point.x, ay: point.y, x: point.x, y: point.y };
    }
    return true;
  }
  function pointerMove(id, point) {
    if (joy && pointerId === id) {
      joy.x = point.x;
      joy.y = point.y;
    }
  }
  function pointerEnd(id) {
    if (pointerId === id) {
      pointerId = null;
      joy = null;
    }
  }
  function clearInput() {
    down.clear();
    hit.clear();
    pointerId = null;
    joy = null;
    tap = null;
  }
  function takeTap() { const t = tap; tap = null; return t; }
  const inRect = (p, x, y, w, h) => p && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
  function joystickRadius() { return tune.joystick_radius / (1 + (meta.sensitivity - 3) * 0.18); }
  /** Movement wish as a vector of length 0..1 from keys or the drag joystick. */
  function moveInput() {
    let x = (down.has('ArrowRight') || down.has('KeyD')) - (down.has('ArrowLeft') || down.has('KeyA'));
    let y = (down.has('ArrowDown') || down.has('KeyS')) - (down.has('ArrowUp') || down.has('KeyW'));
    const stick = joystickInput(joy, joystickRadius(), tune.joystick_deadzone, tune.joystick_curve);
    if (stick) ({ x, y } = stick);
    const m = Math.hypot(x, y); return m > 1 ? { x: x / m, y: y / m } : { x, y };
  }

  let audio = null, muted = false, audioUnavailable = !createAudioContext;
  let suspended = false;
  function startAudio() {
    if (audioUnavailable || suspended) return;
    try {
      if (!audio) {
        const ac = createAudioContext();
        if (!ac) { audioUnavailable = true; return; }
        const out = ac.createGain();
        out.gain.value = muted ? 0 : tune.volume;
        out.connect(ac.destination);
        audio = { ac, out };
      }
      if (audio.ac.state === 'suspended' && audio.ac.resume) Promise.resolve(audio.ac.resume()).catch(() => {});
    } catch (err) {
      audioUnavailable = true;
      console.warn('音效初始化失败', err);
    }
  }
  function setMuted(value) {
    muted = value;
    if (audio) audio.out.gain.value = muted ? 0 : tune.volume;
  }
  function tone(freq, dur, type = 'square', vol = 0.3, delay = 0) {
    if (!audio || audioUnavailable || muted || suspended) return;
    try {
      const ac = audio.ac, start = ac.currentTime + delay;
      const oscillator = ac.createOscillator(), gain = ac.createGain();
      oscillator.type = type;
      oscillator.frequency.value = freq;
      gain.gain.setValueAtTime(vol, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      oscillator.connect(gain);
      gain.connect(audio.out);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(start);
      oscillator.stop(start + dur);
    } catch (err) {
      audioUnavailable = true;
      console.warn('音效播放失败', err);
    }
  }

  function cardInfo(id) {
    if (id === 'meteor') return { name: '流星雨（进化）', lv: '进化！', desc: '星弹随橘猫移动，向四周散开\n更痛，还能穿透', icon: (x, y) => { starShape(x - 10, y - 6, 16, 0.3, '#ffe25a'); starShape(x + 14, y + 10, 11, 0.8, '#fff3a6'); } };
    if (id === 'gold') return { name: '金币袋', lv: '+10', desc: '本局结算多 10 金币', icon: (x, y) => starShape(x, y, 20, 0, '#ffc93c') };
    const l = (run.state.weapons[id] || 0) + 1, wpn = WEAPONS[id];
    return { name: wpn.name, lv: l === 1 ? '新！' : `Lv${l - 1} → ${l}`, desc: wpn.desc(l), icon: (x, y) => wpn.icon(x, y, 1.3) };
  }

  const CARD = { x: 50, w: 620, h: 210, y0: 380, gap: 240 };

  // ---- Drawing play --------------------------------------------------------------------------
  function camera() {
    const p = run.state.player, sh = run.state.shake * 14;
    return { x: p.x - W / 2 + Math.sin(run.state.t * 92) * sh / 2, y: p.y - H * 0.52 + Math.cos(run.state.t * 77) * sh / 2 };
  }
  function drawPlay() {
    const p = run.state.player, cam = camera(), sx = x => x - cam.x, sy = y => y - cam.y;
    drawGround(cam.x, cam.y);
    for (const g of run.state.gems) { const G = GEM[g.kind]; sprite(G.img, sx(g.x), sy(g.y) + Math.sin(run.state.t * 5 + g.x) * 2, G.h); }
    const heart = run.state.heart;
    if (heart) heartShape(sx(heart.x), sy(heart.y) + Math.sin(run.state.t * 5) * 3, 1.2);
    for (const r of run.state.rings) { // shockwaves and blasts: pale, so enemies stay readable
      ctx.beginPath(); ctx.arc(sx(r.x), sy(r.y), r.r, 0, 7);
      if (r.blast) { ctx.fillStyle = `rgba(255,200,225,${r.fade * 1.6})`; ctx.fill(); }
      else { ctx.lineWidth = 14; ctx.strokeStyle = `rgba(255,170,220,${0.65 * (1 - r.r / r.max) + 0.15})`; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); }
    }
    const list = run.state.enemies.slice().sort((a, b) => a.y - b.y);
    for (const e of list) {
      const k = KINDS[e.kind], squash = 1 + Math.sin(e.wob) * 0.06;
      if (e.kind === 'boss' && e.ai.mode === 'wind') { // the charge is telegraphed with a lane
        ctx.save(); ctx.translate(sx(e.x), sy(e.y)); ctx.rotate(Math.atan2(e.ai.dy, e.ai.dx));
        ctx.fillStyle = `rgba(255,60,90,${0.18 + 0.25 * Math.sin(run.state.t * 30) ** 2})`; ctx.fillRect(0, -e.r, 560, e.r * 2); ctx.restore();
      }
      ctx.fillStyle = 'rgba(40,80,50,0.22)'; ctx.beginPath(); ctx.ellipse(sx(e.x), sy(e.y) + e.h * 0.42, e.r * 0.9, e.r * 0.3, 0, 0, 7); ctx.fill();
      if (e.elite) { ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y), e.r + 10, 0, 7); ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,210,60,${0.5 + 0.4 * Math.sin(run.state.t * 8)})`; ctx.stroke(); }
      sprite(k.img, sx(e.x), sy(e.y), e.h, e.face, e.flash > 0, 1 / squash, squash);
    }
    for (const s of run.state.slashes) { // claw marks: three pale-blue streaks
      ctx.save(); ctx.translate(sx(s.x), sy(s.y)); ctx.rotate(s.a); ctx.globalAlpha = Math.min(1, s.life / 0.12); ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) { ctx.strokeStyle = 'rgba(58,36,24,0.55)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(20, i * 20); ctx.lineTo(s.len, i * 20 + i * 6); ctx.stroke(); ctx.strokeStyle = 'rgba(190,245,255,0.95)'; ctx.lineWidth = 6; ctx.stroke(); }
      ctx.restore();
    }
    for (const b of run.state.bombs) { const k = b.t / b.dur, x = b.x0 + (b.tx - b.x0) * k, y = b.y0 + (b.ty - b.y0) * k - Math.sin(k * Math.PI) * 140; yarnShape(sx(x), sy(y), 16, b.t * 8); }
    for (const s of run.state.shots) starShape(sx(s.x), sy(s.y), s.size, s.rot, run.state.evolved ? '#fff3a6' : '#ffe25a', '#8a5a10', 2.5);
    // The cat.
    const blink = p.iframe > 0 && Math.floor(run.state.t * 20) % 2 === 0;
    ctx.fillStyle = 'rgba(40,80,50,0.25)'; ctx.beginPath(); ctx.ellipse(sx(p.x), sy(p.y) + 34, 26, 9, 0, 0, 7); ctx.fill();
    if (!blink) { const bob = p.moving > 0.1 ? Math.abs(Math.sin(run.state.t * 14)) * 5 : Math.sin(run.state.t * 3) * 1.5; sprite('hero', sx(p.x), sy(p.y) - bob, 84, p.face); }
    if (run.state.weapons.fish) {
      const n = run.state.weapons.fish, rad = tune.fish_radius + 12 * (n - 1);
      for (let i = 0; i < n; i++) { const a = run.state.fishAngle + i * 6.283 / n; fishShape(sx(p.x + Math.cos(a) * rad), sy(p.y + Math.sin(a) * rad), 1.15, a + Math.PI / 2); }
    }
    // HP under the cat.
    roundRect(sx(p.x) - 34, sy(p.y) + 46, 68, 10, 5, '#5a2a2a');
    roundRect(sx(p.x) - 34, sy(p.y) + 46, 68 * p.hp / p.maxHp, 10, 5, '#ff5a6e');
    for (const q of run.state.parts) { ctx.save(); ctx.translate(sx(q.x), sy(q.y)); ctx.rotate(q.rot); ctx.globalAlpha = Math.min(1, q.life / q.max * 1.5); ctx.fillStyle = q.c; ctx.beginPath(); roundedPath(-q.s / 2, -q.s / 4, q.s, q.s / 2, q.s / 4); ctx.fill(); ctx.restore(); }
    drawHud();
    if (joy && run.scene === 'play') {
      const radius = joystickRadius();
      drawJoystick(ctx, joy, radius, joystickInput(joy, radius, tune.joystick_deadzone, tune.joystick_curve));
    }
  }
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function drawHud() {
    const p = run.state.player;
    roundRect(0, 0, W, 18, 0, 'rgba(30,40,60,0.6)');
    roundRect(0, 0, W * Math.min(1, p.xp / p.need), 18, 0, '#5ab8ff');
    text(`Lv ${p.lvl}`, 22, 52, 34, '#fff', 'left');
    if (!run.state.bossSpawned) { text('距离大魔王', W / 2, 46, 22, '#fff'); text(mmss(Math.max(0, tune.boss_time - run.state.t)), W / 2, 80, 42, '#fff'); }
    else if (run.state.boss) {
      const time = Math.max(0, Math.ceil(run.state.bossEndsAt - run.state.t));
      text(`限时 ${mmss(time)}`, W / 2, 49, 32, time <= 10 ? '#ffd1e3' : '#fff6c2');
      roundRect(110, 74, W - 220, 22, 11, '#5a2a2a', '#3a2418', 3);
      roundRect(110, 74, (W - 220) * Math.max(0, run.state.boss.hp) / run.state.boss.maxHp, 22, 11, '#ff4d6d');
    }
    text(`击杀 ${run.state.kills}`, 22, 96, 26, '#fff', 'left');
    // Pause and mute buttons (top right), drawn.
    roundRect(W - 120, 30, 46, 46, 12, 'rgba(255,255,255,0.8)', '#3a2418', 3);
    ctx.fillStyle = '#3a2418'; ctx.fillRect(W - 106, 42, 6, 22); ctx.fillRect(W - 94, 42, 6, 22);
    roundRect(W - 64, 30, 46, 46, 12, 'rgba(255,255,255,0.8)', '#3a2418', 3);
    ctx.fillStyle = '#3a2418'; ctx.beginPath(); ctx.moveTo(W - 54, 47); ctx.lineTo(W - 46, 47); ctx.lineTo(W - 38, 39); ctx.lineTo(W - 38, 67); ctx.lineTo(W - 46, 59); ctx.lineTo(W - 54, 59); ctx.closePath(); ctx.fill();
    if (muted) { ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(W - 56, 38); ctx.lineTo(W - 26, 68); ctx.stroke(); }
    // Owned weapons, a row of small icons with their level.
    let ix = 30; for (const id of Object.keys(WEAPONS)) { const l = run.state.weapons[id]; if (!l) continue; roundRect(ix - 22, H - 78, 44, 44, 10, 'rgba(255,255,255,0.75)', '#3a2418', 3); WEAPONS[id].icon(ix, H - 56, 0.75); text(run.state.evolved && id === 'star' ? '进' : `${l}`, ix + 16, H - 38, 18, '#fff'); ix += 54; }
    if (run.state.banner.t > 0) { ctx.globalAlpha = Math.min(1, run.state.banner.t); text(run.state.banner.text, W / 2, 210, 38, '#fff6c2'); ctx.globalAlpha = 1; }
  }
  function hudButtons(t) {
    if (inRect(t, W - 124, 26, 54, 54)) { run.scene = run.scene === 'pause' ? 'play' : 'pause'; return true; }
    if (inRect(t, W - 68, 26, 54, 54)) { setMuted(!muted); return true; }
    return false;
  }

  // ---- Shared screens --------------------------------------------------------------------------
  function dim(a = 0.55) { ctx.fillStyle = `rgba(20,30,25,${a})`; ctx.fillRect(0, 0, W, H); }
  function button(x, y, w, h, label, fill = '#ffcf4a', size = 36) { roundRect(x, y + 6, w, h, 22, '#b07a16'); roundRect(x, y, w, h, 22, fill, '#3a2418', 4); text(label, x + w / 2, y + h / 2, size, '#fff'); }
  const TITLE_SETTINGS = { x: W - 152, y: 70, w: 112, h: 56 };
  const SIDEBAR_BUTTON = { x: 40, y: 70, w: 180, h: 56 };
  const SIDEBAR_REWARD = 20;
  const showSidebar = () => sidebar && sidebar.available && !meta.sidebarRewardClaimed;
  const PAUSE_SETTINGS = { x: 235, y: 800, w: 250, h: 76 };
  const SENSITIVITY = { x: 80, y: 598, buttonWidth: 104, gap: 10, h: 88 };
  let settingsFrom = 'title';
  function openSettings(from) { settingsFrom = from; run.scene = 'settings'; }
  function setSensitivity(level) {
    const selected = Math.min(5, Math.max(1, level));
    if (selected === meta.sensitivity) return;
    meta.sensitivity = selected;
    saveMeta();
  }
  function drawEnd() {
    drawPlay(); dim(0.62); const s = run.state;
    text(`第 ${s.chapter + 1} 关 · ${chapterAt(s.chapter).name}`, W / 2, 140, 28, '#e6fff0');
    text(s.won && !run.hasNextChapter ? '五关全部通关！' : s.gained, W / 2, 200, 50, s.won ? '#fff27a' : '#ffd1e3');
    text(`坚持 ${mmss(s.t)} · 击杀 ${s.kills} · Lv ${s.player.lvl}`, W / 2, 280, 30, '#fff');
    text(`获得金币 +${s.goldEarned}`, W / 2, 340, 36, '#ffd84a'); text(`金币 ${meta.gold}`, W / 2, 396, 28, '#fff');
    text('永久强化（每局都生效）', W / 2, 470, 28, '#e6fff0');
    SHOP.forEach((it, i) => {
      const y = 510 + i * 130, cost = shopCost(it.key), ok = meta.gold >= cost;
      roundRect(70, y, 580, 110, 20, ok ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.55)', '#3a2418', 4);
      text(`${i + 1}. ${it.name}  Lv${meta[it.key]}`, 100, y + 36, 30, '#3a2418', 'left', null);
      text(it.desc(), 100, y + 76, 24, '#6b4a3a', 'left', null);
      roundRect(480, y + 26, 150, 58, 16, ok ? '#ffcf4a' : '#c9c1b8', '#3a2418', 3);
      text(`${cost} 金币`, 555, y + 56, 26, '#fff');
    });
    ctx.globalAlpha = endReady() ? 1 : 0.45; // a second's guard: the tap that killed the boss never skips this screen
    const hasNext = s.won && run.hasNextChapter;
    if (hasNext) { button(60, 940, 280, 110, '重玩本关', '#8fc7ff', 36); button(380, 940, 280, 110, '下一关 →', '#ff7aa8', 40); }
    else button(160, 940, 400, 110, s.won ? '重玩本关' : '再来一局！', '#ff7aa8', 44);
    if (campaignOnly) button(235, 1080, 250, 76, '返回选关', '#81917f', 32);
    ctx.globalAlpha = 1;
    const hint = touchOnly ? '点卡片购买永久强化' : hasNext ? '点卡片购买 / 数字键 1-3 · Enter 下一关 · R 重玩' : '点卡片购买 / 数字键 1-3 · Enter 再来一局';
    text(hint, W / 2, campaignOnly ? 1210 : 1110, 22, '#e6fff0');
  }
  const endReady = () => run.state.endT >= tune.end_guard;
  function updateEnd(dt) {
    run.state.endT += dt; const t = takeTap();
    if (!endReady()) return;
    for (let i = 0; i < 3; i++) if (pressed(`Digit${i + 1}`) || inRect(t, 70, 510 + i * 130, 580, 110)) buy(SHOP[i].key);
    if (campaignOnly && inRect(t, 235, 1080, 250, 76)) { run.scene = 'title'; return; }
    const hasNext = run.state.won && run.hasNextChapter;
    const next = hasNext && (pressed('Enter') || pressed('Space') || inRect(t, 380, 940, 280, 110));
    const again = hasNext ? pressed('KeyR') || inRect(t, 60, 940, 280, 110) : pressed('Enter') || pressed('KeyR') || pressed('Space') || inRect(t, 160, 940, 400, 110);
    if (next) { meta.cur = run.state.chapter + 1; saveMeta(); }
    if (next || again) { reset(); run.scene = 'play'; }
  }

  const scenes = {
    figures: {
      update(dt) { run.state.t += dt; },
      draw() {
        drawGround(0, 0);
        const rows = [['hero', '橘猫（你）', 120], ['enemy_jelly', '软糖怪', 90], ['enemy_lollipop', '棒棒糖怪', 100], ['enemy_mint', '薄荷糖怪', 90]];
        rows.forEach(([img, name, h], i) => { const x = 110 + i * 170; sprite(img, x, 230, h); text(name, x, 330, 26, '#fff'); });
        sprite('boss_cake', W / 2, 560, 300); text('蛋糕大魔王', W / 2, 740, 30, '#fff');
        [['exp_blue', '经验糖 1'], ['exp_purple', '经验糖 5'], ['exp_gold', '经验糖 25']].forEach(([img, n], i) => { const x = 160 + i * 200; sprite(img, x, 840, 40); text(n, x, 890, 22, '#fff'); });
        Object.values(WEAPONS).forEach((w, i) => { const x = 80 + i * 112; w.icon(x, 1010, 1.2); text(w.name, x, 1070, 18, '#fff'); });
      },
    },
    title: {
      update() {
        const t = takeTap(), pick = d => { meta.cur = Math.max(0, Math.min(meta.unlocked, meta.cur + d)); saveMeta(); };
        const settings = TITLE_SETTINGS;
        if (inRect(t, settings.x, settings.y, settings.w, settings.h)) { openSettings('title'); return; }
        const entry = SIDEBAR_BUTTON;
        if (showSidebar() && inRect(t, entry.x, entry.y, entry.w, entry.h)) { run.scene = 'sidebar'; return; }
        if (pressed('ArrowLeft') || inRect(t, 60, 1000, 110, 70)) return pick(-1);
        if (pressed('ArrowRight') || inRect(t, 550, 1000, 110, 70)) return pick(1);
        if ((pendingAssets === 0 || !showAssetStatus) && (pressed('Enter') || pressed('Space') || inRect(t, 170, 1090, 380, 104))) { reset(); run.scene = 'play'; }
      },
      draw() {
        drawGround(run.state.t * 30, run.state.t * 20); dim(0.25);
        const settings = TITLE_SETTINGS;
        button(settings.x, settings.y, settings.w, settings.h, '设置', '#81917f', 24);
        const entry = SIDEBAR_BUTTON;
        if (showSidebar()) button(entry.x, entry.y, entry.w, entry.h, '侧边栏奖励', '#81917f', 24);
        text(gameTitle, W / 2, 250, 92, '#ffe25a');
        text('Meow Rush', W / 2, 340, 34, '#fff');
        sprite('hero', W / 2, 560, 260, 1, false, 1, 1 + Math.sin(clock.now() * 3) * 0.02);
        ['enemy_jelly', 'enemy_lollipop', 'enemy_mint'].forEach((n, i) => sprite(n, 150 + i * 210, 790, 80));
        CONTROLS.forEach((c, i) => text(c, W / 2, 860 + i * 34, 22, '#fff'));
        text('第 ' + (meta.cur + 1) + ' 关 · ' + chapterAt(meta.cur).name, W / 2, 1035, 32, '#fff6c2');
        const can = d => meta.cur + d >= 0 && meta.cur + d <= meta.unlocked;
        text('‹', 115, 1032, 64, can(-1) ? '#fff' : 'rgba(255,255,255,0.25)', 'center', can(-1) ? '#3a2418' : null);
        text('›', 605, 1032, 64, can(1) ? '#fff' : 'rgba(255,255,255,0.25)', 'center', can(1) ? '#3a2418' : null);
        const loading = showAssetStatus && pendingAssets > 0;
        button(170, 1090, 380, 104, loading ? '素材加载中' : '点击开始', loading ? '#a58b79' : '#ff7aa8', 42);
        const progress = campaignOnly ? `${meta.unlocked + 1} / ${CHAPTERS.length}` : `${meta.unlocked + 1}`;
        const footer = `金币 ${meta.gold} · 已解锁 ${progress} 关`;
        text(footer, W / 2, 1240, 24, '#e6fff0');
        if (showAssetStatus) {
          const loaded = SPRITE_NAMES.length - pendingAssets - failedAssets;
          const detail = failedAssets ? ' · 加载失败 ' + failedAssets : '';
          text('素材 ' + loaded + '/' + SPRITE_NAMES.length + detail, W / 2, 975, 24, failedAssets ? '#ffd1e3' : '#e6fff0');
        }
      },
    },
    sidebar: {
      update() {
        const t = takeTap();
        if (inRect(t, 220, 770, 280, 72)) { run.scene = 'title'; return; }
        if (!inRect(t, 160, 630, 400, 92)) return;
        if (sidebar.eligible) {
          if (!meta.sidebarRewardClaimed) {
            meta.gold += SIDEBAR_REWARD;
            meta.sidebarRewardClaimed = 1;
            saveMeta();
          }
          run.scene = 'title';
        } else {
          sidebar.open();
        }
      },
      draw() {
        scenes.title.draw(); dim(0.7);
        roundRect(55, 360, 610, 530, 30, '#fffaf0', '#3a2418');
        text('首页侧边栏入口奖励', W / 2, 430, 42, '#fff27a');
        text(`首次复访可领取 ${SIDEBAR_REWARD} 金币`, W / 2, 500, 28, '#fff');
        text('从抖音首页侧边栏点击游戏返回', W / 2, 560, 26, '#fff');
        button(160, 630, 400, 92, sidebar.eligible ? '领取奖励' : '去首页侧边栏', '#ff7aa8', 36);
        button(220, 770, 280, 72, '返回', '#81917f', 30);
      },
    },
    play: {
      update(dt) {
        const t = takeTap(); if (t) hudButtons(t);
        if (pressed('KeyP') || pressed('Escape')) { run.scene = 'pause'; return; }
        if (run.scene !== 'play') return;
        run.updatePlay(dt, moveInput());
      },
      draw() { drawPlay(); },
    },
    levelup: {
      update() {
        const t = takeTap();
        const count = run.state.cards.length;
        if (pressed('ArrowLeft') || pressed('ArrowUp') || pressed('KeyA') || pressed('KeyW')) run.state.sel = (run.state.sel + count - 1) % count;
        if (pressed('ArrowRight') || pressed('ArrowDown') || pressed('KeyD') || pressed('KeyS')) run.state.sel = (run.state.sel + 1) % count;
        for (let i = 0; i < count; i++) if (pressed(`Digit${i + 1}`) || inRect(t, CARD.x, CARD.y0 + i * CARD.gap, CARD.w, CARD.h)) return pickCard(i);
        if (pressed('Enter') || pressed('Space')) pickCard(run.state.sel);
      },
      draw() {
        drawPlay(); dim(0.5);
        text(`升级！ Lv ${run.state.player.lvl - run.state.pendingLv + 1}`, W / 2, 250, 56, '#ffe25a');
        text(run.state.cards.length === 1 ? '领取本次升级奖励' : '挑一个，马上变强', W / 2, 315, 28, '#fff');
        run.state.cards.forEach((id, i) => {
          const c = cardInfo(id), y = CARD.y0 + i * CARD.gap, on = i === run.state.sel;
          roundRect(CARD.x, y + 6, CARD.w, CARD.h, 26, '#b0742a');
          roundRect(CARD.x, y, CARD.w, CARD.h, 26, id === 'meteor' ? '#fff3c4' : '#fffaf0', on ? '#ff7aa8' : '#3a2418', on ? 8 : 4);
          roundRect(CARD.x + 26, y + 40, 130, 130, 24, '#ffe9c7', '#3a2418', 3); c.icon(CARD.x + 91, y + 105);
          text(c.name, CARD.x + 182, y + 52, 36, '#3a2418', 'left', null);
          text(c.lv, CARD.x + CARD.w - 26, y + 52, 28, '#ff6b8f', 'right', null);
          c.desc.split('\n').forEach((ln, k) => text(ln, CARD.x + 182, y + 112 + k * 40, k ? 22 : 27, k ? '#c0562a' : '#6b4a3a', 'left', null));
        });
        text(touchOnly ? '点击卡片确认' : `${run.state.sel + 1} 号卡已选中 · Enter 确认`, W / 2, CARD.y0 + run.state.cards.length * CARD.gap + 10, 22, '#fff');
      },
    },
    pause: {
      update() {
        const t = takeTap();
        const settings = PAUSE_SETTINGS;
        if (inRect(t, settings.x, settings.y, settings.w, settings.h)) { openSettings('pause'); return; }
        if (pressed('KeyP') || pressed('Escape') || (t && !hudButtons(t))) run.scene = 'play';
      },
      draw() {
        scenes.play.draw(); dim(0.5);
        text('暂停中', W / 2, H / 2 - 30, 64, '#fff');
        text('点击屏幕继续', W / 2, H / 2 + 50, 30, '#e6fff0');
        const settings = PAUSE_SETTINGS;
        button(settings.x, settings.y, settings.w, settings.h, '设置', '#8fc7ff', 34);
      },
    },
    settings: {
      update() {
        const t = takeTap(), row = SENSITIVITY;
        if (pressed('Escape') || pressed('Enter') || inRect(t, 220, 788, 280, 88)) { run.scene = settingsFrom; return; }
        if (pressed('ArrowLeft')) setSensitivity(meta.sensitivity - 1);
        if (pressed('ArrowRight')) setSensitivity(meta.sensitivity + 1);
        for (let level = 1; level <= 5; level++) {
          const x = row.x + (level - 1) * (row.buttonWidth + row.gap);
          if (inRect(t, x, row.y, row.buttonWidth, row.h)) { setSensitivity(level); break; }
        }
      },
      draw() {
        scenes[settingsFrom].draw(); dim(0.55);
        roundRect(48, 425, 624, 480, 32, '#fff8e8', '#3a2418', 5);
        text('摇杆灵敏度', W / 2, 490, 48, '#3a2418', 'center', null);
        text('灵敏度越低，需要拖得越远', W / 2, 548, 26, '#6b4a3a', 'center', null);
        const row = SENSITIVITY;
        for (let level = 1; level <= 5; level++) {
          const x = row.x + (level - 1) * (row.buttonWidth + row.gap);
          const active = level === meta.sensitivity;
          roundRect(x, row.y, row.buttonWidth, row.h, 17, active ? '#ffcf4a' : '#ffeac8', '#3a2418', active ? 6 : 3);
          text(String(level), x + row.buttonWidth / 2, row.y + row.h / 2, 39, '#3a2418', 'center', null);
        }
        text('精细', row.x, 724, 25, '#6b4a3a', 'left', null);
        text('灵敏', W - row.x, 724, 25, '#6b4a3a', 'right', null);
        button(220, 788, 280, 88, '返回', '#ff7aa8', 38);
      },
    },
    over: { update: updateEnd, draw: drawEnd },
    results: { update: updateEnd, draw: drawEnd },
  };

  function step() {
    if (pressed('KeyM')) { setMuted(!muted); hit.delete('KeyM'); }
    const before = run.scene;
    scenes[before].update(STEP);
    if (before === 'play' && run.scene !== 'play') joy = null;
    hit.clear();
  }
  let last = clock.now(), acc = 0;
  function resetClock() { last = clock.now(); acc = 0; }
  function tick() {
    if (suspended) return;
    const now = clock.now();
    acc += Math.max(0, Math.min(now - last, 0.25));
    last = now;
    while (acc >= STEP) { step(); acc -= STEP; }
    drawFrame();
  }
  function drawFrame() {
    present(() => scenes[run.scene].draw());
  }
  function suspend() {
    suspended = true;
    clearInput();
    if (run.scene === 'play') run.scene = 'pause';
    if (audio && audio.ac.state === 'running' && audio.ac.suspend) Promise.resolve(audio.ac.suspend()).catch(() => {});
  }
  function resume() {
    suspended = false;
    resetClock();
    drawFrame();
  }

  loadSprites();

  return {
    get scene() { return run.scene; },
    get state() { return run.state; },
    get events() { return events; },
    get lastFrameTime() { return last; },
    press(code) { hit.add(code); },
    hold(code, on) { on ? down.add(code) : down.delete(code); },
    step(n = 1, draw = true) {
      for (let i = 0; i < n; i++) step();
      if (draw) drawFrame();
    },
    keyDown(code, repeat) {
      startAudio();
      if (!repeat) { down.add(code); hit.add(code); }
    },
    keyUp(code) { down.delete(code); },
    syncVolume() { setMuted(muted); },
    pointerStart, pointerMove, pointerEnd, clearInput, tick, drawFrame, suspend, resume,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createMeowGame;
