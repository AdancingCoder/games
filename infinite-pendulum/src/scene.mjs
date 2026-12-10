import { BOOST_LEVELS, MATERIALS, MAX_PULL, clamp, radians } from './rules.mjs';

const WIDTH = 1000;
const HEIGHT = 370;
const REST_Y = 293;
const RADIUS = 27;
const GAUGE_X = 830;

function line(ctx, x, y, endX, endY, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function circle(ctx, x, y, radius, fill, stroke = null, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function label(ctx, value, x, y, color, size = 14, align = 'left') {
  ctx.textAlign = align;
  ctx.font = `${size}px "Microsoft YaHei UI", "PingFang SC", sans-serif`;
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function anchors(balls) {
  return balls.map((ball, index) => ({
    x: 469 + (index - (balls.length - 1) / 2) * RADIUS * 2,
    y: REST_Y - ball.length,
    ...ball,
  }));
}

function position(ball, angle) {
  return { x: ball.x + Math.sin(angle) * ball.length, y: ball.y + Math.cos(angle) * ball.length };
}

function drawFrame(ctx, balls, insetX, insetY) {
  const background = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  background.addColorStop(0, '#142930');
  background.addColorStop(1, '#0c191e');
  ctx.fillStyle = background;
  ctx.fillRect(-insetX, -insetY, WIDTH + insetX * 2, HEIGHT + insetY * 2);

  ctx.beginPath();
  for (let x = 20 - Math.ceil(insetX / 24) * 24; x < WIDTH + insetX; x += 24) {
    ctx.moveTo(x, -insetY);
    ctx.lineTo(x, HEIGHT + insetY);
  }
  for (let y = 20 - Math.ceil(insetY / 24) * 24; y < HEIGHT + insetY; y += 24) {
    ctx.moveTo(-insetX, y);
    ctx.lineTo(WIDTH + insetX, y);
  }
  ctx.strokeStyle = '#48687222';
  ctx.lineWidth = 1;
  ctx.stroke();

  const beam = ctx.createLinearGradient(0, 37, 0, 57);
  beam.addColorStop(0, '#496267');
  beam.addColorStop(0.36, '#2b474d');
  beam.addColorStop(1, '#15252b');
  const left = balls[0].x - 54;
  const right = balls.at(-1).x + 54;
  ctx.fillStyle = beam;
  ctx.fillRect(left, 37, right - left, 20);
  line(ctx, left, 37, right, 37, '#7e9fa3');
  line(ctx, left, 57, right, 57, '#0b161b', 2);
  for (const x of [left + 10, right - 10]) circle(ctx, x, 47, 2.5, '#102026', '#668083');

  for (const ball of balls) {
    ctx.fillStyle = '#203940';
    ctx.fillRect(ball.x - 5, 57, 10, ball.y - 57);
    line(ctx, ball.x - 4, 57, ball.x - 4, ball.y, '#4b656b');
  }

  ctx.setLineDash([4, 7]);
  line(ctx, 96, REST_Y, 921, REST_Y, '#59757988');
  ctx.setLineDash([]);
  line(ctx, 85, 339, 927, 339, '#2d474b');
}

function drawTarget(ctx, target, last, peak) {
  const y = REST_Y - target.center;
  ctx.fillStyle = '#59e2bb20';
  ctx.fillRect(GAUGE_X - 17, y - target.outer, 34, target.outer * 2);
  ctx.fillStyle = '#77efd387';
  ctx.fillRect(GAUGE_X - 17, y - target.inner, 34, target.inner * 2);

  ctx.setLineDash([6, 4]);
  for (const edge of [-target.outer, target.outer]) {
    const arcX = last.x + Math.sqrt(last.length ** 2 - (y + edge - last.y) ** 2);
    line(ctx, arcX, y + edge, GAUGE_X + 17, y + edge, '#72bcac');
  }
  ctx.setLineDash([]);
  for (const edge of [-target.inner, target.inner]) {
    line(ctx, GAUGE_X - 98, y + edge, GAUGE_X + 17, y + edge, '#81ddc7');
  }
  label(ctx, '靶带', GAUGE_X + 30, y + 5, '#bdd3d0');
  if (peak) {
    const color = Math.abs(peak.y - y) <= target.outer ? '#b1ffe6' : '#ffc88c';
    line(ctx, peak.x, peak.y, GAUGE_X + 14, peak.y, color, 1.5);
    line(ctx, GAUGE_X + 14, peak.y - 4, GAUGE_X + 14, peak.y + 4, color, 2);
  }
}

function drawArc(ctx, ball, from, to, color) {
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.length, from, to);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function drawPullGuide(ctx, ball, puzzle, boost, aiming) {
  ctx.setLineDash([4, 6]);
  drawArc(ctx, ball, Math.PI / 2, Math.PI / 2 + radians(MAX_PULL), '#719f9eaa');
  ctx.setLineDash([]);
  if (aiming && puzzle.guide) {
    const point = position(ball, -radians(puzzle.solution.pull));
    ctx.setLineDash([5, 4]);
    circle(ctx, point.x, point.y, RADIUS, '#81ead025', '#91f1d5', 1.75);
    ctx.setLineDash([]);
  }
  if (aiming && puzzle.boost) {
    const guide = { ...ball, length: ball.length + 42 };
    const end = MAX_PULL - BOOST_LEVELS[1].travel;
    const tip = position(guide, -radians(end));
    const color = boost ? '#91f1d5' : '#ffc88c';
    drawArc(ctx, guide, Math.PI / 2 + radians(end), Math.PI / 2 + radians(MAX_PULL), color);
    line(ctx, tip.x, tip.y, tip.x - 11, tip.y - 4, color, 1.5);
    line(ctx, tip.x, tip.y, tip.x + 1, tip.y - 12, color, 1.5);
    label(ctx, '向右推', tip.x - 18, tip.y - 28, color, 16, 'right');
  }
}

function drawBall(ctx, ball, spot, selected, pulse) {
  const { x, y } = spot;
  const material = MATERIALS[ball.material];
  const stretch = ball.material === 'rubber' ? pulse * 0.17 : 0;
  const shadow = ctx.createRadialGradient(x, 331, 1, x, 331, RADIUS + 7);
  shadow.addColorStop(0, '#02070bcc');
  shadow.addColorStop(1, '#02070b00');
  ctx.save();
  ctx.translate(x, 331);
  ctx.scale(1, 0.24);
  ctx.translate(-x, -331);
  circle(ctx, x, 331, RADIUS + 7, shadow);
  ctx.restore();

  line(ctx, ball.x + 1.5, ball.y + 1, x + 1.5, y - 5, '#061013', 4);
  line(ctx, ball.x, ball.y, x, y, '#9aadb0', 1.5);
  circle(ctx, ball.x, ball.y, 5, '#12282d', '#789398', 1.3);

  if (pulse > 0) circle(ctx, x, y, RADIUS + (1 - pulse) * 21 + 4, null, `rgba(171,248,224,${pulse})`, 2);
  if (selected) circle(ctx, x, y, RADIUS + 5, '#8df8e01a', '#91f1d5', 1.5);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 - stretch, 1 + stretch);
  const gradient = ctx.createRadialGradient(-11, -14, 0.8, 1, 3, 33);
  gradient.addColorStop(0, ball.material === 'rubber' ? '#e4c1ef' : '#f3ffff');
  gradient.addColorStop(0.32, material.color);
  gradient.addColorStop(0.76, material.dark);
  gradient.addColorStop(1, '#10252d');
  circle(ctx, 0, 0, RADIUS, gradient, material.color, 1.2);
  ctx.beginPath();
  ctx.arc(0, 0, RADIUS - 4, 0, 2 * Math.PI);
  ctx.clip();

  if (ball.material === 'iron') {
    for (let stripe = -19; stripe < 25; stripe += 4) {
      line(ctx, -30, stripe, 30, stripe - 8, '#edf9ff20');
    }
  } else if (ball.material === 'plastic') {
    circle(ctx, 0, 0, RADIUS - 7, null, '#713f2999', 2.5);
    circle(ctx, 0, 0, RADIUS - 3, null, '#ffd6a9aa', 1.3);
  } else if (ball.material === 'glass') {
    circle(ctx, 5, 3, RADIUS - 9, '#b7fff52a', '#c7fff48c');
    circle(ctx, 12, 10, 3, '#b7fff5b5');
  } else {
    for (let row = -15; row <= 15; row += 7) {
      for (let col = -18; col <= 18; col += 7) {
        circle(ctx, col + (row % 2) * 2, row, 1.2, '#4e315eaa');
      }
    }
  }
  ctx.beginPath();
  ctx.arc(0, 0, RADIUS - 4, 3.55, 4.7);
  ctx.lineWidth = ball.material === 'rubber' ? 1 : 2.5;
  ctx.strokeStyle = '#f5fffacf';
  ctx.stroke();
  ctx.restore();
}

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');

  function viewport() {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / WIDTH, rect.height / HEIGHT) || 1;
    return { rect, scale, left: (rect.width - WIDTH * scale) / 2, top: (rect.height - HEIGHT * scale) / 2 };
  }

  return {
    point(event) {
      const { rect, scale, left, top } = viewport();
      return { x: (event.clientX - rect.left - left) / scale, y: (event.clientY - rect.top - top) / scale, scale };
    },
    inputBall(puzzle, pull) {
      return position(anchors(puzzle.balls)[0], -radians(pull));
    },
    draw({ puzzle, pull, boost, timeline, elapsed }) {
      const { rect, scale, left, top } = viewport();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(left, top);
      ctx.scale(scale, scale);
      const balls = anchors(puzzle.balls);
      const last = balls.at(-1);
      const positions = balls.map(ball => position(ball, 0));
      let peak;
      if (timeline) {
        const { impact, launch, peak: peakAt, shot } = timeline;
        const fall = clamp(elapsed / impact, 0, 1);
        const rise = clamp((elapsed - launch) / (peakAt - launch), 0, 1);
        positions[0] = position(balls[0], -radians(shot.pull) * Math.cos(fall * Math.PI / 2));
        const angle = shot.peakAngle * Math.sin(rise * Math.PI / 2);
        positions[balls.length - 1] = position(last, angle);
        if (elapsed >= peakAt) peak = { x: positions.at(-1).x, y: REST_Y - shot.height };
      } else {
        positions[0] = position(balls[0], -radians(pull));
      }
      drawFrame(ctx, balls, left / scale, top / scale);
      drawPullGuide(ctx, balls[0], puzzle, boost, !timeline);
      ctx.setLineDash([3, 6]);
      drawArc(ctx, last, Math.PI / 2 - Math.PI * 0.48, Math.PI / 2, '#55928588');
      ctx.setLineDash([]);
      drawTarget(ctx, puzzle.target, last, peak);
      balls.forEach((ball, index) => {
        const age = timeline ? elapsed - timeline.impact - index * timeline.interval : -1;
        const energy = timeline ? Math.sqrt(timeline.shot.chain[index] / timeline.shot.chain[0]) : 0;
        const pulse = age < 0 ? 0 : clamp(1 - age / 250, 0, 1) * energy;
        drawBall(ctx, ball, positions[index], !timeline && index === 0, pulse);
      });
    },
  };
}
