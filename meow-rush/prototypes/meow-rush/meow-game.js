'use strict';

function createMeowGame({
  CONFIG, CHAPTERS, field, createRun, ctx, createCanvas, createImage, createAudioContext, storage, clock,
  present = draw => draw(), spriteSource = name => 'assets/' + name + '.png', usePatterns = true,
  campaignOnly = false, touchOnly = false, showAssetStatus = false, fixedSeed, initialScene,
  gameTitle = '喵喵冲冲冲', sidebar, redesign, soundPlayer, rewardedAds, viewport, desktop = false,
}) {
  const { W, H, SPRITE_NAMES, paintGround, joystickInput, drawJoystick } = field;
  const view = viewport || { left: 0, top: 0, right: W, bottom: H, safeTop: 0, safeBottom: H };
  const run = createRun({
    CONFIG, CHAPTERS, W, H, viewport: view, storage, tone, playEffect: soundPlayer && playEffect, redesign, campaignOnly, fixedSeed, initialScene,
    rewardedAdReady: rewardedAds && (() => rewardedAds.ready),
  });
  const { tune, meta, KINDS, GEM, SHOP, events, reset, chapterAt, pickCard, baseStat, shopCost, buy, updateMeta, fishPositions, bossArrival, bootsBonus } = run;
  const homeGround = (CHAPTERS.find(chapter => chapter.id === 'mint-meadow') ?? CHAPTERS[0]).ground;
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
    return x >= view.left - halfWidth && x <= view.right + halfWidth && y >= view.top - halfHeight && y <= view.bottom + halfHeight;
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
  function drawGround(camX, camY, pal = chapterAt(run.state.chapter).ground) {
    let ground = groundTiles.get(pal);
    if (!ground) {
      const tile = paintGround(createCanvas(), pal);
      ground = { tile, pattern: usePatterns && ctx.createPattern(tile, 'repeat') };
      groundTiles.set(pal, ground);
    }
    const size = ground.tile.width;
    const ox = view.left - (((view.left + camX) % size) + size) % size;
    const oy = view.top - (((view.top + camY) % size) + size) % size;
    if (ground.pattern) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = ground.pattern;
      ctx.fillRect(0, 0, view.right - ox, view.bottom - oy);
      ctx.restore();
    } else {
      for (let y = oy; y < view.bottom; y += size) {
        for (let x = ox; x < view.right; x += size) ctx.drawImage(ground.tile, x, y);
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
  let cardPress = null, cardRelease = -1, cardLock = 0;
  let adBusy = false, adNotice;

  function pointerStart(id, point) {
    if (adBusy) return false;
    const playing = run.scene === 'play' || run.scene === 'pause';
    const top = playing ? view.safeTop : 0, bottom = playing ? view.safeBottom : H;
    if (pointerId !== null || !inRect(point, view.left, top, view.right - view.left, bottom - top)) return false;
    pointerId = id;
    startAudio();
    if (run.saveStatus) { tap = point; return true; }
    if (redesign && run.scene === 'levelup') {
      const index = cardLock <= 0 ? cardActionAt(point) : -1;
      if (index >= 0 && cardRelease < 0) cardPress = { index, point };
      return true;
    }
    tap = point;
    if (run.scene === 'play' && !(point.x > W - 130 && point.y < view.safeTop + 120)) {
      joy = { ax: point.x, ay: point.y, x: point.x, y: point.y };
    }
    return true;
  }
  function pointerMove(id, point) {
    if (id === pointerId && cardPress &&
      (cardActionAt(point) !== cardPress.index || Math.hypot(point.x - cardPress.point.x, point.y - cardPress.point.y) > 28)) cardPress = null;
    if (joy && pointerId === id) {
      joy.x = point.x;
      joy.y = point.y;
    }
  }
  function pointerEnd(id, point) {
    if (pointerId === id) {
      if (point && cardPress && run.scene === 'levelup' && cardActionAt(point) === cardPress.index
        && Math.hypot(point.x - cardPress.point.x, point.y - cardPress.point.y) <= 28) cardRelease = cardPress.index;
      cardPress = null;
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
    cardPress = null;
    cardRelease = -1;
    if (run.scene === 'levelup') cardLock = 0.22;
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

  let audio = null, audioUnavailable = !createAudioContext;
  let suspended = false;
  const volumeScales = [0.35, 0.65, 1];
  function playEffect(name) {
    if (soundPlayer && !meta.muted && !suspended) soundPlayer.play(name);
  }
  function startAudio() {
    if (audioUnavailable || suspended || soundPlayer) return;
    try {
      if (!audio) {
        const ac = createAudioContext();
        if (!ac) { audioUnavailable = true; return; }
        const out = ac.createGain();
        out.connect(ac.destination);
        audio = { ac, out };
        syncVolume();
      }
      if (audio.ac.state === 'suspended' && audio.ac.resume) Promise.resolve(audio.ac.resume()).catch(() => {});
    } catch (err) {
      audioUnavailable = true;
      console.warn('音效初始化失败', err);
    }
  }
  function setMuted(value) {
    updateMeta(progress => { progress.muted = Number(value); }, syncVolume);
  }
  function syncVolume() {
    if (meta.muted) soundPlayer?.stop();
    const level = meta.muted || adBusy ? 0 : volumeScales[meta.sfxLevel - 1];
    soundPlayer?.setVolume?.(level);
    if (audio) audio.out.gain.value = level * tune.volume;
  }
  function tone(freq, dur, type = 'square', vol = 0.3, delay = 0) {
    if (!audio || audioUnavailable || meta.muted || suspended) return;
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
    if (id === 'tide' && !run.state.trial) {
      return { name: '引潮鱼群', lv: '联动', desc: `冲击波把小怪拉向鱼圈\n每波追加最多 ${redesign.campaignTide.maxHits} 次鱼干伤害`,
        icon: (x, y) => WEAPONS.fish.icon(x, y, 1.3), special: true };
    }
    const trialCard = run.state.trial && redesign.trial.cards[id];
    if (trialCard) {
      const rank = run.state.trialPowers[id] || 0;
      const bonus = level => (100 * run.focusBonus(level)).toFixed(1);
      const lines = trialCard.type === '专精' ? [trialCard.lines[0], `专精加成 ${bonus(rank)}% → ${bonus(rank + 1)}%`] : trialCard.lines;
      return { name: trialCard.name, lv: trialCard.type, desc: lines.join('\n'), icon: (x, y) => WEAPONS[trialCard.weapon].icon(x, y, 1.3), special: true };
    }
    if (id === 'meteor') return { name: '流星雨（进化）', lv: '进化！', desc: redesign ? '附近有怪时释放六向穿透星弹\n平时保留定向射击' : '星弹随橘猫移动，向四周散开\n更痛，还能穿透', icon: (x, y) => { starShape(x - 10, y - 6, 16, 0.3, '#ffe25a'); starShape(x + 14, y + 10, 11, 0.8, '#fff3a6'); } };
    if (id === 'claw-burst') return { name: '交叉猫爪（进化）', lv: '进化', desc: '第二爪优先扫身后的另一群怪\n穿过怪群时能顾到身后', icon: (x, y) => clawIcon(x, y, 1.3) };
    if (id === 'chain-burst') return { name: '震荡引爆', lv: '联动', desc: '冲击波扫过毛线球的落点\n立即引爆，伤害照常结算', icon: (x, y) => WEAPONS.yarn.icon(x, y, 1.3) };
    if (id === 'frost-claw') return { name: '冰霜猫爪', lv: '联动', desc: '爪击让小怪短暂减速\n同一目标减速有间隔', icon: (x, y) => clawIcon(x, y, 1.3) };
    if (id === 'save-pick') return { name: '留糖待选', lv: '战术', desc: '跳过这次升级奖励\n下次经验升级可以选两张', icon: (x, y) => sprite('exp_purple', x, y, 56) };
    if (id === 'mastery-damage') {
      const now = run.state.masteryDamage;
      const bonus = level => (100 * run.trialDamageBonus(level)).toFixed(1);
      return { name: '火力加码', lv: '试炼强化', desc: `本局伤害加成 ${bonus(now)}% → ${bonus(now + 1)}%`, icon: (x, y) => WEAPONS.star.icon(x, y, 1.3) };
    }
    if (id === 'mastery-rate') return { name: '疾攻加码', lv: '试炼强化', desc: `本局武器冷却走时再加 ${Math.round(redesign.trial.masteryRate * 100)}%`, icon: (x, y) => WEAPONS.wave.icon(x, y, 1.3) };
    if (id === 'restock') return { name: '爱心补给', lv: '+30', desc: '恢复最多 30 点生命', icon: (x, y) => heartShape(x, y, 1.2) };
    if (id === 'gold') return { name: '金币袋', lv: '+10', desc: '本局结算多 10 金币', icon: (x, y) => starShape(x, y, 20, 0, '#ffc93c') };
    const l = (run.state.weapons[id] || 0) + 1, wpn = WEAPONS[id];
    return { name: wpn.name, lv: l === 1 ? (redesign ? '新技能' : '新！') : `Lv${l - 1} → ${l}`, desc: redesign ? revisedDescription(id, l) : wpn.desc(l), icon: (x, y) => wpn.icon(x, y, 1.3) };
  }
  function revisedDescription(id, level) {
    const desc = {
      star: ['远程追击单体', '提高伤害和射速', '增加散射星，提高射速', '提高伤害和射速\n搭配加速靴可进化', '提高伤害和射速'],
      fish: ['两条鱼干环绕护身\n碰到近怪会击退', '多一条鱼干，外圈扩大', '多一条鱼干，外圈扩大', '多一条鱼干，伤害提高', '环绕伤害提高'],
      wave: ['定期向四周推开小怪', '更快扩出下一圈', '更大、更频繁', '更大、更频繁', '冷却缩短至约 1.3 秒'],
      claw: ['用扇形爪痕扫击近处怪群', '扫得更远，间隔缩短', '追加第二道扇形扫击', '扫击强化，搭配鱼干可进化', '扫得更远，间隔更短'],
      yarn: ['瞄准怪群，提前标出爆点', '爆炸更大，威力更强', '爆炸更大，威力更强', '附近有两群时分开投掷', '爆炸更大，间隔缩短'],
    };
    if (id === 'boots') return `移速再增加 ${Math.round(bootsBonus * 100)}%\n搭配四级以上星星可进化`;
    return desc[id][level - 1];
  }

  const CARD = { x: 50, w: 620, h: 210, y0: 380, gap: 240 };
  const REROLL = { x: 212, y: 1140, w: 296, h: 72 };
  const rerollAction = 6;
  const canPin = id => id !== 'meteor' && id !== 'claw-burst';
  function cardActionAt(point) {
    const canReroll = run.canReroll(), cards = run.state.cards;
    if (canReroll && inRect(point, REROLL.x, REROLL.y, REROLL.w, REROLL.h)) return rerollAction;
    for (let i = 0; i < cards.length; i++) {
      const y = CARD.y0 + i * CARD.gap;
      if (canReroll && canPin(cards[i]) && inRect(point, CARD.x + 26, y + 151, 130, 50)) return i + 3;
      if (inRect(point, CARD.x, y, CARD.w, CARD.h)) return i;
    }
    return -1;
  }

  // ---- Drawing play --------------------------------------------------------------------------
  function camera() {
    const p = run.state.player, sh = run.state.shake * 14;
    return { x: p.x - W / 2 + Math.sin(run.state.t * 92) * sh / 2, y: p.y - H * 0.52 + Math.cos(run.state.t * 77) * sh / 2 };
  }
  function drawPlay() {
    const state = run.state, p = state.player, cam = camera(), sx = x => x - cam.x, sy = y => y - cam.y;
    drawGround(cam.x, cam.y);
    if (state.forecast) drawForecast(state.forecast, sx, sy);
    if (state.trial && state.trialBossPending > 0 && state.t < state.trialEntryAt) {
      for (const angle of state.trialEntryAngles) {
        drawDirection(sx(p.x + Math.cos(angle) * 245), sy(p.y + Math.sin(angle) * 245), angle, '#ff9eaa', '进场');
      }
      const angle = state.trialEntryAngle, dx = Math.cos(angle), dy = Math.sin(angle);
      drawDirection(sx(p.x - dx * 195), sy(p.y - dy * 195), angle + Math.PI, '#83ecbc', '撤离方向');
    }
    if (state.bossAttacks.length) {
      const layers = Math.sqrt(Math.max(1, state.bossAttacks.length / 2));
      for (const attack of state.bossAttacks) drawBossAttack(attack, sx, sy, layers);
    }
    if (redesign && state.boss && !state.boss.dead) {
      const { x, y } = state.boss, bx = sx(x), by = sy(y);
      if (!inView(bx, by, 0)) {
        drawDirection(bx, by, Math.atan2(y - p.y, x - p.x), '#ff9eaa', '大魔王');
      }
    }
    if (state.cache) {
      const x = sx(state.cache.x), y = sy(state.cache.y);
      ctx.beginPath(); ctx.arc(x, y, 40, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = '#e89926'; ctx.stroke();
      sprite('exp_gold', x, y, 52); text('+20', x, y - 55, 23, '#fff2a0');
    }
    if (state.boostDrop) {
      const b = state.boostDrop, x = sx(b.x), y = sy(b.y);
      if (inView(x, y, 45)) {
        ctx.globalAlpha = Math.min(1, 0.45 + b.life / 3);
        starShape(x, y, 23, 0, '#73efff');
        text(`疾攻 ${Math.ceil(b.life)} 秒`, x, y - 42, 23, '#b7fbff');
        ctx.globalAlpha = 1;
      }
    }
    for (const g of run.state.gems) { const G = GEM[g.kind]; sprite(G.img, sx(g.x), sy(g.y) + Math.sin(run.state.t * 5 + g.x) * 2, G.h); }
    const heart = run.state.heart;
    if (heart) heartShape(sx(heart.x), sy(heart.y) + Math.sin(run.state.t * 5) * 3, 1.2);
    for (const r of run.state.rings) { // shockwaves and blasts: pale, so enemies stay readable
      const x = sx(r.x), y = sy(r.y);
      if (!inView(x, y, r.r + 16)) continue;
      ctx.beginPath(); ctx.arc(x, y, r.r, 0, 7);
      if (r.blast) { ctx.fillStyle = redesign ? `rgba(91,229,239,${r.fade * 1.8})` : `rgba(255,200,225,${r.fade * 1.6})`; ctx.fill(); }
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
        const opacity = 0.18 + 0.25 * Math.sin(run.state.t * 30) ** 2;
        const layers = state.trial ? Math.max(1, state.trialBossGroup.length / 4) : 1;
        const color = redesign && e.hp <= e.maxHp * 0.5 ? '255,100,45' : '255,60,90';
        ctx.fillStyle = `rgba(${color},${opacity / Math.sqrt(layers)})`; ctx.fillRect(0, -e.r, run.bossWarningLength(), e.r * 2); ctx.restore();
      }
      if (!inView(sx(e.x), sy(e.y), e.h)) continue;
      if (redesign && e.kind === 'boss' && e.ai.mode === 'rest') {
        text(state.trial ? '可反击' : '反击 · 伤害 +25%', sx(e.x), sy(e.y) - 135, 28, '#fff6af');
      }
      ctx.fillStyle = 'rgba(40,80,50,0.22)'; ctx.beginPath(); ctx.ellipse(sx(e.x), sy(e.y) + e.h * 0.42, e.r * 0.9, e.r * 0.3, 0, 0, 7); ctx.fill();
      if (e.elite) { ctx.beginPath(); ctx.arc(sx(e.x), sy(e.y), e.r + 10, 0, 7); ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,210,60,${0.5 + 0.4 * Math.sin(run.state.t * 8)})`; ctx.stroke(); }
      if (state.t < e.frostUntil) { ctx.beginPath(); ctx.ellipse(sx(e.x), sy(e.y) + e.h * 0.37, e.r, e.r * 0.38, 0, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = '#86ecff'; ctx.stroke(); }
      if (state.t < e.ai?.entryUntil) ctx.globalAlpha = 0.63;
      sprite(k.img, sx(e.x), sy(e.y), e.h, e.face, e.flash > 0, 1 / squash, squash);
      ctx.globalAlpha = 1;
      if (e.ai?.role === 'ranged' || e.ai?.role === 'melee') {
        const ranged = e.ai.role === 'ranged', x = sx(e.x), y = sy(e.y) + 65;
        roundRect(x - 31, y - 14, 62, 28, 8, ranged ? '#665197' : '#a34f3b', '#f9ede0', 2);
        text(ranged ? '远程' : '近战', x, y, 19, '#fff', 'center', null);
      }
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
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), state.clawWind.len, a - 0.59, a + 0.59);
      ctx.lineWidth = 5; ctx.strokeStyle = '#d9f7ff'; ctx.stroke();
    }
    for (const b of run.state.bombs) {
      const tx = sx(b.tx), ty = sy(b.ty);
      if (redesign && inView(tx, ty, b.r + 10)) {
        ctx.save(); ctx.beginPath(); ctx.arc(tx, ty, b.r, 0, 7);
        ctx.setLineDash?.([11, 8]); ctx.lineWidth = 5; ctx.strokeStyle = '#167889'; ctx.stroke(); ctx.restore();
        yarnShape(tx, ty, 11, 0);
      }
      const k = b.t / b.dur, x = b.x0 + (b.tx - b.x0) * k, y = b.y0 + (b.ty - b.y0) * k - Math.sin(k * Math.PI) * 140;
      if (inView(sx(x), sy(y), 30)) yarnShape(sx(x), sy(y), 16, b.t * 8);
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
    ctx.fillStyle = 'rgba(40,80,50,0.25)'; ctx.beginPath(); ctx.ellipse(sx(p.x), sy(p.y) + 34 * p.size, 26 * p.size, 9 * p.size, 0, 0, 7); ctx.fill();
    if (!blink) { const bob = p.moving > 0.1 ? Math.abs(Math.sin(state.t * 14)) * 5 : Math.sin(state.t * 3) * 1.5; drawCat(sx(p.x), sy(p.y) - bob, 84 * p.size, p.face); }
    if (state.trialPowers?.shield && state.t >= state.shieldAt) {
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 43 * p.size, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#91f0f0'; ctx.stroke();
    }
    for (const fish of fishPositions()) fishShape(sx(fish.x), sy(fish.y), (redesign ? 1.35 : 1.15) * Math.sqrt(p.size), fish.angle + Math.PI / 2);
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
    if (state.t < state.skyfallFlashUntil) {
      ctx.save(); ctx.globalAlpha = (state.skyfallFlashUntil - state.t) * 1.4;
      for (let i = 0; i < 9; i++) starShape(45 + i * 79, 150 + (i * 163) % 940, 20, i, '#fff2a7');
      ctx.restore();
    }
    drawHud();
    if (joy && run.scene === 'play') {
      const radius = joystickRadius();
      drawJoystick(ctx, joy, radius, joystickInput(joy, radius, tune.joystick_deadzone, tune.joystick_curve));
    }
  }
  function drawBossAttack(atk, sx, sy, layers) {
    const { spec } = atk, life = run.state.t - atk.fireAt;
    const warning = life < 0, x = sx(atk.x), y = sy(atk.y);
    ctx.save();
    ctx.globalAlpha = Math.max(0.56, 1 / layers);
    ctx.strokeStyle = '#b63659'; ctx.lineWidth = 4;
    ctx.fillStyle = warning ? 'rgba(240,71,107,0.23)' : 'rgba(185,39,90,0.50)';
    if (atk.kind === 'cake' || atk.kind === 'slam') {
      if (atk.kind === 'cake') {
        ctx.strokeStyle = '#a52836'; ctx.lineWidth = 7;
        ctx.fillStyle = warning ? 'rgba(227,44,59,0.32)' : 'rgba(197,27,38,0.57)';
      }
      ctx.beginPath(); ctx.arc(x, y, spec.radius, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      if (atk.kind === 'cake' && warning) {
        text('!', x, y - 15, 42, '#fff1e7', 'center', '#8e2331');
        const t = Math.max(0, 1 + life / spec.warn);
        const px = sx(atk.boss.x) * (1 - t) + x * t;
        const py = sy(atk.boss.y) * (1 - t) + y * t - Math.sin(t * Math.PI) * 155;
        sprite('boss_cake', px, py, 62, 1);
      }
    } else if (atk.kind === 'fan') {
      for (let lane = -1; lane <= 1; lane++) {
        const angle = atk.angle + lane * spec.spread;
        ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
        if (warning) ctx.fillRect(0, -spec.radius, spec.speed * spec.duration, spec.radius * 2);
        else {
          ctx.fillStyle = '#fff3c3'; ctx.beginPath();
          ctx.arc(life * spec.speed, 0, spec.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
    } else if (atk.kind === 'ring') {
      const angle = atk.angle + Math.PI / 2;
      const radius = warning ? spec.start : spec.start + (spec.radius - spec.start) * life / spec.duration;
      ctx.strokeStyle = warning ? 'rgba(217,67,106,0.58)' : '#ed4f75';
      ctx.lineWidth = spec.thickness;
      ctx.beginPath(); ctx.arc(x, y, radius, angle + spec.gap, angle + 2 * Math.PI - spec.gap); ctx.stroke();
      if (warning) drawDirection(x + Math.cos(angle) * 175, y + Math.sin(angle) * 175, angle, '#83ecbc', '缺口');
    } else {
      ctx.translate(x, y); ctx.rotate(atk.angle);
      roundRect(115, -spec.halfWidth, spec.length, spec.halfWidth * 2, 18, ctx.fillStyle, '#b63659', 4);
    }
    ctx.restore();
  }
  function drawForecast(forecast, sx, sy) {
    const safe = forecast.next.mode === 'gap';
    const angle = forecast.angle, x = sx(forecast.x + 175 * Math.cos(angle)), y = sy(forecast.y + 175 * Math.sin(angle));
    const label = safe ? '缺口' : forecast.next.mode === 'cache' ? '大颗糖' : '怪潮方向';
    drawDirection(x, y, angle, safe ? '#68ddac' : '#ffcb71', label);
  }
  function drawDirection(x, y, angle, color, label) {
    x = Math.min(view.right - 70, Math.max(view.left + 70, x));
    y = Math.min(view.safeBottom - 95, Math.max(view.safeTop + 145, y));
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(35, 0); ctx.lineTo(2, -21); ctx.lineTo(3, -10); ctx.lineTo(-25, -10);
    ctx.lineTo(-25, 10); ctx.lineTo(3, 10); ctx.lineTo(2, 21); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#47312a'; ctx.stroke(); ctx.restore();
    text(label, x, y + 39, 24, '#fff');
  }
  function drawCat(x, y, height, face = 1, { skin, hat } = meta) {
    sprite('hero', x, y, height, face);
    if (!skin && !hat) return;
    ctx.save(); ctx.translate(x + height * 0.055 * face, y + height * 0.11); ctx.scale(height / 84 * face, height / 84);
    if (skin === 1) {
      roundRect(-12, -6, 26, 9, 3, '#75ddbc', '#245d54', 2);
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(18, 11); ctx.lineTo(7, 14); ctx.closePath();
      ctx.fillStyle = '#55c4a5'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#245d54'; ctx.stroke();
    } else if (skin === 2) {
      ctx.beginPath(); ctx.moveTo(-12, -5); ctx.quadraticCurveTo(0, 0, 13, -5); ctx.lineTo(17, 23);
      ctx.quadraticCurveTo(0, 30, -15, 23); ctx.closePath(); ctx.fillStyle = '#e5759a'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#813154'; ctx.stroke();
      roundRect(0, 2, 2.8, 21, 1.4, '#ffd3ab');
      roundRect(-10, 12, 6, 5, 2, '#ffc2d3', '#ac5274', 1);
    }
    if (hat) {
      roundRect(-13, -51, 26, 15, 5, '#82553e', '#442820', 2.5);
      roundRect(-13, -43, 26, 5, 2, '#ecbb6c');
      roundRect(-20, -40, 40, 7, 3.5, '#9c6c4c', '#442820', 2.5);
    }
    ctx.restore();
  }
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const meteorWait = () => Math.max(0, run.state.meteorAt - run.state.t);
  function drawHud() {
    const s = run.state, p = s.player;
    ctx.save(); ctx.translate(0, view.safeTop);
    roundRect(0, 0, W, 18, 0, 'rgba(30,40,60,0.6)');
    roundRect(0, 0, W * Math.min(1, p.xp / p.need), 18, 0, '#5ab8ff');
    text(`Lv ${p.lvl}`, 22, 52, 34, '#fff', 'left');
    if (s.trial && !s.bossSpawned) {
      text(`生存 ${mmss(s.t)}`, W / 2, 51, 34, '#fff6c2');
      text(`第 ${s.trialRounds + 1} 轮 · ${run.trialGroupSize()} 王 · ${mmss(Math.max(0, Math.ceil(bossArrival() - s.t)))}`, W / 2, 94, 23, '#fff');
    }
    else if (!s.bossSpawned) { text('距离大魔王', W / 2, 46, 22, '#fff'); text(mmss(Math.max(0, bossArrival() - s.t)), W / 2, 80, 42, '#fff'); }
    else if (s.boss || s.trial) {
      const time = Math.max(0, Math.ceil(s.bossEndsAt - s.t));
      const alive = s.trial ? s.trialBossGroup.filter(boss => !boss.dead).length + s.trialBossPending : 1;
      const hpRatio = s.trial ? s.trialBossGroup.reduce((sum, boss) => sum + Math.max(0, boss.hp) / boss.maxHp, s.trialBossPending) / run.trialGroupSize() : s.boss.hp / s.boss.maxHp;
      text(s.trial ? `第 ${s.trialRounds + 1} 轮 · 剩 ${alive} 王` : `限时 ${mmss(time)}`, W / 2, 49, 32, !s.trial && time <= 10 ? '#ffd1e3' : '#fff6c2');
      roundRect(110, 74, W - 220, 22, 11, '#5a2a2a', '#3a2418', 3);
      roundRect(110, 74, (W - 220) * Math.max(0, hpRatio), 22, 11, '#ff4d6d');
    }
    text(`击杀 ${run.state.kills}`, 22, 96, 26, '#fff', 'left');
    if (s.t < s.boostUntil) text(`疾攻 ${Math.ceil(s.boostUntil - s.t)} 秒`, W / 2, 139, 26, '#b7fbff');
    if (run.scene === 'play' && s.bossSpawned) {
      const threats = [...new Set(s.bossAttacks.filter(attack => s.t < attack.fireAt).map(attack => attack.spec.name))];
      if (!s.trial && s.boss?.ai.mode === 'wind') threats.push('冲撞');
      if (threats.length) text(threats.slice(0, 2).join(' · '), W / 2, 170, 29, '#ffd0d5');
    }
    // Pause and mute buttons (top right), drawn.
    roundRect(W - 120, 30, 46, 46, 12, 'rgba(255,255,255,0.8)', '#3a2418', 3);
    ctx.fillStyle = '#3a2418'; ctx.fillRect(W - 106, 42, 6, 22); ctx.fillRect(W - 94, 42, 6, 22);
    roundRect(W - 64, 30, 46, 46, 12, 'rgba(255,255,255,0.8)', '#3a2418', 3);
    ctx.fillStyle = '#3a2418'; ctx.beginPath(); ctx.moveTo(W - 54, 47); ctx.lineTo(W - 46, 47); ctx.lineTo(W - 38, 39); ctx.lineTo(W - 38, 67); ctx.lineTo(W - 46, 59); ctx.lineTo(W - 54, 59); ctx.closePath(); ctx.fill();
    if (meta.muted) { ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(W - 56, 38); ctx.lineTo(W - 26, 68); ctx.stroke(); }
    if (run.scene !== 'levelup' && s.banner.t > 0) {
      ctx.globalAlpha = Math.min(1, s.banner.t); text(s.banner.text, W / 2, 210, redesign ? 30 : 38, '#fff6c2');
    }
    ctx.restore();
    // Owned weapons, a row of small icons with their level.
    ctx.save(); ctx.translate(0, view.safeBottom - H);
    let ix = 30;
    for (const id of WEAPON_IDS) {
      const level = run.state.weapons[id];
      if (!level) continue;
      const meteor = id === 'star' && run.state.evolved;
      const evolved = meteor || (id === 'claw' && run.state.clawEvolved);
      const maxed = s.trial && level === 5;
      roundRect(ix - 22, H - 78, 44, 44, 10, 'rgba(255,255,255,0.75)', '#3a2418', 3);
      WEAPONS[id].icon(ix, H - 56, 0.75);
      if (redesign) roundRect(ix + 1, H - 51, 32, 29, 8, evolved ? '#744087' : '#3d584d', maxed ? '#ffd662' : '#fff7df', 2);
      text(s.trial ? `${level}` : evolved ? '进' : `${level}`, ix + 16, H - 38, redesign ? 23 : 18, maxed ? '#ffd662' : '#fff');
      if (redesign && meteor) {
        const left = meteorWait(), fill = 1 - Math.min(1, left / redesign.weapons.star.meteorCooldown);
        roundRect(ix - 21, H - 25, 42, 7, 3, '#47354e');
        if (fill > 0) roundRect(ix - 21, H - 25, 42 * fill, 7, 3, left ? '#d798ee' : '#ffde69');
      }
      ix += 54;
    }
    ctx.restore();
  }
  function hudButtons(t) {
    if (inRect(t, W - 124, view.safeTop + 26, 54, 54)) { run.scene = run.scene === 'pause' ? 'play' : 'pause'; return true; }
    if (inRect(t, W - 68, view.safeTop + 26, 54, 54)) { setMuted(!meta.muted); return true; }
    return false;
  }

  // ---- Shared screens --------------------------------------------------------------------------
  function dim(a = 0.55) { ctx.fillStyle = `rgba(20,30,25,${a})`; ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top); }
  const UI = { paper: '#fff8e9', card: '#fffdf8', ink: '#352d37', muted: '#665e68', line: '#e8d5bf',
    primary: '#a4385b', secondary: '#286859', quiet: '#eee4d6', disabled: '#746b77' };
  const HOME = {
    ink: '#214b37', muted: '#476754',
    paper: { fill: '#fcfaf0', edge: '#bacfb8' },
    mint: '#e5f2e5',
    locked: { fill: '#eef4e8', edge: '#c2d3bd' },
    action: { fill: '#307454', edge: '#286347', ink: '#fffaf0' },
  };
  const HOME_OUTFIT = { skin: 2, hat: 1 };
  function button(x, y, w, h, label, fill = UI.primary, size = 36) {
    roundRect(x, y, w, h, 19, fill, fill === UI.quiet ? UI.line : null, 2);
    text(label, x + w / 2, y + h / 2, size, fill === UI.quiet ? UI.ink : '#fff', 'center', null);
  }
  function panel(x, y, w, h, label, size = 45) {
    roundRect(x, y + 7, w, h, 28, 'rgba(40,32,43,0.18)');
    roundRect(x, y, w, h, 28, UI.paper, UI.line, 2);
    text(label, x + w / 2, y + 60, size, UI.ink, 'center', null);
  }
  const gameButton = ({ x, y, w, h }, label, fill, size) => button(x, y, w, h, label, fill, size);
  function homeButton({ x, y, w, h }, label, surface, size) {
    roundRect(x, y, w, h, 20, surface.fill, surface.edge, 2);
    text(label, x + w / 2, y + h / 2, size, surface.ink ?? HOME.ink, 'center', null);
  }
  const TITLE_SETTINGS = { x: 530, y: 68, w: 134, h: 64 };
  const TITLE_GUIDE = { x: 52, y: 1134, w: 194, h: 72 };
  const TITLE_START = { x: 78, y: 847, w: 564, h: 86 };
  const TRIAL_ENTRY = { x: 78, y: 949, w: 564, h: 150 };
  const TRIAL_UNLOCK_HINT = '通关第 5 关「彩虹糖城堡」后解锁';
  let trialHintUntil = 0;
  const CHAPTER_PREV = { x: 68, y: 725, w: 90, h: 112 };
  const CHAPTER_NEXT = { x: 562, y: 725, w: 90, h: 112 };
  const TRIAL_START = { x: 150, y: 768, w: 420, h: 95 };
  const TRIAL_BACK = { x: 220, y: 903, w: 280, h: 72 };
  const TRIAL_SETTLE = { x: 220, y: 802, w: 280, h: 72 };
  const TITLE_SHOP = { x: 263, y: 1134, w: 194, h: 72 };
  const WARDROBE = { x: 474, y: 1134, w: 194, h: 72 };
  const OUTFIT_TAB_Y = 516;
  const OUTFIT_ROW = { x: 105, y: 610, w: 510, h: 78, gap: 92 };
  const outfits = redesign && [...redesign.cosmetics.skins, redesign.cosmetics.hat];
  let outfitsTab = 0;
  const SIDEBAR_BUTTON = { x: 52, y: 68, w: 174, h: 64 };
  const SIDEBAR_REWARD = 20;
  const showSidebar = () => sidebar && sidebar.available && !meta.sidebarRewardClaimed;
  const PAUSE_CONTINUE = { x: 132, y: 594, w: 456, h: 88 };
  const PAUSE_SETTINGS = { x: 132, y: 707, w: 218, h: 72 };
  const PAUSE_GUIDE = { x: 370, y: 707, w: 218, h: 72 };
  const SENSITIVITY = { x: 80, y: 464, buttonWidth: 104, gap: 10, h: 76 };
  const VOLUME_LEVELS = ['轻', '标准', '响'];
  const volumeRect = index => ({ x: 80 + 190 * index, y: 637, w: 180, h: 66 });
  const SETTINGS_MUTE = { x: 80, y: 750, w: 560, h: 70 };
  const SETTINGS_CLOSE = { x: 219, y: 887, w: 282, h: 78 };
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
    claw: '优先扫密集的近身怪，适合在怪群边缘开路。',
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
      roundRect(64, y, 592, 102, 19, UI.card, UI.line, 2);
      icon(110, y + 51, 0.87);
      text(name, 163, y + 30, 28, '#56382d', 'left', null);
      text(tip, 163, y + 71, 21, '#6b4a3a', 'left', null);
      if (guideFrom === 'pause') text(level ? `本局 Lv ${level}` : '本局未装备', 634, y + 28, 20, '#487565', 'right', null);
    });
  }

  function drawComboGuide() {
    const weapons = run.state.weapons, rules = redesign.weapons;
    const remaining = meteorWait();
    const meteorStatus = remaining > 0 ? `本局已进化 · ${remaining.toFixed(1)} 秒后就绪` : '流星雨已就绪，附近有怪时自动释放';
    const combos = [
      { name: '流星雨', need: `星星弹幕 Lv ${rules.star.evolutionLevel} ＋ 加速靴`, tip: `约每 ${rules.star.meteorCooldown} 秒就绪，附近有怪时释放。`,
        status: run.state.evolved ? meteorStatus : weapons.star >= rules.star.evolutionLevel && weapons.boots ? '条件已达成，留意下次选卡' : `本局星弹 Lv ${weapons.star} · ${weapons.boots ? '已有加速靴' : '缺加速靴'}` },
      { name: '交叉猫爪', need: `穿透猫爪 Lv ${rules.claw.evolutionLevel} ＋ 环绕鱼干`, tip: '第一爪扫密集怪群，第二爪优先照顾身后。',
        status: run.state.clawEvolved ? '本局已进化' : weapons.claw >= rules.claw.evolutionLevel && weapons.fish ? '条件已达成，留意下次选卡' : `本局猫爪 Lv ${weapons.claw || 0} · ${weapons.fish ? '已有鱼干' : '缺环绕鱼干'}` },
      { name: '震荡引爆', need: '毛线球炸弹 ＋ 冲击波', tip: '选到联动后，冲击波可提前引爆毛线球。', status: run.state.chainBurst && guideFrom === 'pause' ? '本局联动已激活' : '装备两项后，留意升级卡' },
      { name: '冰霜猫爪', need: '穿透猫爪 ＋ 冲击波', tip: '爪击可让小怪短暂减速。',
        status: meta.completed < redesign.cards.frostUnlock ? `通关第 ${redesign.cards.frostUnlock} 关解锁联动卡` : run.state.frostClaw && guideFrom === 'pause' ? '本局联动已激活' : '装备两项后，留意升级卡' },
    ];
    if ((guideFrom === 'pause' && run.state.trial) || run.campaignTideAvailable(guideFrom === 'pause' ? run.state.chapter : meta.cur)) {
      combos.push({ name: '引潮鱼群', need: '环绕鱼干 ＋ 冲击波', tip: '冲击波可把小怪拉向鱼干转圈的位置。',
        status: guideFrom === 'pause' && (run.state.tide || run.state.trialPowers?.tide) ? '本局联动已激活' : '装备两项后，留意升级卡' });
    }
    const gap = combos.length > 4 ? 139 : 166;
    text('前两套达到条件后，在升级时选进化卡。', W / 2, 328, 24, '#624439', 'center', null);
    combos.forEach(({ name, need, tip, status }, index) => {
      const y = 355 + index * gap;
      roundRect(64, y, 592, gap - 10, 19, UI.card, UI.line, 2);
      text(name, 88, y + 25, 28, '#56382d', 'left', null);
      text(need, 88, y + 55, 25, '#396d5d', 'left', null);
      text(tip, 88, y + 84, 22, '#6b4a3a', 'left', null);
      if (guideFrom === 'pause' || index >= 2) text(status, 88, y + 110, 19, '#487565', 'left', null);
    });
  }

  function drawStatGuide() {
    const inShop = guideFrom === 'title';
    text(inShop ? '花金币升级，下一局起生效。' : '可在标题页或结算时花金币升级。', W / 2, 348, 25, '#624439', 'center', null);
    SHOP.forEach((item, index) => {
      const y = STAT_ROW_Y + index * STAT_ROW_GAP, cost = shopCost(item.key);
      roundRect(64, y, 592, 148, 19, UI.card, UI.line, 2);
      text(item.statName, 88, y + 40, 30, '#56382d', 'left', null);
      text(`Lv ${meta[item.key]}`, 627, y + 40, 24, '#487565', 'right', null);
      text(statPreview(item), 88, y + 98, 27, '#396d5d', 'left', null);
      if (inShop) {
        const { x, y: buyY, w, h } = statBuyRect(index), affordable = meta.gold >= cost;
        button(x, buyY, w, h, `${cost} 金币`, affordable ? UI.secondary : UI.quiet, 23);
      } else text(`${cost} 金币`, 627, y + 98, 25, '#82572c', 'right', null);
    });
    text(`当前金币 ${meta.gold} · 箭头左侧为当前基础值`, W / 2, 948, 23, '#624439', 'center', null);
  }
  function setSensitivity(level) {
    const selected = Math.min(5, Math.max(1, level));
    if (selected === meta.sensitivity) return;
    updateMeta(progress => { progress.sensitivity = selected; });
  }
  const SETTLEMENT_AD = { x: 120, y: 1170, w: 480, h: 80 };
  const REVIVE_AD = { x: 140, y: 606, w: 440, h: 92 };
  const REVIVE_DECLINE = { x: 200, y: 722, w: 320, h: 78 };
  const tapIn = (point, { x, y, w, h }) => inRect(point, x, y, w, h);
  const noticeFor = placement => adNotice?.state === run.state && adNotice.placement === placement ? adNotice.text : '';

  async function showRewardedAd(placement) {
    const applyOutcome = run.beginRewardedAd(placement);
    if (!applyOutcome) return;
    adBusy = true;
    adNotice = { placement, state: run.state, text: '正在打开广告…' };
    clearInput();
    soundPlayer?.stop();
    syncVolume();
    drawFrame();
    let outcome;
    try { outcome = await rewardedAds.watch(); } catch { outcome = 'unavailable'; }
    applyOutcome(outcome);
    adNotice.text = outcome === 'closed' ? '广告未播完，本次未获得奖励' : outcome === 'unavailable' ? '广告暂不可用' : '';
    adBusy = false;
    clearInput();
    syncVolume();
    resetClock();
  }

  function drawEnd() {
    drawPlay(); dim(0.65); const s = run.state;
    panel(42, 95, 636, 812, s.trial ? `过 ${s.trialRounds} 轮 · 击败 ${s.trialBosses} 只大魔王` : `第 ${s.chapter + 1} 关 · ${chapterAt(s.chapter).name}`, 28);
    text(s.won && !s.trial && !run.hasNextChapter ? '主线全部通关！' : s.gained, W / 2, 219, 43, s.won ? UI.secondary : UI.primary, 'center', null);
    text(`坚持 ${mmss(s.t)} · 击杀 ${s.kills} · Lv ${s.player.lvl}`, W / 2, 280, 30, UI.ink, 'center', null);
    text(`${s.trial ? '本局共获' : '获得金币'} ${s.trial ? '' : '+'}${s.goldEarned}${s.trial ? ' 金币' : ''}`, W / 2, 340, 36, UI.secondary, 'center', null);
    text(`金币余额 ${meta.gold}`, W / 2, 396, 28, UI.ink, 'center', null);
    if (redesign) {
      const mostUsed = Object.keys(s.damage).sort((a, b) => s.damage[b] - s.damage[a])[0];
      if (mostUsed) text(`本局主力 · ${WEAPONS[mostUsed].name}`, W / 2, 435, 24, UI.muted, 'center', null);
    }
    text('永久强化（每局都生效）', W / 2, 474, 26, UI.ink, 'center', null);
    SHOP.forEach((it, i) => {
      const y = 510 + i * 130, cost = shopCost(it.key), ok = meta.gold >= cost;
      roundRect(70, y, 580, 110, 20, UI.card, UI.line, 2);
      text(`${i + 1}. ${it.name}  Lv${meta[it.key]}`, 100, y + 36, 30, '#3a2418', 'left', null);
      text(redesign ? `${it.statName}  ${statPreview(it)}` : it.desc(), 100, y + 76, 24, '#6b4a3a', 'left', null);
      button(480, y + 26, 150, 58, `${cost} 金币`, ok ? UI.secondary : UI.quiet, 25);
    });
    ctx.globalAlpha = endReady() ? 1 : 0.45; // a second's guard: the tap that killed the boss never skips this screen
    const hasNext = s.won && run.hasNextChapter;
    if (hasNext) { button(60, 940, 280, 110, '重玩本关', UI.quiet, 36); button(380, 940, 280, 110, '下一关 →', UI.primary, 40); }
    else button(160, 940, 400, 110, s.trial ? '再挑战试炼' : s.won ? '重玩本关' : '再来一局！', UI.primary, 44);
    if (campaignOnly) button(235, 1080, 250, 76, '返回选关', UI.quiet, 32);
    const gold = run.settlementAdGold();
    if (gold && !adBusy) {
      const { x, y, w, h } = SETTLEMENT_AD;
      button(x, y, w, h, `看广告 · 额外 +${gold} 金币`, UI.secondary, 30);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = 1;
    const status = s.adGold ? `广告奖励 +${s.adGold} 金币` : noticeFor('settlement');
    const hint = s.trial && s.revived ? '本局使用了复活 · 保留无复活纪录'
      : touchOnly ? '点卡片购买永久强化' : hasNext ? '点卡片购买 / 数字键 1-3 · Enter 下一关 · R 重玩' : '点卡片购买 / 数字键 1-3 · Enter 再来一局';
    text(status || hint, W / 2, campaignOnly ? 1210 : 1110, status ? 30 : 22, status ? '#fff27a' : '#e6fff0');
  }
  const endReady = () => run.state.endT >= tune.end_guard;
  function updateEnd(dt) {
    run.state.endT += dt; const t = takeTap();
    if (!endReady()) return;
    if (tapIn(t, SETTLEMENT_AD) && run.settlementAdGold()) { void showRewardedAd('settlement'); return; }
    for (let i = 0; i < 3; i++) if (pressed(`Digit${i + 1}`) || inRect(t, 70, 510 + i * 130, 580, 110)) buy(SHOP[i].key);
    if (campaignOnly && inRect(t, 235, 1080, 250, 76)) { run.scene = 'title'; return; }
    const hasNext = run.state.won && run.hasNextChapter;
    const next = hasNext && (pressed('Enter') || pressed('Space') || inRect(t, 380, 940, 280, 110));
    const again = hasNext ? pressed('KeyR') || inRect(t, 60, 940, 280, 110) : pressed('Enter') || pressed('KeyR') || pressed('Space') || inRect(t, 160, 940, 400, 110);
    const restart = () => { reset(run.state.trial ? 'trial' : 'chapter'); run.scene = 'play'; };
    if (next) updateMeta(progress => { progress.cur = run.state.chapter + 1; }, restart);
    else if (again) restart();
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
        const t = takeTap(), pick = d => updateMeta(progress => {
          const next = Math.max(0, Math.min(progress.unlocked, progress.cur + d));
          if (next === progress.cur) return false;
          progress.cur = next;
        });
        const settings = TITLE_SETTINGS;
        if (inRect(t, settings.x, settings.y, settings.w, settings.h)) { openSettings('title'); return; }
        if (redesign && tapIn(t, TITLE_GUIDE)) { openGuide('title', 0); return; }
        if (redesign && inRect(t, TITLE_SHOP.x, TITLE_SHOP.y, TITLE_SHOP.w, TITLE_SHOP.h)) { openGuide('title', 2); return; }
        if (redesign && inRect(t, WARDROBE.x, WARDROBE.y, WARDROBE.w, WARDROBE.h)) { run.scene = 'wardrobe'; return; }
        const entry = SIDEBAR_BUTTON;
        if (showSidebar() && inRect(t, entry.x, entry.y, entry.w, entry.h)) { run.scene = 'sidebar'; return; }
        if (redesign && (pressed('KeyT') || tapIn(t, TRIAL_ENTRY))) {
          if (run.trialUnlocked()) run.scene = 'trial';
          else trialHintUntil = clock.now() + 4;
          return;
        }
        if (pressed('ArrowLeft') || (redesign ? tapIn(t, CHAPTER_PREV) : inRect(t, 60, 1000, 110, 70))) return pick(-1);
        if (pressed('ArrowRight') || (redesign ? tapIn(t, CHAPTER_NEXT) : inRect(t, 550, 1000, 110, 70))) return pick(1);
        const start = redesign ? tapIn(t, TITLE_START) : inRect(t, 170, 1090, 380, 104);
        if ((pendingAssets === 0 || !showAssetStatus) && (pressed('Enter') || pressed('Space') || start)) {
          reset(); run.scene = 'play'; playEffect('start');
        }
      },
      draw() {
        drawGround(0, 0, homeGround);
        const loading = showAssetStatus && pendingAssets > 0;
        const can = d => meta.cur + d >= 0 && meta.cur + d <= meta.unlocked;
        if (redesign) {
          const wash = ctx.createLinearGradient(0, view.top, 0, H);
          wash.addColorStop(0, 'rgba(255,251,226,0.48)');
          wash.addColorStop(0.48, 'rgba(249,251,225,0.18)');
          wash.addColorStop(1, 'rgba(232,248,229,0.93)');
          ctx.fillStyle = wash;
          ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
          homeButton(TITLE_SETTINGS, '设置', HOME.paper, 27);
          if (showSidebar()) homeButton(SIDEBAR_BUTTON, '侧边栏奖励', HOME.paper, 25);
          text(gameTitle, W / 2, 251, 79, HOME.ink, 'center', '#fff8df');
          const halo = ctx.createLinearGradient(0, 319, 0, 628);
          halo.addColorStop(0, 'rgba(255,250,219,0.88)');
          halo.addColorStop(1, 'rgba(246,247,205,0.24)');
          ctx.fillStyle = halo;
          ctx.beginPath(); ctx.ellipse(W / 2, 474, 166, 155, 0, 0, Math.PI * 2); ctx.fill();
          sprite('enemy_lollipop', 155, 466, 83, -1);
          sprite('enemy_jelly', 133, 563, 85);
          sprite('enemy_mint', 572, 558, 92, -1);
          const previewOutfit = !meta.skin && !meta.hat;
          drawCat(W / 2, 472, 292, 1, previewOutfit ? HOME_OUTFIT : meta);
          if (previewOutfit) {
            text('装扮预览 · 通关可解锁', W / 2, 638, 22, HOME.muted, 'center', '#edf7e2');
          }
          const controls = desktop && !touchOnly ? '方向键或 WASD 走位 · 鼠标可拖动' : touchOnly
            ? '按住拖动走位 · 自动攻击' : '拖动或方向键走位 · 自动攻击';
          text(controls, W / 2, 681, 25, HOME.ink, 'center', '#edf7e2');
          roundRect(48, 721, 624, 403, 31, 'rgba(51,111,73,0.11)');
          roundRect(48, 715, 624, 403, 31, HOME.paper.fill, HOME.paper.edge, 2);
          text(`第 ${meta.cur + 1} 关${meta.cur < meta.completed ? ' · 已通关' : ''}`, W / 2, 753, 24, HOME.muted, 'center', null);
          text(chapterAt(meta.cur).name, W / 2, 804, 43, HOME.ink, 'center', null);
          for (const direction of [-1, 1]) {
            const x = W / 2 + direction * 247, available = can(direction);
            roundRect(x - 27, 758, 54, 54, 17, available ? HOME.mint : HOME.locked.fill);
            text(direction < 0 ? '‹' : '›', x, 782, 47, available ? HOME.ink : '#91a493', 'center', null);
          }
          homeButton(TITLE_START, loading ? '素材加载中' : '开始闯关', loading ? HOME.locked : HOME.action, 42);
          const trialUnlocked = run.trialUnlocked();
          const { x, y, w, h } = TRIAL_ENTRY;
          roundRect(x, y, w, h, 20, HOME.mint, HOME.paper.edge, 2);
          const bossX = x + w - 77, bossY = y + h / 2;
          ctx.save();
          ctx.beginPath(); ctx.arc(bossX, bossY, 52, 0, Math.PI * 2);
          ctx.fillStyle = HOME.paper.fill; ctx.fill(); ctx.clip();
          sprite('boss_cake', bossX, bossY + 21, 152);
          ctx.restore();
          if (!trialUnlocked) {
            const lockX = x + w - 34, lockY = y + h - 36;
            ctx.beginPath(); ctx.arc(lockX, lockY, 17, 0, Math.PI * 2);
            ctx.fillStyle = HOME.paper.fill; ctx.fill();
            ctx.beginPath(); ctx.arc(lockX, lockY - 3, 5.5, Math.PI, Math.PI * 2);
            ctx.strokeStyle = HOME.ink; ctx.lineWidth = 2.5; ctx.stroke();
            roundRect(lockX - 8, lockY - 3, 16, 12, 3, HOME.ink);
          }
          const showHint = !trialUnlocked && clock.now() < trialHintUntil;
          text(trialUnlocked ? '进入糖潮试炼 ›' : '糖潮试炼', x + 20, y + 49, 38, HOME.ink, 'left', null);
          text(showHint ? TRIAL_UNLOCK_HINT : '选卡变巨猫 · Boss 每轮翻倍', x + 20, y + 101,
            showHint ? 23 : 25, HOME.muted, 'left', null);
          for (const [rect, label] of [[TITLE_GUIDE, '玩法'], [TITLE_SHOP, '强化'], [WARDROBE, '装扮']]) {
            text(label, rect.x + rect.w / 2, rect.y + rect.h / 2, 28, HOME.ink, 'center', null);
          }
          ctx.fillStyle = HOME.paper.edge;
          ctx.fillRect(254, 1154, 2, 32); ctx.fillRect(465, 1154, 2, 32);
          if (showAssetStatus && failedAssets) text(`有 ${failedAssets} 个素材加载失败`, W / 2, 1242, 22, '#893348');
          return;
        }
        dim(0.25);
        gameButton(TITLE_SETTINGS, '设置', UI.quiet, 24);
        text(gameTitle, W / 2, 250, 92, '#ffe25a');
        text('Meow Rush', W / 2, 340, 34, '#fff');
        sprite('hero', W / 2, 560, 260, 1, false, 1, 1 + Math.sin(clock.now() * 3) * 0.02);
        ['enemy_jelly', 'enemy_lollipop', 'enemy_mint'].forEach((n, i) => sprite(n, 150 + i * 210, 790, 80));
        CONTROLS.forEach((c, i) => text(c, W / 2, 860 + i * 34, 22, '#fff'));
        text('第 ' + (meta.cur + 1) + ' 关 · ' + chapterAt(meta.cur).name, W / 2, 1035, 32, '#fff6c2');
        text('‹', 115, 1032, 64, can(-1) ? '#fff' : 'rgba(255,255,255,0.25)');
        text('›', 605, 1032, 64, can(1) ? '#fff' : 'rgba(255,255,255,0.25)');
        button(170, 1090, 380, 104, loading ? '素材加载中' : '点击开始', loading ? UI.disabled : UI.primary, 42);
        text(`金币 ${meta.gold} · 已解锁 ${meta.unlocked + 1} 关`, W / 2, 1240, 24, '#e6fff0');
      },
    },
    trial: {
      update() {
        const t = takeTap();
        if (pressed('Escape') || inRect(t, TRIAL_BACK.x, TRIAL_BACK.y, TRIAL_BACK.w, TRIAL_BACK.h)) { run.scene = 'title'; return; }
        if (run.trialUnlocked() && (pendingAssets === 0 || !showAssetStatus)
          && (pressed('Enter') || inRect(t, TRIAL_START.x, TRIAL_START.y, TRIAL_START.w, TRIAL_START.h))) {
          reset('trial'); run.scene = 'play'; playEffect('start');
        }
      },
      draw() {
        scenes.title.draw(); dim(0.67);
        panel(56, 285, 608, 730, '糖潮试炼');
        text('怪物持续出现，击杀和拾取都能升级', W / 2, 471, 27, '#56382d', 'center', null);
        text('每轮大魔王数量翻倍，继续刷新纪录', W / 2, 518, 26, '#6b4a3a', 'center', null);
        text('选到「巨猫成长」，Boss 轮自动变大', W / 2, 566, 26, '#6b4a3a', 'center', null);
        if (meta.trialSurvival) text(`最长生存 ${mmss(meta.trialSurvival)}`, W / 2, 627, 28, '#396d5d', 'center', null);
        if (meta.trialSurvival) text(`最远 ${meta.trialRoundRecord || '—'} 轮 · 最多击败 ${meta.trialBossRecord} 王`, W / 2, 680, 26, '#396d5d', 'center', null);
        const unlocked = run.trialUnlocked(), loading = pendingAssets > 0 && showAssetStatus;
        button(TRIAL_START.x, TRIAL_START.y, TRIAL_START.w, TRIAL_START.h, unlocked ? (loading ? '素材加载中' : '开始试炼') : TRIAL_UNLOCK_HINT, unlocked && !loading ? UI.secondary : UI.disabled, 31);
        button(TRIAL_BACK.x, TRIAL_BACK.y, TRIAL_BACK.w, TRIAL_BACK.h, '返回选关', UI.quiet, 30);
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
          updateMeta(progress => {
            if (chapter > progress.completed) return false;
            if (key) progress[key] = progress[key] ? 0 : 1;
            else progress.skin = index;
          });
        });
      },
      draw() {
        scenes.title.draw(); dim(0.65);
        panel(53, 230, 614, 950, '装扮');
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
        button(105, OUTFIT_TAB_Y, 246, 62, '外观', outfitsTab ? UI.quiet : UI.secondary, 29);
        button(369, OUTFIT_TAB_Y, 246, 62, '攻击特效', outfitsTab ? UI.secondary : UI.quiet, 29);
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
        button(220, 1054, 280, 76, '返回选关', UI.quiet, 30);
      },
    },
    sidebar: {
      update() {
        const t = takeTap();
        if (inRect(t, 220, 770, 280, 72)) { run.scene = 'title'; return; }
        if (!inRect(t, 160, 630, 400, 92)) return;
        if (sidebar.eligible) {
          updateMeta(progress => {
            if (progress.sidebarRewardClaimed) return false;
            progress.gold += SIDEBAR_REWARD;
            progress.sidebarRewardClaimed = 1;
          }, () => { run.scene = 'title'; });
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
        button(160, 630, 400, 92, sidebar.eligible ? '领取奖励' : '去首页侧边栏', UI.primary, 36);
        button(220, 770, 280, 72, '返回', UI.quiet, 30);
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
      update(dt) {
        const t = takeTap();
        const count = run.state.cards.length;
        cardLock -= dt;
        if (redesign && cardRelease >= 0) {
          const index = cardRelease;
          cardRelease = -1;
          if (index === rerollAction) return run.rerollCards();
          if (index >= 3) return run.toggleCardPin(index - 3);
          return pickCard(index);
        }
        if (redesign && cardLock <= 0 && pressed('KeyR')) return run.rerollCards();
        if (redesign && cardLock <= 0 && pressed('KeyF') && run.canReroll()) return run.toggleCardPin(run.state.sel);
        if (pressed('ArrowLeft') || pressed('ArrowUp') || pressed('KeyA') || pressed('KeyW')) run.state.sel = (run.state.sel + count - 1) % count;
        if (pressed('ArrowRight') || pressed('ArrowDown') || pressed('KeyD') || pressed('KeyS')) run.state.sel = (run.state.sel + 1) % count;
        for (let i = 0; i < count; i++) if (pressed(`Digit${i + 1}`) || (!redesign && inRect(t, CARD.x, CARD.y0 + i * CARD.gap, CARD.w, CARD.h))) return pickCard(i);
        if (pressed('Enter') || pressed('Space')) pickCard(run.state.sel);
      },
      draw() {
        drawPlay(); dim(0.5);
        const s = run.state, reroll = run.canReroll();
        const title = s.formationChoice ? (s.trial ? '精英强化' : '城堡强化') : `升级！ Lv ${s.player.lvl - s.pendingLv + 1}`;
        text(title, W / 2, 250, 56, '#ffe25a');
        const instruction = s.startingPicks > 1 ? `留糖待选 · 还可选 ${s.picksLeft} 张` : s.cards.length === 1 ? '领取本次升级奖励' : '挑一个，马上变强';
        text(instruction, W / 2, 315, 28, '#fff');
        s.cards.forEach((id, i) => {
          const c = cardInfo(id), y = CARD.y0 + i * CARD.gap, on = i === s.sel;
          const pinned = s.pinnedCard === i, evolution = !canPin(id);
          roundRect(CARD.x, y + 6, CARD.w, CARD.h, 26, 'rgba(40,32,43,0.22)');
          roundRect(CARD.x, y, CARD.w, CARD.h, 26, evolution ? '#fff3c4' : c.special ? '#eaf8fa' : id === 'save-pick' ? '#eef1ff' : UI.card, pinned ? UI.secondary : on && !touchOnly ? UI.primary : UI.line, (on && !touchOnly) || pinned ? 8 : 4);
          roundRect(CARD.x + 26, y + 40, 130, 130, 24, '#ffe9c7', '#3a2418', 3); c.icon(CARD.x + 91, y + (reroll ? 95 : 105));
          text(c.name, CARD.x + 182, y + 52, 36, '#3a2418', 'left', null);
          if (c.special) roundRect(CARD.x + CARD.w - 138, y + 32, 112, 40, 11, '#3e7781');
          text(c.lv, CARD.x + CARD.w - (c.special ? 82 : 26), y + 52, c.special ? 23 : 28, c.special ? '#fff' : '#ff6b8f', c.special ? 'center' : 'right', null);
          c.desc.split('\n').forEach((ln, k) => text(ln, CARD.x + 182, y + 112 + k * 40, c.special ? 22 : k ? 22 : 27, k ? '#98502f' : '#6b4a3a', 'left', null));
          if (reroll && evolution) text('自动保留', CARD.x + 91, y + 184, 19, '#396d5d', 'center', null);
          if (reroll && !evolution) {
            roundRect(CARD.x + 26, y + 151, 130, 50, 13, pinned ? '#458a75' : '#77867b', '#3a2418', 2);
            text(pinned ? '已保留' : '保留', CARD.x + 91, y + 176, 22, '#fff');
          }
        });
        text(touchOnly ? (reroll ? '点卡生效 · 保留只用于换牌' : '点击卡片确认') : `${s.sel + 1} 号卡 · Enter 确认${reroll ? ' · F 保留 · R 换牌' : ''}`, W / 2, CARD.y0 + s.cards.length * CARD.gap + 10, 22, '#fff');
        if (reroll) button(REROLL.x, REROLL.y, REROLL.w, REROLL.h, `免费换牌 · 剩 ${s.rerolls} 次`, UI.secondary, 28);
        else if (redesign && s.rolled) text(`本轮已换牌 · 本局剩 ${s.rerolls} 次`, W / 2, 1173, 24, '#e6fff0');
      },
    },
    pause: {
      update() {
        const t = takeTap();
        if (run.state.trial && inRect(t, TRIAL_SETTLE.x, TRIAL_SETTLE.y, TRIAL_SETTLE.w, TRIAL_SETTLE.h)) { run.settleTrial(); return; }
        const settings = PAUSE_SETTINGS;
        if (inRect(t, settings.x, settings.y, settings.w, settings.h)) { openSettings('pause'); return; }
        if (redesign && tapIn(t, PAUSE_GUIDE)) { openGuide('pause', 0); return; }
        if (pressed('KeyP') || pressed('Escape') || pressed('Enter') || tapIn(t, PAUSE_CONTINUE)) run.scene = 'play';
        else if (t) hudButtons(t);
      },
      draw() {
        scenes.play.draw(); dim(0.65);
        panel(69, 441, 582, run.state.trial ? 469 : 391, '暂停');
        gameButton(PAUSE_CONTINUE, '继续战斗', UI.primary, 36);
        gameButton(PAUSE_SETTINGS, '设置', UI.quiet, 31);
        if (redesign) gameButton(PAUSE_GUIDE, '玩法', UI.quiet, 31);
        if (run.state.trial) gameButton(TRIAL_SETTLE, '结算并结束', UI.quiet, 28);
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
        panel(44, 114, 632, 1080, guideTab === 2 ? '强化' : '玩法');
        GUIDE_TABS.forEach((label, index) => {
          const { x, y, w, h } = guideTabRect(index);
          button(x, y, w, h, label, guideTab === index ? UI.secondary : UI.quiet, 28);
        });
        if (guideTab === 0) drawSkillGuide();
        else if (guideTab === 1) drawComboGuide();
        else drawStatGuide();
        const close = GUIDE_CLOSE;
        button(close.x, close.y, close.w, close.h, guideFrom === 'pause' ? '返回暂停' : '返回选关', UI.quiet, 30);
      },
    },
    settings: {
      update() {
        const t = takeTap(), row = SENSITIVITY;
        if (pressed('Escape') || pressed('Enter') || tapIn(t, SETTINGS_CLOSE)) { run.scene = settingsFrom; return; }
        if (tapIn(t, SETTINGS_MUTE)) { setMuted(!meta.muted); return; }
        const volume = VOLUME_LEVELS.findIndex((_, index) => tapIn(t, volumeRect(index)));
        if (volume >= 0) {
          updateMeta(progress => { progress.sfxLevel = volume + 1; progress.muted = 0; }, () => {
            syncVolume();
            if (soundPlayer) playEffect('gem');
            else tone(620, 0.13, 'sine', 0.15);
          });
          return;
        }
        if (pressed('ArrowLeft')) setSensitivity(meta.sensitivity - 1);
        if (pressed('ArrowRight')) setSensitivity(meta.sensitivity + 1);
        for (let level = 1; level <= 5; level++) {
          const x = row.x + (level - 1) * (row.buttonWidth + row.gap);
          if (inRect(t, x, row.y, row.buttonWidth, row.h)) { setSensitivity(level); break; }
        }
      },
      draw() {
        if (settingsFrom === 'pause') drawPlay(); else scenes.title.draw();
        dim(0.65);
        panel(48, 260, 624, 755, '设置');
        text('摇杆灵敏度', 80, 397, 31, UI.ink, 'left', null);
        text('档位越低，拖得越远才会全速移动', 80, 433, 23, UI.muted, 'left', null);
        const row = SENSITIVITY;
        for (let level = 1; level <= 5; level++) {
          const x = row.x + (level - 1) * (row.buttonWidth + row.gap);
          const active = level === meta.sensitivity;
          button(x, row.y, row.buttonWidth, row.h, String(level), active ? UI.secondary : UI.quiet, 32);
        }
        text('音效音量', 80, 593, 31, UI.ink, 'left', null);
        VOLUME_LEVELS.forEach((label, index) => gameButton(volumeRect(index), label, index + 1 === meta.sfxLevel && !meta.muted ? UI.secondary : UI.quiet, 29));
        gameButton(SETTINGS_MUTE, meta.muted ? '静音 · 已开启' : '静音 · 已关闭', meta.muted ? UI.secondary : UI.quiet, 29);
        gameButton(SETTINGS_CLOSE, '返回', UI.quiet, 31);
      },
    },
    revive: {
      update(dt) {
        run.state.endT += dt;
        const t = takeTap();
        if (!endReady()) return;
        if (run.state.revived) {
          if (tapIn(t, REVIVE_AD)) { clearInput(); run.continueRevivedRun(); }
        } else if (tapIn(t, REVIVE_DECLINE)) run.declineRevive();
        else if (tapIn(t, REVIVE_AD)) void showRewardedAd('revive');
      },
      draw() {
        drawPlay(); dim(0.62);
        const { revived, trial } = run.state;
        panel(48, 430, 624, 424, revived ? '复活成功' : '继续这一局？');
        const rules = trial ? redesign.rewardedAds.trialRevive : redesign.rewardedAds.chapterRevive;
        const available = run.canOfferRevive();
        const detail = revived ? '保护时间从继续战斗时开始'
          : noticeFor('revive') || (available ? `恢复 ${Math.round(rules.health * 100)}% 生命，保护 ${rules.protection} 秒` : '广告暂不可用，可直接结算');
        text(detail, W / 2, 562, 28, '#694b38', 'center', null);
        const ad = REVIVE_AD, decline = REVIVE_DECLINE;
        ctx.globalAlpha = endReady() ? 1 : 0.45;
        if (revived || (!adBusy && available)) {
          button(ad.x, ad.y, ad.w, ad.h, revived ? '继续战斗' : '看广告 · 复活一次', UI.secondary, 36);
        }
        if (!revived && !adBusy) button(decline.x, decline.y, decline.w, decline.h, '直接结算', UI.quiet, 34);
        ctx.globalAlpha = 1;
      },
    },
    over: { update: updateEnd, draw: drawEnd },
    results: { update: updateEnd, draw: drawEnd },
  };

  const SAVE_RETRY = { x: 205, y: 702, w: 310, h: 76 };
  function step() {
    if (adBusy) return;
    if (run.saveStatus) {
      const t = takeTap(), r = SAVE_RETRY;
      if (run.saveStatus !== 'saving' && (pressed('Enter') || inRect(t, r.x, r.y, r.w, r.h))) {
        run.retrySave();
        syncVolume();
      }
      hit.clear();
      return;
    }
    if (pressed('KeyM')) { setMuted(!meta.muted); hit.delete('KeyM'); }
    const before = run.scene;
    const cards = run.state.cards;
    scenes[before].update(STEP);
    if (redesign && run.scene === 'levelup' && (before !== 'levelup' || cards !== run.state.cards)) {
      tap = cardPress = null;
      cardRelease = -1;
      cardLock = 0.22;
    }
    if (before === 'play' && run.scene !== 'play') {
      if (run.scene === 'revive') clearInput();
      else joy = null;
    }
    hit.clear();
  }
  let last = clock.now(), acc = 0;
  function resetClock() { last = clock.now(); acc = 0; }
  function tick(draw = true, maxSteps = Infinity) {
    if (suspended || adBusy) return;
    const now = clock.now();
    acc += Math.max(0, Math.min(now - last, 0.25));
    last = now;
    let steps = 0;
    while (acc >= STEP && steps < maxSteps) { step(); acc -= STEP; steps++; }
    if (acc >= STEP) acc %= STEP;
    if (draw) drawFrame();
  }
  function drawFrame() {
    present(() => {
      scenes[run.scene].draw();
      if (!run.saveStatus) return;
      const r = SAVE_RETRY;
      dim(0.65);
      const status = run.saveStatus;
      panel(50, 480, 620, 334, status === 'saving' ? '正在保存' : status === 'read' ? '暂时无法读取存档' : '进度还没保存成功', 42);
      if (status !== 'saving') {
        text('点重试后继续', W / 2, 628, 27, '#694b38', 'center', null);
        const retryReward = adNotice?.state === run.state && run.state.adShown
          && (run.scene === 'revive' ? !run.state.revived : adNotice.placement === 'settlement' && !run.state.adGold);
        button(r.x, r.y, r.w, r.h, retryReward ? '重试到账' : '重试', UI.secondary, 33);
      }
    });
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
    if (run.saveStatus) run.retrySave();
    syncVolume();
    resetClock();
    drawFrame();
  }

  syncVolume();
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
      if (!repeat && !down.has(code)) { down.add(code); hit.add(code); }
    },
    keyUp(code) { down.delete(code); },
    setParticleDrawLimit(limit) { particleDrawLimit = limit; },
    syncVolume,
    refreshStorage() { run.refreshMeta(); syncVolume(); },
    pointerStart, pointerMove, pointerEnd, clearInput, tick, drawFrame, suspend, resume,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createMeowGame;
