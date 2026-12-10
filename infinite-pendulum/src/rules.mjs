export const MAX_PULL = 72;
export const MIN_PULL = 5;
export const MAX_ATTEMPTS = 4;
export const GRAVITY = 460;
export const LENGTHS = Object.freeze({ short: 135, medium: 180, long: 225 });
export const BOOST_LEVELS = [
  { travel: 0, speed: 0 },
  { travel: 8, speed: 95 },
  { travel: 17, speed: 150 },
  { travel: 25, speed: 200 },
  { travel: 33, speed: 252 },
  { travel: 41, speed: 304 },
];

export const MATERIALS = {
  plastic: { name: '空心塑料', mass: 0.66, color: '#f1b078', dark: '#703822', pitch: 310 },
  glass: { name: '玻璃', mass: 1.15, color: '#87efde', dark: '#215b63', pitch: 860 },
  rubber: { name: '橡胶', mass: 0.92, color: '#d8a5ef', dark: '#4e315e', pitch: 174 },
  iron: { name: '铁', mass: 1.75, color: '#bad4e8', dark: '#26374f', pitch: 215 },
};

const transfer = {
  'plastic:plastic': 0.91, 'glass:plastic': 0.83, 'plastic:rubber': 0.78, 'iron:plastic': 0.87,
  'glass:glass': 0.97, 'glass:rubber': 0.81, 'glass:iron': 0.94,
  'rubber:rubber': 0.83, 'iron:rubber': 0.77, 'iron:iron': 0.97,
};

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const radians = degrees => degrees * Math.PI / 180;
export const degrees = angle => angle * 180 / Math.PI;

export function rightPush(peakPull, currentPull) {
  const travel = Math.round(peakPull) - Math.round(currentPull);
  for (let level = BOOST_LEVELS.length - 1; level > 0; level--) {
    if (travel >= BOOST_LEVELS[level].travel) return level;
  }
  return 0;
}

export function starsFor(points) {
  if (points >= 95) return 3;
  if (points >= 90) return 2;
  return points > 0 ? 1 : 0;
}

export function simulate(balls, angle, boost = 0) {
  const pull = clamp(Math.round(angle), 0, MAX_PULL);
  const push = clamp(Math.round(boost), 0, BOOST_LEVELS.length - 1);
  const first = balls[0];
  const last = balls.at(-1);
  const drop = first.length * (1 - Math.cos(radians(pull)));
  const speed = Math.sqrt(2 * GRAVITY * drop) + BOOST_LEVELS[push].speed;
  let energy = 0.5 * MATERIALS[first.material].mass * speed ** 2;
  const chain = [energy];

  for (let index = 1; index < balls.length; index++) {
    const left = balls[index - 1].material;
    const right = balls[index].material;
    const m1 = MATERIALS[left].mass;
    const m2 = MATERIALS[right].mass;
    const efficiency = transfer[[left, right].sort().join(':')];
    energy *= efficiency * (4 * m1 * m2) / (m1 + m2) ** 2;
    chain.push(energy);
  }

  // Cap the outcome at a visible first swing, including boosted configurations.
  const height = Math.min(energy / (MATERIALS[last.material].mass * GRAVITY), last.length * 0.93);
  return { pull, push, height, chain, peakAngle: Math.acos(1 - height / last.length) };
}

export function judge(target, height) {
  const difference = height - target.center;
  const distance = Math.abs(difference);
  if (distance <= target.inner) {
    return { kind: 'precise', points: 100 - Math.round(5 * distance / target.inner), difference };
  }
  if (distance <= target.outer) {
    const offset = (distance - target.inner) / (target.outer - target.inner);
    return { kind: 'hit', points: 94 - Math.round(9 * offset), difference };
  }
  return { kind: difference < 0 ? 'low' : 'high', points: 0, difference };
}

export function shotTimeline(balls, shot) {
  const swing = length => 1000 * Math.PI / 2 * Math.sqrt(length / GRAVITY);
  const impact = swing(balls[0].length) * 0.68;
  const interval = 96;
  const launch = impact + interval * (balls.length - 1);
  const peak = launch + swing(balls.at(-1).length) * 0.76;
  return { impact, interval, launch, peak, settle: peak + 340, shot };
}
