'use strict';

function createMeowGame({
  CONFIG, CHAPTERS, field, createRun, ctx, createCanvas, createImage, createAudioContext, storage, clock,
  present = draw => draw(), spriteSource = name => 'assets/' + name + '.png', usePatterns = true,
  campaignOnly = false, touchOnly = false, showAssetStatus = false, fixedSeed, initialScene,
  gameTitle = '喵喵冲冲冲', sidebar, redesign, soundPlayer,
}) {
  const { W, H, SPRITE_NAMES, paintGround, joystickInput, drawJoystick } = field;
  const run = createRun({
    CONFIG, CHAPTERS, W, H, storage, tone, playEffect: soundPlayer && playEffect, redesign, campaignOnly, fixedSeed, initialScene,
  });
  const { tune, meta, KINDS, GEM, SHOP, events, reset, chapterAt, pickCard, baseStat, shopCost, buy, saveMeta, fishPositions, bossArrival, bootsBonus } = run;
  const STEP = 1 / 60;
  let particleDrawLimit = Infinity;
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

  function inView(x, y, halfWidth, halfHeight = halfWidth) {
    return x >= -halfWidth && x <= W + halfWidth && y >= -halfHeight && y <= H + halfHeight;
  }

  function sprite(name, x, y, h, face = 1, flash = false, sx = 1, sy = 1) {
    const asset = IMG[name];
    if (!asset) return;
    const w = h * asset.width / asset.height;
    if (!inView(x, y, w * Math.abs(sx) / 2, h * Math.abs(sy) / 2)) return;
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
  function crystalStar(x, y, size, rot, vx, vy) {
    const width = size * 0.5 / tune.star_speed;
    ctx.beginPath();
    ctx.moveTo(x - vx * 0.11, y - vy * 0.11);
    ctx.lineTo(x + vy * width, y - vx * width);
    ctx.lineTo(x - vy * width, y + vx * width);
    ctx.closePath(); ctx.fillStyle = '#9b4cbe'; ctx.fill();
    starShape(x, y, size, rot, '#f6c8ff', '#613080', 3.5);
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
  const WEAPON_IDS = Object.keys(WEAPONS);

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
  function playEffect(name) {
    if (soundPlayer && !muted && !suspended) soundPlayer.play(name);
  }
  function startAudio() {
    if (audioUnavailable || suspended || soundPlayer) return;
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
    if (muted) soundPlayer?.stop();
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
    if (id === 'meteor') return { name: '流星雨（进化）', lv: '进化！', desc: redesign ? '间隔释放六向穿透爆发\n其他轮次保留定向射击' : '星弹随橘猫移动，向四周散开\n更痛，还能穿透', icon: (x, y) => { starShape(x - 10, y - 6, 16, 0.3, '#ffe25a'); starShape(x + 14, y + 10, 11, 0.8, '#fff3a6'); } };
    if (id === 'claw-burst') return { name: '交叉猫爪（进化）', lv: '进化！', desc: '第二道猫爪改为向身后扫击\n穿过怪群时能顾到身后', icon: (x, y) => clawIcon(x, y, 1.3) };
    if (id === 'restock') return { name: '爱心补给', lv: '+30', desc: '恢复最多 30 点生命', icon: (x, y) => heartShape(x, y, 1.2) };
    if (id === 'gold') return { name: '金币袋', lv: '+10', desc: '本局结算多 10 金币', icon: (x, y) => starShape(x, y, 20, 0, '#ffc93c') };
    const l = (run.state.weapons[id] || 0) + 1, wpn = WEAPONS[id];
    return { name: wpn.name, lv: l === 1 ? '新！' : `Lv${l - 1} → ${l}`, desc: redesign ? revisedDescription(id, l) : wpn.desc(l), icon: (x, y) => wpn.icon(x, y, 1.3) };
  }
  function revisedDescription(id, level) {
    const desc = {
      star: ['远程追击单体', '提高伤害和射速', '增加一颗散射星', '提高伤害和射速\n搭配加速靴可进化', '提高伤害和射速'],
      fish: ['两条鱼干环绕护身\n碰到近怪会击退', '多一条鱼干，外圈扩大', '多一条鱼干，外圈扩大', '多一条鱼干，伤害提高', '环绕伤害提高'],
      wave: ['定期向四周推开小怪', '更快扩出下一圈', '更大、更频繁', '更大、更频繁', '冷却缩短至约 1.3 秒'],
      claw: ['扫击近处扇形范围\n优先打移动方向的怪', '扫得更远，间隔缩短', '追加第二道扇形扫击', '扫击强化，搭配鱼干可进化', '扫得更远，间隔更短'],
      yarn: ['瞄准怪群，提前标出爆点', '爆炸更大，威力更强', '爆炸更大，威力更强', '附近有两群时分开投掷', '爆炸更大，间隔缩短'],
    };
    if (id === 'boots') return `移速再增加 ${Math.round(bootsBonus * 100)}%\n搭配四级以上星星可进化`;
    return desc[id][level - 1];
  }

  const CARD = { x: 50, w: 620, h: 210, y0: 380, gap: 240 };

  // ---- Drawing play --------------------------------------------------------------------------
  function camera() {
    const p = run.state.player, sh = run.state.shake * 14;
    return { x: p.x - W / 2 + Math.sin(run.state.t * 92) * sh / 2, y: p.y - H * 0.52 + Math.cos(run.state.t * 77) * sh / 2 };
  }
  function drawPlay() {
    const state = run.state, p = state.player, cam = camera(), sx = x => x - cam.x, sy = y => y - cam.y;
    drawGround(cam.x, cam.y);
    if (state.forecast) drawForecast(state.forecast, sx, sy);
    if (redesign && state.boss && !state.boss.dead) {
      const { x, y } = state.boss, bx = sx(x), by = sy(y);
      if (bx < 0 || bx > W || by < 0 || by > H) {
        drawDirection(bx, by, Math.atan2(y - p.y, x - p.x), '#ff9eaa', '大魔王');
      }
    }
    if (state.cache) {
      const x = sx(state.cache.x), y = sy(state.cache.y);
      ctx.beginPath(); ctx.arc(x, y, 40, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = '#e89926'; ctx.stroke();
      sprite('exp_gold', x, y, 52); text('+20', x, y - 55, 23, '#fff2a0');
    }
    for (const g of run.state.gems) { const G = GEM[g.kind]; sprite(G.img, sx(g.x), sy(g.y) + Math.sin(run.state.t * 5 + g.x) * 2, G.h); }
    const heart = run.state.heart;
    if (heart) heartShape(sx(heart.x), sy(heart.y) + Math.sin(run.state.t * 5) * 3, 1.2);
    for (const r of run.state.rings) { // shockwaves and blasts: pale, so enemies stay readable
      ctx.beginPath(); ctx.arc(sx(r.x), sy(r.y), r.r, 0, 7);
      if (r.blast) { ctx.fillStyle = `rgba(255,200,225,${r.fade * 1.6})`; ctx.fill(); }
      else {
        const opacity = 0.65 * (1 - r.r / r.max) + 0.15;
        ctx.lineWidth = 14; ctx.strokeStyle = meta.waveEffect ? `rgba(33,160,120,${opacity})` : `rgba(255,170,220,${opacity})`; ctx.stroke();
        ctx.lineWidth = 4; ctx.strokeStyle = meta.waveEffect ? '#b7ffe0' : 'rgba(255,255,255,0.7)'; ctx.stroke();
      }
    }
    // Keep the boss's long warning lane even when its sprite is outside the view.
    const list = state.enemies.filter(e => e.kind === 'boss' || inView(sx(e.x), sy(e.y), e.h)).sort((a, b) => a.y - b.y);
    for (const e of list) {
      const k = KINDS[e.kind], squash = 1 + Math.sin(e.wob) * 0.06;
      if (e.kind === 'boss' && e.ai.mode === 'wind') { // the charge is telegraphed with a lane
        ctx.save(); ctx.translate(sx(e.x), sy(e.y)); ctx.rotate(Math.atan2(e.ai.dy, e.ai.dx));
        ctx.fillStyle = `rgba(255,60,90,${0.18 + 0.25 * Math.sin(run.state.t * 30) ** 2})`; ctx.fillRect(0, -e.r, 560, e.r * 2); ctx.restore();
      }
      if (redesign && e.kind === 'boss' && e.ai.mode === 'rest') text('可反击', sx(e.x), sy(e.y) - 135, 28, '#fff6af');
      ctx.fillStyle = 'rgba(40,80,50,0.22)'; ctx.beginPath(); ctx.ellipse(sx(e.x), sy(e.y) + e.h * 0.42, e.r * 0.9, e.r * 0.3, 0, 0, 7); ctx.fill();
      if (e.elite) { ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y), e.r + 10, 0, 7); ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,210,60,${0.5 + 0.4 * Math.sin(run.state.t * 8)})`; ctx.stroke(); }
      sprite(k.img, sx(e.x), sy(e.y), e.h, e.face, e.flash > 0, 1 / squash, squash);
    }
    for (const s of run.state.slashes) { // claw marks: three pale-blue streaks
      ctx.save(); ctx.translate(sx(s.x), sy(s.y)); ctx.rotate(s.a); ctx.globalAlpha = Math.min(1, s.life / 0.12); ctx.lineCap = 'round';
      if (s.fan) {
        ctx.fillStyle = meta.clawEffect ? 'rgba(174,43,115,0.48)' : 'rgba(150,228,255,0.42)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, s.len, -0.59, 0.59); ctx.closePath(); ctx.fill();
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.arc(0, 0, s.len - i * 26, -0.59, 0.59); ctx.lineWidth = 7;
          ctx.strokeStyle = meta.clawEffect ? '#ffbde0' : 'rgba(220,250,255,0.95)'; ctx.stroke();
        }
      } else for (let i = -1; i <= 1; i++) { ctx.strokeStyle = 'rgba(58,36,24,0.55)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(20, i * 20); ctx.lineTo(s.len, i * 20 + i * 6); ctx.stroke(); ctx.strokeStyle = 'rgba(190,245,255,0.95)'; ctx.lineWidth = 6; ctx.stroke(); }
      ctx.restore();
    }
    if (state.clawWind) {
      const a = state.clawWind.angle;
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 114, a - 0.59, a + 0.59);
      ctx.lineWidth = 5; ctx.strokeStyle = '#d9f7ff'; ctx.stroke();
    }
    for (const b of run.state.bombs) {
      if (redesign) { ctx.beginPath(); ctx.arc(sx(b.tx), sy(b.ty), b.r, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = '#b86ca0'; ctx.stroke(); }
      const k = b.t / b.dur, x = b.x0 + (b.tx - b.x0) * k, y = b.y0 + (b.ty - b.y0) * k - Math.sin(k * Math.PI) * 140;
      yarnShape(sx(x), sy(y), 16, b.t * 8);
    }
    for (const s of state.shots) {
      const x = sx(s.x), y = sy(s.y);
      const margin = s.size + (meta.effect ? tune.star_speed * 0.11 : 3);
      if (!inView(x, y, margin)) continue;
      if (meta.effect) crystalStar(x, y, s.size, s.rot, s.vx, s.vy);
      else starShape(x, y, s.size, s.rot, state.evolved ? '#fff3a6' : '#ffe25a', '#8a5a10', 2.5);
    }
    // The cat.
    const blink = p.iframe > 0 && Math.floor(run.state.t * 20) % 2 === 0;
    ctx.fillStyle = 'rgba(40,80,50,0.25)'; ctx.beginPath(); ctx.ellipse(sx(p.x), sy(p.y) + 34, 26, 9, 0, 0, 7); ctx.fill();
    if (!blink) { const bob = p.moving > 0.1 ? Math.abs(Math.sin(state.t * 14)) * 5 : Math.sin(state.t * 3) * 1.5; drawCat(sx(p.x), sy(p.y) - bob, 84, p.face); }
    for (const fish of fishPositions()) fishShape(sx(fish.x), sy(fish.y), redesign ? 1.35 : 1.15, fish.angle + Math.PI / 2);
    if (redesign && state.weapons.wave && state.timers.wave <= redesign.weapons.wave.warning) {
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 49, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = '#9a65bf'; ctx.stroke();
    }
    // HP under the cat.
    roundRect(sx(p.x) - 34, sy(p.y) + 46, 68, 10, 5, '#5a2a2a');
    roundRect(sx(p.x) - 34, sy(p.y) + 46, 68 * p.hp / p.maxHp, 10, 5, '#ff5a6e');
    let drawnParticles = 0;
    for (const q of state.parts) {
      const x = sx(q.x), y = sy(q.y);
      if (!inView(x, y, q.s)) continue;
      if (drawnParticles >= particleDrawLimit) break;
      drawnParticles++;
      ctx.save(); ctx.translate(x, y); ctx.rotate(q.rot); ctx.globalAlpha = Math.min(1, q.life / q.max * 1.5);
      ctx.fillStyle = q.c; ctx.beginPath(); roundedPath(-q.s / 2, -q.s / 4, q.s, q.s / 2, q.s / 4); ctx.fill();
      ctx.restore();
    }
    drawHud();
    if (joy && run.scene === 'play') {
      const radius = joystickRadius();
      drawJoystick(ctx, joy, radius, joystickInput(joy, radius, tune.joystick_deadzone, tune.joystick_curve));
    }
  }
  function drawForecast(forecast, sx, sy) {
    const safe = forecast.next.mode === 'gap';
    const angle = forecast.angle, x = sx(forecast.x + 175 * Math.cos(angle)), y = sy(forecast.y + 175 * Math.sin(angle));
    const label = safe ? '缺口' : forecast.next.mode === 'cache' ? '大颗糖' : '怪潮方向';
    drawDirection(x, y, angle, safe ? '#68ddac' : '#ffcb71', label);
  }
  function drawDirection(x, y, angle, color, label) {
    x = Math.min(W - 70, Math.max(70, x));
    y = Math.min(H - 95, Math.max(145, y));
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(35, 0); ctx.lineTo(2, -21); ctx.lineTo(3, -10); ctx.lineTo(-25, -10);
    ctx.lineTo(-25, 10); ctx.lineTo(3, 10); ctx.lineTo(2, 21); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#47312a'; ctx.stroke(); ctx.restore();
    text(label, x, y + 39, 24, '#fff');
  }
  function drawCat(x, y, height, face = 1) {
    sprite('hero', x, y, height, face);
    if (!meta.skin && !meta.hat) return;
    ctx.save(); ctx.translate(x + height * 0.055 * face, y + height * 0.11); ctx.scale(height / 84 * face, height / 84);
    if (meta.skin === 1) {
      roundRect(-12, -6, 26, 9, 3, '#75ddbc', '#245d54', 2);
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(18, 11); ctx.lineTo(7, 14); ctx.closePath();
      ctx.fillStyle = '#55c4a5'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#245d54'; ctx.stroke();
    } else if (meta.skin === 2) {
      ctx.beginPath(); ctx.moveTo(-12, -5); ctx.quadraticCurveTo(0, 0, 13, -5); ctx.lineTo(17, 23);
      ctx.quadraticCurveTo(0, 30, -15, 23); ctx.closePath(); ctx.fillStyle = '#e5759a'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#813154'; ctx.stroke();
      roundRect(0, 2, 2.8, 21, 1.4, '#ffd3ab');
      roundRect(-10, 12, 6, 5, 2, '#ffc2d3', '#ac5274', 1);
    }
    if (meta.hat) {
      roundRect(-13, -51, 26, 15, 5, '#82553e', '#442820', 2.5);
      roundRect(-13, -43, 26, 5, 2, '#ecbb6c');
      roundRect(-20, -40, 40, 7, 3.5, '#9c6c4c', '#442820', 2.5);
    }
    ctx.restore();
  }
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const meteorWait = () => Math.max(0, run.state.meteorAt - run.state.t);
  function drawHud() {
    const p = run.state.player;
    roundRect(0, 0, W, 18, 0, 'rgba(30,40,60,0.6)');
    roundRect(0, 0, W * Math.min(1, p.xp / p.need), 18, 0, '#5ab8ff');
    text(`Lv ${p.lvl}`, 22, 52, 34, '#fff', 'left');
    if (!run.state.bossSpawned) { text('距离大魔王', W / 2, 46, 22, '#fff'); text(mmss(Math.max(0, bossArrival() - run.state.t)), W / 2, 80, 42, '#fff'); }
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
    let ix = 30;
    for (const id of WEAPON_IDS) {
      const level = run.state.weapons[id];
      if (!level) continue;
      const meteor = id === 'star' && run.state.evolved;
      const evolved = meteor || (id === 'claw' && run.state.clawEvolved);
      roundRect(ix - 22, H - 78, 44, 44, 10, 'rgba(255,255,255,0.75)', '#3a2418', 3);
      WEAPONS[id].icon(ix, H - 56, 0.75);
      text(evolved ? '进' : `${level}`, ix + 16, H - 38, 18, '#fff');
      if (redesign && meteor) {
        const left = meteorWait(), fill = 1 - Math.min(1, left / redesign.weapons.star.meteorCooldown);
        roundRect(ix - 21, H - 25, 42, 7, 3, '#47354e');
        if (fill > 0) roundRect(ix - 21, H - 25, 42 * fill, 7, 3, left ? '#d798ee' : '#ffde69');
      }
      ix += 54;
    }
    if (run.state.banner.t > 0) { ctx.globalAlpha = Math.min(1, run.state.banner.t); text(run.state.banner.text, W / 2, 210, redesign ? 30 : 38, '#fff6c2'); ctx.globalAlpha = 1; }
  }
  function hudButtons(t) {
    if (inRect(t, W - 124, 26, 54, 54)) { run.scene = run.scene === 'pause' ? 'play' : 'pause'; return true; }
    if (inRect(t, W - 68, 26, 54, 54)) { setMuted(!muted); playEffect('start'); return true; }
    return false;
  }

  // ---- Shared screens --------------------------------------------------------------------------
  function dim(a = 0.55) { ctx.fillStyle = `rgba(20,30,25,${a})`; ctx.fillRect(0, 0, W, H); }
  function button(x, y, w, h, label, fill = '#ffcf4a', size = 36) { roundRect(x, y + 6, w, h, 22, '#b07a16'); roundRect(x, y, w, h, 22, fill, '#3a2418', 4); text(label, x + w / 2, y + h / 2, size, '#fff'); }
  const TITLE_SETTINGS = { x: W - 152, y: 70, w: 112, h: 56 };
  const TITLE_GUIDE = { x: 40, y: 144, w: 112, h: 56 };
  const TITLE_SHOP = { x: 169, y: 144, w: 218, h: 56 };
  const WARDROBE = { x: W - 152, y: 144, w: 112, h: 56 };
  const OUTFIT_TAB_Y = 516;
  const OUTFIT_ROW = { x: 105, y: 610, w: 510, h: 78, gap: 92 };
  const outfits = redesign && [...redesign.cosmetics.skins, redesign.cosmetics.hat];
  let outfitsTab = 0;
  const SIDEBAR_BUTTON = { x: 40, y: 70, w: 180, h: 56 };
  const SIDEBAR_REWARD = 20;
  const showSidebar = () => sidebar && sidebar.available && !meta.sidebarRewardClaimed;
  const PAUSE_SETTINGS = { x: 235, y: 800, w: 250, h: 76 };
  const PAUSE_GUIDE = { x: 235, y: 902, w: 250, h: 76 };
  const SENSITIVITY = { x: 80, y: 598, buttonWidth: 104, gap: 10, h: 88 };
  let settingsFrom = 'title';
  function openSettings(from) { settingsFrom = from; run.scene = 'settings'; }
  const GUIDE_TABS = ['单项技能', '组合进化', '永久强化'];
  const GUIDE_CLOSE = { x: 220, y: 1090, w: 280, h: 76 };
  const STAT_ROW_Y = 393, STAT_ROW_GAP = 168;
  let guideFrom = 'title', guideTab = 0;
  function openGuide(from, tab = guideTab) { guideFrom = from; guideTab = tab; run.scene = 'guide'; }
  function guideTabRect(index) { return { x: 65 + index * 199, y: 230, w: 192, h: 65 }; }
  function statBuyRect(index) { return { x: 465, y: STAT_ROW_Y + index * STAT_ROW_GAP + 70, w: 167, h: 58 }; }
  const SKILL_TIPS = {
    star: '自动朝敌人发射星弹，拉开距离持续打。',
    fish: '鱼干绕着猫转，擦过近身怪时击退。',
    claw: '优先扫前方近怪，靠近怪群边缘开路。',
    yarn: '炸弹瞄向密集怪群，先标出落点再爆炸。',
    wave: '定期从脚下震开小怪，被夹击时好用。',
    boots: '让猫走位更快，为星弹进化提供条件。',
  };
  const displayStat = value => Number(value.toFixed(1)).toString();
  function statPreview(item) {
    const { key, unit } = item;
    return `${displayStat(baseStat(key))} → ${displayStat(baseStat(key, meta[key] + 1))} ${unit}`;
  }

  function drawSkillGuide() {
    Object.entries(SKILL_TIPS).forEach(([id, tip], index) => {
      const y = 335 + 115 * index, { name, icon } = WEAPONS[id], level = run.state.weapons[id];
      roundRect(64, y, 592, 102, 19, '#fffdfa', '#ceb8a0', 2);
      icon(110, y + 51, 0.87);
      text(name, 163, y + 30, 28, '#56382d', 'left', null);
      text(tip, 163, y + 71, 21, '#6b4a3a', 'left', null);
      if (guideFrom === 'pause') text(level ? `本局 Lv ${level}` : '本局未装备', 634, y + 28, 20, '#487565', 'right', null);
    });
  }

  function drawComboGuide() {
    const weapons = run.state.weapons, rules = redesign.weapons;
    const remaining = meteorWait();
    const meteorStatus = remaining > 0 ? `本局已进化 · ${remaining.toFixed(1)} 秒后就绪` : '流星雨已就绪，有目标时自动释放';
    const combos = [
      { name: '流星雨', need: `星星弹幕 Lv ${rules.star.evolutionLevel} ＋ 加速靴`, tip: `约每 ${rules.star.meteorCooldown} 秒就绪，有目标时喷出六向星弹。`,
        status: run.state.evolved ? meteorStatus : weapons.star >= rules.star.evolutionLevel && weapons.boots ? '条件已达成，留意下次选卡' : `本局星弹 Lv ${weapons.star} · ${weapons.boots ? '已有加速靴' : '缺加速靴'}` },
      { name: '交叉猫爪', need: `穿透猫爪 Lv ${rules.claw.evolutionLevel} ＋ 环绕鱼干`, tip: '先向前扫开，再向后追加一道猫爪。',
        status: run.state.clawEvolved ? '本局已进化' : weapons.claw >= rules.claw.evolutionLevel && weapons.fish ? '条件已达成，留意下次选卡' : `本局猫爪 Lv ${weapons.claw || 0} · ${weapons.fish ? '已有鱼干' : '缺环绕鱼干'}` },
      { name: '范围清群', need: '毛线球炸弹 ＋ 冲击波', tip: '炸弹清聚集的怪，冲击波推开贴身怪。', status: '拿到两把武器即可配合使用' },
    ];
    text('前两套达到条件后，在升级时选进化卡。', W / 2, 336, 24, '#624439', 'center', null);
    combos.forEach(({ name, need, tip, status }, index) => {
      const y = 378 + index * 200;
      roundRect(64, y, 592, 179, 19, '#fffdfa', '#ceb8a0', 2);
      text(name, 88, y + 32, 32, '#56382d', 'left', null);
      text(need, 88, y + 77, 27, '#396d5d', 'left', null);
      text(tip, 88, y + 118, 23, '#6b4a3a', 'left', null);
      if (guideFrom === 'pause' || index === 2) text(status, 88, y + 150, 20, '#487565', 'left', null);
    });
  }

  function drawStatGuide() {
    const inShop = guideFrom === 'title';
    text(inShop ? '花金币升级，下一局起生效。' : '可在标题页或结算时花金币升级。', W / 2, 348, 25, '#624439', 'center', null);
    SHOP.forEach((item, index) => {
      const y = STAT_ROW_Y + index * STAT_ROW_GAP, cost = shopCost(item.key);
      roundRect(64, y, 592, 148, 19, '#fffdfa', '#ceb8a0', 2);
      text(item.statName, 88, y + 40, 30, '#56382d', 'left', null);
      text(`Lv ${meta[item.key]}`, 627, y + 40, 24, '#487565', 'right', null);
      text(statPreview(item), 88, y + 98, 27, '#396d5d', 'left', null);
      if (inShop) {
        const { x, y: buyY, w, h } = statBuyRect(index), affordable = meta.gold >= cost;
        button(x, buyY, w, h, `${cost} 金币`, affordable ? '#e7aa2b' : '#a29b90', 23);
      } else text(`${cost} 金币`, 627, y + 98, 25, '#82572c', 'right', null);
    });
    text(`当前金币 ${meta.gold} · 箭头左侧为当前基础值`, W / 2, 948, 23, '#624439', 'center', null);
  }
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
    if (redesign) {
      const mostUsed = Object.keys(s.damage).sort((a, b) => s.damage[b] - s.damage[a])[0];
      if (mostUsed) text(`本局主力 · ${WEAPONS[mostUsed].name}`, W / 2, 435, 24, '#fff6af');
    }
    text('永久强化（每局都生效）', W / 2, 470, 28, '#e6fff0');
    SHOP.forEach((it, i) => {
      const y = 510 + i * 130, cost = shopCost(it.key), ok = meta.gold >= cost;
      roundRect(70, y, 580, 110, 20, ok ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.55)', '#3a2418', 4);
      text(`${i + 1}. ${it.name}  Lv${meta[it.key]}`, 100, y + 36, 30, '#3a2418', 'left', null);
      text(redesign ? `${it.statName}  ${statPreview(it)}` : it.desc(), 100, y + 76, 24, '#6b4a3a', 'left', null);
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
        if (redesign && inRect(t, TITLE_GUIDE.x, TITLE_GUIDE.y, TITLE_GUIDE.w, TITLE_GUIDE.h)) { openGuide('title'); return; }
        if (redesign && inRect(t, TITLE_SHOP.x, TITLE_SHOP.y, TITLE_SHOP.w, TITLE_SHOP.h)) { openGuide('title', 2); return; }
        if (redesign && inRect(t, WARDROBE.x, WARDROBE.y, WARDROBE.w, WARDROBE.h)) { run.scene = 'wardrobe'; return; }
        const entry = SIDEBAR_BUTTON;
        if (showSidebar() && inRect(t, entry.x, entry.y, entry.w, entry.h)) { run.scene = 'sidebar'; return; }
        if (pressed('ArrowLeft') || inRect(t, 60, 1000, 110, 70)) return pick(-1);
        if (pressed('ArrowRight') || inRect(t, 550, 1000, 110, 70)) return pick(1);
        if ((pendingAssets === 0 || !showAssetStatus) && (pressed('Enter') || pressed('Space') || inRect(t, 170, 1090, 380, 104))) {
          reset(); run.scene = 'play'; playEffect('start');
        }
      },
      draw() {
        drawGround(run.state.t * 30, run.state.t * 20); dim(0.25);
        const settings = TITLE_SETTINGS;
        button(settings.x, settings.y, settings.w, settings.h, '设置', '#81917f', 24);
        if (redesign) {
          button(WARDROBE.x, WARDROBE.y, WARDROBE.w, WARDROBE.h, '装扮', '#8b7cad', 24);
          button(TITLE_GUIDE.x, TITLE_GUIDE.y, TITLE_GUIDE.w, TITLE_GUIDE.h, '玩法', '#4b907d', 24);
          button(TITLE_SHOP.x, TITLE_SHOP.y, TITLE_SHOP.w, TITLE_SHOP.h, `强化 · ${meta.gold} 金币`, '#aa733e', 22);
        }
        const entry = SIDEBAR_BUTTON;
        if (showSidebar()) button(entry.x, entry.y, entry.w, entry.h, '侧边栏奖励', '#81917f', 24);
        text(gameTitle, W / 2, redesign ? 270 : 250, 92, '#ffe25a');
        text('Meow Rush', W / 2, redesign ? 350 : 340, 34, '#fff');
        if (redesign) drawCat(W / 2, 560, 260);
        else sprite('hero', W / 2, 560, 260, 1, false, 1, 1 + Math.sin(clock.now() * 3) * 0.02);
        ['enemy_jelly', 'enemy_lollipop', 'enemy_mint'].forEach((n, i) => sprite(n, 150 + i * 210, 790, 80));
        CONTROLS.forEach((c, i) => text(c, W / 2, 860 + i * 34, 22, '#fff'));
        text('第 ' + (meta.cur + 1) + ' 关 · ' + chapterAt(meta.cur).name, W / 2, 1035, 32, '#fff6c2');
        if (redesign && meta.cur < meta.completed) text('已通关', W / 2, 1075, 20, '#ccffe1');
        const can = d => meta.cur + d >= 0 && meta.cur + d <= meta.unlocked;
        text('‹', 115, 1032, 64, can(-1) ? '#fff' : 'rgba(255,255,255,0.25)', 'center', can(-1) ? '#3a2418' : null);
        text('›', 605, 1032, 64, can(1) ? '#fff' : 'rgba(255,255,255,0.25)', 'center', can(1) ? '#3a2418' : null);
        const loading = showAssetStatus && pendingAssets > 0;
        button(170, 1090, 380, 104, loading ? '素材加载中' : '点击开始', loading ? '#a58b79' : '#ff7aa8', 42);
        const progress = campaignOnly ? `${meta.unlocked + 1} / ${CHAPTERS.length}` : `${meta.unlocked + 1}`;
        const footer = redesign ? `已解锁 ${progress} 关` : `金币 ${meta.gold} · 已解锁 ${progress} 关`;
        text(footer, W / 2, 1240, 24, '#e6fff0');
        if (showAssetStatus) {
          const loaded = SPRITE_NAMES.length - pendingAssets - failedAssets;
          const detail = failedAssets ? ' · 加载失败 ' + failedAssets : '';
          text('素材 ' + loaded + '/' + SPRITE_NAMES.length + detail, W / 2, 975, 24, failedAssets ? '#ffd1e3' : '#e6fff0');
        }
      },
    },
    wardrobe: {
      update() {
        const tap = takeTap();
        if (pressed('Escape') || inRect(tap, 220, 1054, 280, 76)) { run.scene = 'title'; return; }
        if (inRect(tap, 105, OUTFIT_TAB_Y, 246, 62)) { outfitsTab = 0; return; }
        if (inRect(tap, 369, OUTFIT_TAB_Y, 246, 62)) { outfitsTab = 1; return; }
        const choices = outfitsTab ? redesign.cosmetics.effects : outfits;
        choices.forEach(({ key, chapter }, index) => {
          const { x, y, w, h, gap } = OUTFIT_ROW;
          if (chapter > meta.completed || !inRect(tap, x, y + index * gap, w, h)) return;
          if (key) meta[key] = meta[key] ? 0 : 1;
          else meta.skin = index;
          saveMeta();
        });
      },
      draw() {
        scenes.title.draw(); dim(0.65);
        roundRect(53, 230, 614, 950, 30, '#fff7e5', '#56382d');
        text('橘猫装扮', W / 2, 296, 47, '#56382d', 'center', null);
        if (outfitsTab) {
          if (meta.effect) crystalStar(178, 404, 24, 0.16, tune.star_speed, 0);
          else starShape(178, 404, 24, 0.16, '#ffe25a');
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath(); ctx.moveTo(339 + i * 15, 428); ctx.quadraticCurveTo(357 + i * 15, 405, 359 + i * 15, 380);
            ctx.strokeStyle = meta.clawEffect ? '#b13c79' : '#67a5c8'; ctx.lineWidth = 7; ctx.stroke();
          }
          for (const radius of [13, 26]) {
            ctx.beginPath(); ctx.arc(540, 404, radius, 0, 7); ctx.strokeStyle = meta.waveEffect ? '#22896a' : '#d885ae';
            ctx.lineWidth = 5; ctx.stroke();
          }
          ['星弹', '猫爪', '冲击波'].forEach((name, i) => text(name, 178 + i * 181, 473, 24, '#624439', 'center', null));
        } else drawCat(W / 2, 417, 148);
        button(105, OUTFIT_TAB_Y, 246, 62, '外观', outfitsTab ? '#8f9c86' : '#4aa990', 29);
        button(369, OUTFIT_TAB_Y, 246, 62, '攻击特效', outfitsTab ? '#aa73bd' : '#8f9c86', 29);
        const choices = outfitsTab ? redesign.cosmetics.effects : outfits;
        choices.forEach(({ key, chapter, name }, index) => {
          const { x, y, w, h, gap } = OUTFIT_ROW, rowY = y + index * gap;
          const active = key ? Boolean(meta[key]) : meta.skin === index;
          const locked = chapter > meta.completed;
          roundRect(x, rowY, w, h, 18, active ? '#d8f2e1' : '#fffdfa', '#8c6f5c', active ? 4 : 2);
          text(name, x + 22, rowY + h / 2, 29, '#56382d', 'left', null);
          const label = locked ? `首通第 ${chapter} 关解锁` : active ? (key ? '已装备 · 可关闭' : '已装备') : '点按装备';
          text(label, x + w - 18, rowY + h / 2, 22, locked ? '#786b63' : '#326653', 'right', null);
        });
        if (!outfitsTab) text('服装单选，帽子可单独搭配', W / 2, 1003, 23, '#624439', 'center', null);
        button(220, 1054, 280, 76, '返回选关', '#81917f', 30);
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
        if (redesign && inRect(t, PAUSE_GUIDE.x, PAUSE_GUIDE.y, PAUSE_GUIDE.w, PAUSE_GUIDE.h)) { openGuide('pause'); return; }
        if (pressed('KeyP') || pressed('Escape') || (t && !hudButtons(t))) run.scene = 'play';
      },
      draw() {
        scenes.play.draw(); dim(0.5);
        text('暂停中', W / 2, H / 2 - 30, 64, '#fff');
        text(redesign ? '点击空白处继续' : '点击屏幕继续', W / 2, H / 2 + 50, 30, '#e6fff0');
        const settings = PAUSE_SETTINGS;
        button(settings.x, settings.y, settings.w, settings.h, '设置', '#8fc7ff', 34);
        if (redesign) button(PAUSE_GUIDE.x, PAUSE_GUIDE.y, PAUSE_GUIDE.w, PAUSE_GUIDE.h, '玩法', '#4b907d', 34);
      },
    },
    guide: {
      update() {
        const t = takeTap(), close = GUIDE_CLOSE;
        if (pressed('Escape') || inRect(t, close.x, close.y, close.w, close.h)) { run.scene = guideFrom; return; }
        GUIDE_TABS.forEach((_, index) => {
          const { x, y, w, h } = guideTabRect(index);
          if (inRect(t, x, y, w, h)) guideTab = index;
        });
        if (guideTab === 2 && guideFrom === 'title') {
          SHOP.forEach(({ key }, index) => {
            const { x, y, w, h } = statBuyRect(index);
            if (inRect(t, x, y, w, h) && meta.gold >= shopCost(key)) buy(key);
          });
        }
      },
      draw() {
        if (guideFrom === 'pause') drawPlay();
        else scenes.title.draw();
        dim(0.68);
        roundRect(44, 114, 632, 1080, 29, '#fff7e7', '#56382d');
        text('玩法', W / 2, 173, 48, '#56382d', 'center', null);
        GUIDE_TABS.forEach((label, index) => {
          const { x, y, w, h } = guideTabRect(index);
          button(x, y, w, h, label, guideTab === index ? '#458a75' : '#8d9a87', 28);
        });
        if (guideTab === 0) drawSkillGuide();
        else if (guideTab === 1) drawComboGuide();
        else drawStatGuide();
        const close = GUIDE_CLOSE;
        button(close.x, close.y, close.w, close.h, guideFrom === 'pause' ? '返回暂停' : '返回选关', '#81917f', 30);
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
  function tick(draw = true, maxSteps = Infinity) {
    if (suspended) return;
    const now = clock.now();
    acc += Math.max(0, Math.min(now - last, 0.25));
    last = now;
    let steps = 0;
    while (acc >= STEP && steps < maxSteps) { step(); acc -= STEP; steps++; }
    if (acc >= STEP) acc %= STEP;
    if (draw) drawFrame();
  }
  function drawFrame() {
    present(() => scenes[run.scene].draw());
  }
  function suspend() {
    suspended = true;
    clearInput();
    soundPlayer?.stop();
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
    setParticleDrawLimit(limit) { particleDrawLimit = limit; },
    syncVolume() { setMuted(muted); },
    pointerStart, pointerMove, pointerEnd, clearInput, tick, drawFrame, suspend, resume,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createMeowGame;
