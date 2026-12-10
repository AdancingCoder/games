import { BOOST_LEVELS, MATERIALS, MIN_PULL, MAX_ATTEMPTS, LENGTHS, clamp, judge, shotTimeline, simulate, starsFor } from './rules.mjs';
import { LEVELS, FINAL_POOL, customPool, drawPuzzle } from './puzzles.mjs';
import { createScene } from './scene.mjs';
import { bindInput } from './input.mjs';
import { createAudio } from './audio.mjs';

const $ = id => document.getElementById(id);
const canvas = $('scene');
const scene = createScene(canvas);
const audio = createAudio();
const storeKey = 'infinite-pendulum-v1';
const lastLevel = LEVELS.length - 1;
const saved = readSave();
const seedParam = new URLSearchParams(location.search).get('seed');
let seed = seedParam?.trim() && Number.isFinite(Number(seedParam))
  ? Number(seedParam) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0];
let randomPuzzle = drawPuzzle(FINAL_POOL, seed);
let level = 0;
let round = 0;
let attempts = MAX_ATTEMPTS;
let scores = [];
let challenge = null;
let puzzle;
let pull = 0;
let boost = 0;
let timeline = null;
let startedAt = 0;
let elapsed = 0;
let sounded = 0;
let result = null;
let paused = false;
let frame = null;
let transientHint = '';

const levelButtons = LEVELS.map((entry, index) => {
  const button = document.createElement('button');
  const number = document.createElement('span');
  const name = document.createElement('strong');
  const score = document.createElement('span');
  number.className = 'level-number';
  score.className = 'level-score';
  number.textContent = String(index + 1).padStart(2, '0');
  name.textContent = entry.name;
  button.append(number, name, score);
  button.addEventListener('click', () => {
    challenge = null;
    level = index;
    openGame();
  });
  $('levels').append(button);
  return { button, score };
});

const clearInput = bindInput(canvas, scene, {
  current: () => ({
    puzzle,
    pull: timeline ? 0 : pull,
    ready: !$('game').hidden && !paused && (!timeline || (result && (!result.points || exhausted()))),
  }),
  begin() {
    if (!result) return;
    if (exhausted()) {
      if (challenge) {
        attempts = MAX_ATTEMPTS;
        showPuzzle();
      } else {
        restartRun();
      }
    } else {
      resetShot();
      showFeedback();
      draw();
    }
  },
  aim(nextPull, nextBoost) {
    pull = nextPull;
    boost = nextBoost;
    if (transientHint) {
      transientHint = '';
      showFeedback();
    }
    showBoost();
    draw();
  },
  release() {
    if (timeline) return;
    if (pull < MIN_PULL) {
      pull = boost = 0;
      transientHint = '再拉开一点，沿摆弧把左球拖向左侧。';
      showFeedback();
      draw();
      return;
    }
    if (!saved.muted) audio.unlock();
    attempts--;
    timeline = shotTimeline(puzzle.balls, simulate(puzzle.balls, pull, boost));
    startedAt = performance.now();
    showFeedback();
    schedule();
  },
});

function readSave() {
  const defaults = { unlocked: 0, completed: [], levelScores: {}, challengeBest: {}, muted: false };
  try {
    const value = JSON.parse(localStorage.getItem(storeKey));
    if (value && typeof value === 'object') {
      return {
        ...defaults,
        ...value,
        unlocked: clamp(Number.isInteger(value.unlocked) ? value.unlocked : 0, 0, lastLevel),
        completed: Array.isArray(value.completed) ? value.completed : [],
        levelScores: value.levelScores && typeof value.levelScores === 'object' ? value.levelScores : {},
        challengeBest: value.challengeBest && typeof value.challengeBest === 'object' ? value.challengeBest : {},
        muted: Boolean(value.muted),
      };
    }
  } catch {
    // Private browsing can disable storage.
  }
  return defaults;
}

function save() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(saved));
  } catch {
    // Progress is still available for this session.
  }
}

function roundCount() {
  return challenge ? challenge.puzzles.length : LEVELS[level].rounds.length;
}

function exhausted() {
  return attempts === 0 && (!result.points || (!challenge && round < roundCount() - 1));
}

function totalScore() {
  return scores.reduce((sum, points) => sum + points, 0);
}

function levelScore() {
  return Math.round(totalScore() / roundCount());
}

function starText(points) {
  const stars = starsFor(points);
  return '★'.repeat(stars) + '☆'.repeat(3 - stars);
}

function draw() {
  if (!$('game').hidden) scene.draw({ puzzle, pull, boost, timeline, elapsed });
}

function showBoost() {
  const indicator = $('boost');
  indicator.hidden = !puzzle.boost;
  const text = `加力 ${boost}/${BOOST_LEVELS.length - 1} 档`;
  if (indicator.textContent !== text) indicator.textContent = text;
  indicator.dataset.active = String(Boolean(boost));
}

function showNavigation() {
  levelButtons.forEach(({ button, score }, index) => {
    button.disabled = index > saved.unlocked;
    const points = saved.levelScores[index];
    score.textContent = points ? `${starText(points)} · ${points} 分`
      : saved.completed.includes(index) ? '已通关' : button.disabled ? '未解锁' : '待挑战';
    score.dataset.rated = String(Boolean(points));
  });
  $('custom').disabled = !saved.completed.includes(lastLevel);
  $('custom').title = $('custom').disabled ? '完成第 6 关后开放' : '';
}

function showFeedback() {
  const status = $('status');
  const hint = $('hint');
  const advance = $('advance');
  $('attempts').textContent = `剩余 ${attempts}/${MAX_ATTEMPTS} 次`;
  $('attempts').dataset.low = String(attempts <= 1);
  showBoost();
  delete status.dataset.result;
  advance.hidden = true;

  if (result && exhausted()) {
    status.dataset.result = 'miss';
    status.textContent = result.points ? '本小题命中 · 机会用完'
      : `${result.kind === 'high' ? '偏高' : '偏低'} · 机会用完`;
    hint.textContent = challenge ? '再拖左球，重开这题。' : '再拖左球，重开本关。';
  } else if (result?.points) {
    const lastRound = round === roundCount() - 1;
    advance.hidden = false;
    if (!challenge && lastRound) {
      const points = levelScore();
      status.textContent = `${starText(points)} · ${starsFor(points)} 星通关 · ${points} 分`;
      hint.textContent = roundCount() > 1 ? '关卡分数取两道小题的平均分。' : '右球第一次外摆命中靶带。';
      advance.textContent = level === lastLevel ? '再抽一题' : '下一关';
    } else {
      status.textContent = `${result.kind === 'precise' ? '精准命中' : '命中'} · ${result.points} 分`;
      if (challenge && lastRound) {
        hint.textContent = `本轮 ${totalScore()} 分 · 同配置最高 ${saved.challengeBest[challenge.key]} 分`;
        advance.textContent = '再打一轮';
      } else {
        hint.textContent = challenge ? '准备下一题。' : '剩余机会带到下一小题。';
        advance.textContent = challenge ? '下一题' : '下一小题';
      }
    }
  } else if (result) {
    const high = result.kind === 'high';
    status.dataset.result = 'miss';
    status.textContent = high ? '偏高' : '偏低';
    hint.textContent = high ? '直接再拖左球，这次少拉一点。' : '直接再拖左球，这次多拉一点。';
    if (puzzle.boost) {
      hint.textContent = '直接再拖。先向左拉到底，再向右推到 1 档就松手。';
    }
  } else if (timeline) {
    status.textContent = '碰撞传递中';
    hint.textContent = '看最右球第一次向外摆到多高。';
  } else {
    status.textContent = puzzle.boost ? '沿摆弧向右加力' : '拉开左球并松手';
    hint.textContent = transientHint || puzzle.hint || '让最右球第一次摆进靶带。';
  }
}

function stopFrame() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
}

function resetShot() {
  clearInput();
  stopFrame();
  pull = boost = elapsed = sounded = 0;
  timeline = result = null;
  paused = false;
  transientHint = '';
  $('paused').hidden = true;
  $('pause').textContent = '暂停';
  $('advance').disabled = false;
}

function showPuzzle() {
  resetShot();
  puzzle = challenge ? challenge.puzzles[round] : level === lastLevel ? randomPuzzle : LEVELS[level].rounds[round];
  $('title').textContent = challenge ? '自选挑战' : LEVELS[level].name;
  const count = roundCount();
  const chapter = `第 ${String(level + 1).padStart(2, '0')} 关 / ${LEVELS.length}`;
  $('chapter').textContent = challenge ? `第 ${round + 1}/${count} 题`
    : count > 1 ? `${chapter} · 第 ${round + 1}/${count} 小题` : chapter;
  $('materials').replaceChildren(...puzzle.balls.map(ball => {
    const item = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'material-dot';
    dot.style.setProperty('--ball', MATERIALS[ball.material].color);
    const length = ball.length === LENGTHS.long ? ' · 长绳' : ball.length === LENGTHS.short ? ' · 短绳' : '';
    item.append(dot, MATERIALS[ball.material].name + length);
    return item;
  }));
  showFeedback();
  draw();
}

function finishShot() {
  result = judge(puzzle.target, timeline.shot.height);
  if (result.points && !exhausted()) {
    scores.push(result.points);
    if (round === roundCount() - 1) {
      if (challenge) {
        saved.challengeBest[challenge.key] = Math.max(saved.challengeBest[challenge.key] || 0, totalScore());
      } else {
        saved.levelScores[level] = Math.max(saved.levelScores[level] || 0, levelScore());
        if (!saved.completed.includes(level)) saved.completed.push(level);
        saved.unlocked = Math.max(saved.unlocked, Math.min(level + 1, lastLevel));
      }
      save();
    }
  }
  showFeedback();
}

function schedule() {
  frame = requestAnimationFrame(now => {
    frame = null;
    elapsed = clamp(now - startedAt, 0, timeline.settle);
    const lastContact = Math.min(puzzle.balls.length - 1, Math.floor((elapsed - timeline.impact) / timeline.interval));
    if (lastContact >= sounded) {
      const energy = timeline.shot.chain;
      const material = puzzle.balls[lastContact].material;
      if (saved.muted || audio.hit(material, Math.sqrt(energy[lastContact] / energy[0]))) sounded = lastContact + 1;
    }
    draw();
    if (elapsed >= timeline.settle) finishShot();
    else schedule();
  });
}

function restartRun() {
  round = 0;
  attempts = MAX_ATTEMPTS;
  scores = [];
  showPuzzle();
}

function openGame() {
  if (!saved.muted) audio.unlock();
  $('home').hidden = true;
  $('game').hidden = false;
  restartRun();
  canvas.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

$('home-button').addEventListener('click', () => {
  resetShot();
  $('game').hidden = true;
  $('home').hidden = false;
  showNavigation();
  window.scrollTo(0, 0);
  $('home-title').focus({ preventScroll: true });
});
$('advance').addEventListener('click', () => {
  if (round < roundCount() - 1) {
    round++;
    if (challenge) attempts = MAX_ATTEMPTS;
    showPuzzle();
  } else {
    if (!challenge && level === lastLevel) {
      randomPuzzle = drawPuzzle(FINAL_POOL, ++seed, randomPuzzle.id);
    } else if (!challenge) {
      level++;
    }
    restartRun();
  }
  canvas.focus({ preventScroll: true });
});

function setPaused(next) {
  if (next) {
    clearInput();
    stopFrame();
    if (!timeline) {
      pull = boost = 0;
      showBoost();
      draw();
    }
  } else if (timeline && !result) {
    startedAt = performance.now() - elapsed;
    schedule();
  }
  paused = next;
  $('paused').hidden = !paused;
  $('pause').textContent = paused ? '继续' : '暂停';
  $('advance').disabled = paused;
  (paused ? $('resume') : canvas).focus({ preventScroll: true });
}

$('pause').addEventListener('click', () => setPaused(!paused));
$('resume').addEventListener('click', () => setPaused(false));
$('reset').addEventListener('click', () => {
  restartRun();
  canvas.focus({ preventScroll: true });
});

function suspend() {
  clearInput();
  if ($('game').hidden || paused || result) return;
  if (timeline) {
    stopFrame();
    elapsed = timeline.settle;
    finishShot();
    draw();
  } else if (pull || boost) {
    resetShot();
    showFeedback();
    draw();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend();
});
window.addEventListener('blur', suspend);
window.screen.orientation?.addEventListener('change', suspend);
new ResizeObserver(draw).observe(canvas);

function showAudio() {
  $('sound').textContent = saved.muted ? '声音关' : '声音开';
  $('sound').setAttribute('aria-pressed', String(!saved.muted));
}
$('sound').addEventListener('click', async () => {
  saved.muted = !saved.muted;
  save();
  showAudio();
  if (!saved.muted && await audio.unlock() && !saved.muted && !$('home').hidden) {
    audio.hit('iron', 0.8);
  }
});

for (const [material, definition] of Object.entries(MATERIALS)) {
  const label = document.createElement('label');
  const option = document.createElement('input');
  option.type = 'checkbox';
  option.name = 'material';
  option.value = material;
  option.checked = true;
  label.append(option, definition.name);
  $('material-options').append(label);
}
$('custom').addEventListener('click', () => {
  $('custom-error').textContent = '';
  $('custom-dialog').showModal();
});
$('close-custom').addEventListener('click', () => $('custom-dialog').close());
$('custom-form').addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const materials = data.getAll('material');
  const count = Number(data.get('count'));
  const length = Number(data.get('rounds'));
  if (materials.length < 2) {
    $('custom-error').textContent = '请至少选两种球材质。';
    return;
  }
  const pool = customPool(materials, count);
  if (!pool.length) {
    $('custom-error').textContent = '这组条件暂无可玩的题，请调整球材质或球数。';
    return;
  }
  const sequence = [];
  for (let index = 0; index < length; index++) {
    sequence.push(drawPuzzle(pool, count * 31 + index, sequence.at(-1)?.id));
  }
  challenge = { key: `${materials.join('-')}-${count}-${length}`, puzzles: sequence };
  $('custom-dialog').close();
  openGame();
});

showNavigation();
showAudio();
