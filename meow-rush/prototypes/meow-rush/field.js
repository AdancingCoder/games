'use strict';

const meowField = (() => {
  const W = 720, H = 1280; // logical portrait size
  const SPRITE_NAMES = ['hero', 'enemy_jelly', 'enemy_lollipop', 'enemy_mint', 'boss_cake', 'exp_blue', 'exp_purple', 'exp_gold'];

  /** Paints one 320px floor tile in a chapter's palette ({base, blob, tuft}). */
  function paintGround(c, pal) {
    c.width = c.height = 320;
    const g = c.getContext('2d');
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.fillStyle = pal.base; g.fillRect(0, 0, 320, 320);
    for (let i = 0; i < 26; i++) { g.fillStyle = pal.blob; g.beginPath(); g.ellipse(r() * 320, r() * 320, 18 + r() * 26, 10 + r() * 14, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { // grass tufts
      const x = r() * 320, y = r() * 320; g.strokeStyle = pal.tuft; g.lineWidth = 2.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y - 8); g.moveTo(x, y); g.lineTo(x + 1, y - 10); g.moveTo(x, y); g.lineTo(x + 5, y - 7); g.stroke();
    }
    const petals = ['#ffffff', '#ffd6e7', '#fff1a8'];
    for (let i = 0; i < 9; i++) { // five-petal flowers
      const x = r() * 320, y = r() * 320, col = petals[i % 3];
      for (let k = 0; k < 5; k++) { const a = k * 1.2566; g.fillStyle = col; g.beginPath(); g.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4.2, 0, 7); g.fill(); }
      g.fillStyle = '#ffb347'; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill();
    }
    const crumbs = ['#ff7eb6', '#7ec8ff', '#ffe066', '#b18cff'];
    for (let i = 0; i < 22; i++) { // candy crumbs
      g.save(); g.translate(r() * 320, r() * 320); g.rotate(r() * 3); g.fillStyle = crumbs[i % 4];
      g.beginPath(); g.moveTo(-2, -2); g.lineTo(2, -2);
      g.arc(2, 0, 2, -Math.PI / 2, Math.PI / 2);
      g.lineTo(-2, 2); g.arc(-2, 0, 2, Math.PI / 2, Math.PI * 1.5); g.fill(); g.restore();
    }
    return c;
  }
  function joystickInput(joy, radius, deadzone, curve) {
    if (!joy) return null;
    const dx = joy.x - joy.ax, dy = joy.y - joy.ay;
    const distance = Math.hypot(dx, dy);
    const start = Math.min(deadzone, radius - 1);
    if (distance <= start) return null;
    const strength = Math.min(1, (distance - start) / (radius - start)) ** curve;
    const scale = strength / distance;
    return { x: dx * scale, y: dy * scale };
  }

  function drawJoystick(ctx, joy, radius, input) {
    ctx.beginPath();
    ctx.arc(joy.ax, joy.ay, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(joy.ax + (input ? input.x * radius : 0), joy.ay + (input ? input.y * radius : 0), 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fill();
  }

  return { W, H, SPRITE_NAMES, paintGround, joystickInput, drawJoystick };
})();
if (typeof module !== 'undefined' && module.exports) {
  module.exports = meowField;
}
