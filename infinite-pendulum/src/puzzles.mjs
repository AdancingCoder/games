import { BOOST_LEVELS, LENGTHS, MATERIALS, MAX_PULL, MIN_PULL, judge, simulate } from './rules.mjs';

function makeBalls(materials, lengths = []) {
  return materials.map((material, index) => ({ material, length: LENGTHS[lengths[index] ?? 'medium'] }));
}

export function buildPuzzle({ id, materials, lengths, fraction = 0.56, targetHeight, spread = 0.1,
  boost = false, requiresBoost = false }) {
  const balls = makeBalls(materials, lengths);
  const floor = simulate(balls, MIN_PULL).height;
  const pullLimits = (boost ? BOOST_LEVELS : BOOST_LEVELS.slice(0, 1)).map(({ travel }) => MAX_PULL - travel);
  const maxima = pullLimits.map((limit, push) => simulate(balls, limit, push).height);
  const maximum = Math.max(...maxima);
  const range = maximum - floor;
  const center = targetHeight ?? floor + range * fraction;
  const outer = range * spread;
  const target = { center, outer, inner: outer * 0.46 };
  const validCenter = range >= 18 && center - outer > floor && center < maximum
    && (requiresBoost || center + outer < maximum)
    && (!requiresBoost || center - outer > maxima[0]);
  if (validCenter) {
    // Find a coarse hit before locating a run of consecutive one-degree inputs.
    for (const [push, limit] of pullLimits.entries()) {
      for (let sample = MIN_PULL; sample <= limit; sample += 3) {
        if (!judge(target, simulate(balls, sample, push).height).points) continue;
        let start = sample;
        let end = sample;
        while (start > MIN_PULL && judge(target, simulate(balls, start - 1, push).height).points) start--;
        while (end < limit && judge(target, simulate(balls, end + 1, push).height).points) end++;
        if (end - start < 4) continue;
        let pull = start;
        const error = angle => Math.abs(simulate(balls, angle, push).height - center);
        for (let candidate = start + 1; candidate <= end; candidate++) {
          if (error(candidate) < error(pull)) pull = candidate;
        }
        return { id, balls, target, boost, solution: { pull, push, start, end } };
      }
    }
  }
  console.warn('跳过不可解或容错不足的题目', id);
  return null;
}

export const LEVELS = [
  {
    name: '第一次传力',
    rounds: [{
      id: 'first-contact', materials: ['iron', 'iron'], fraction: 0.44, spread: 0.145, guide: true,
      hint: '把左球拖到虚线圆环，再松手。',
    }],
  },
  {
    name: '换个高度',
    rounds: [{
      id: 'read-height', materials: ['iron', 'iron'], fraction: 0.73, spread: 0.115,
      hint: '试一次，再根据右球的峰值调整拉球幅度。',
    }],
  },
  {
    name: '轻重换位',
    rounds: [
      { id: 'light-first', materials: ['plastic', 'iron'], targetHeight: 25,
        hint: '空心塑料在左。记住打到这条靶带用了多大角度。' },
      { id: 'heavy-first', materials: ['iron', 'plastic'], targetHeight: 25, spread: 0.075,
        hint: '两颗球交换位置，靶心仍在原来的高度。试试少拉一点。' },
    ],
  },
  {
    name: '改变绳长',
    rounds: [
      { id: 'glass-chain', materials: ['glass', 'glass', 'glass'], targetHeight: 58,
        hint: '听听玻璃球的碰撞声，记住这次的出手角度。' },
      { id: 'long-lead', materials: ['glass', 'glass', 'glass'], lengths: ['long'], targetHeight: 58,
        hint: '左球绳子变长了。靶心高度相同，看看需要拉多少。' },
    ],
  },
  {
    name: '松手前加力',
    rounds: [
      { id: 'rubber-swing', materials: ['glass', 'rubber', 'iron'], fraction: 0.54,
        hint: '先直接松手，观察紫色橡胶球回弹和右球抬升。' },
      { id: 'rubber-flick', materials: ['glass', 'rubber', 'iron'], targetHeight: 63.5, spread: 0.09, boost: true,
        requiresBoost: true, hint: '先向左拉到底，按住向右推。右上角显示 1 档时松手。' },
    ],
  },
  { name: '随机考题', rounds: [{ hint: '读球列和靶带。通过后可以再抽一道。' }] },
];

for (const level of LEVELS) {
  level.rounds = level.rounds.map(round => {
    if (!round.id) return round;
    const puzzle = buildPuzzle(round);
    if (!puzzle) throw new Error(`教学题需要调整：${round.id}`);
    return { ...puzzle, hint: round.hint, guide: round.guide };
  });
}

const patterns = [
  ['glass', 'iron', 'plastic', 'iron', 'glass'],
  ['iron', 'rubber', 'glass', 'plastic', 'iron'],
  ['plastic', 'glass', 'iron', 'rubber', 'plastic'],
  ['rubber', 'iron', 'rubber', 'glass', 'glass'],
  ['glass', 'plastic', 'glass', 'rubber', 'iron'],
  ['iron', 'iron', 'glass', 'rubber', 'plastic'],
];

export const FINAL_POOL = [4, 5].flatMap(count => patterns.map((pattern, index) => buildPuzzle({
  id: `mix-${count}-${index}`,
  materials: pattern.slice(0, count),
  lengths: [index % 2 ? 'long' : 'medium', 'short', 'medium', 'long', 'long'],
  fraction: 0.38 + index * 0.055,
}))).filter(Boolean);

export function drawPuzzle(pool, seed, previousId) {
  const choices = pool.filter(puzzle => puzzle.id !== previousId);
  const candidates = choices.length ? choices : pool;
  const hash = Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b);
  return candidates[((hash ^ (hash >>> 16)) >>> 0) % candidates.length];
}

export function customPool(materials, count) {
  const selected = Object.keys(MATERIALS).filter(material => materials.includes(material));
  if (selected.length < 2 || count < 2 || count > 5) return [];
  return selected.flatMap((_, start) => [1, 2, 3].map(variation => {
    const order = Array.from({ length: count }, (_, index) =>
      selected[(start + (variation === 2 ? count - 1 - index : index)) % selected.length]);
    return buildPuzzle({
      id: `custom-${selected.join('-')}-${count}-${start}-${variation}`,
      materials: order,
      lengths: [variation === 1 ? 'medium' : 'long', 'short', 'medium', 'short', 'long'],
      fraction: 0.39 + variation * 0.11,
    });
  })).filter(Boolean);
}
