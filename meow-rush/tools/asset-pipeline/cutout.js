#!/usr/bin/env node
/**
 * 纯色底素材抠图：把 igp 生成的纯色背景图转成裁好边的透明 PNG。
 *
 * 用法: node cutout.js <输入.png> <输出.png> [--size 256]
 *
 * 步骤：取四角中位色作为背景色 → 按颜色距离抠透明（带柔边）→ 去溢色 →
 * 清掉右下角水印文字 → 裁到内容包围盒（留边）→ 可选用 ffmpeg 缩放到最长边 size。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { PNG } = require('pngjs');

/** 与背景色距离小于 INNER 的像素全透明，大于 OUTER 的完全保留，中间线性过渡。 */
const KEY_INNER = 60;
const KEY_OUTER = 130;
/** 右下角水印区域（占整图比例），抠图前直接清成透明。 */
const WATERMARK_W = 0.14;
const WATERMARK_H = 0.045;
/** 裁剪时四周保留的透明边距（像素）。 */
const CROP_PADDING = 8;
/** 判定"有内容"的最低 alpha。 */
const ALPHA_THRESHOLD = 16;

function parseArgs(argv) {
  const [input, output, ...rest] = argv;
  if (!input || !output) {
    throw new Error('用法: node cutout.js <输入.png> <输出.png> [--size 256]');
  }
  const sizeIdx = rest.indexOf('--size');
  const size = sizeIdx >= 0 ? Number(rest[sizeIdx + 1]) : null;
  if (size !== null && !(size > 0)) throw new Error('--size 必须是正整数');
  return { input, output, size };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** 取四个角各 16x16 区域的中位色作为背景色，比单点采样抗噪。 */
function sampleBackground(png) {
  const { width, height, data } = png;
  const r = [], g = [], b = [];
  const block = 16;
  const corners = [[0, 0], [width - block, 0], [0, height - block - Math.ceil(height * WATERMARK_H)]];
  for (const [cx, cy] of corners) {
    for (let y = cy; y < cy + block; y++) {
      for (let x = cx; x < cx + block; x++) {
        const i = (y * width + x) * 4;
        r.push(data[i]); g.push(data[i + 1]); b.push(data[i + 2]);
      }
    }
  }
  return [median(r), median(g), median(b)];
}

function keyOut(png, bg) {
  const { width, height, data } = png;
  const [br, bgG, bb] = bg;
  const greenDominant = bgG > br && bgG > bb;
  const wmX = Math.floor(width * (1 - WATERMARK_W));
  const wmY = Math.floor(height * (1 - WATERMARK_H));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (x >= wmX && y >= wmY) { data[i + 3] = 0; continue; }
      const dr = data[i] - br, dg = data[i + 1] - bgG, db = data[i + 2] - bb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      let alpha = 255;
      if (dist <= KEY_INNER) alpha = 0;
      else if (dist < KEY_OUTER) alpha = Math.round(255 * (dist - KEY_INNER) / (KEY_OUTER - KEY_INNER));
      data[i + 3] = alpha;
      // 去溢色：半透明边缘上背景色的残留压回去，避免描边外一圈发绿/发紫
      if (alpha > 0 && alpha < 255) {
        if (greenDominant) data[i + 1] = Math.min(data[i + 1], Math.max(data[i], data[i + 2]));
        else data[i] = Math.min(data[i], data[i + 1] + 40), data[i + 2] = Math.min(data[i + 2], data[i + 1] + 40);
      }
    }
  }
}

function contentBounds(png) {
  const { width, height, data } = png;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > ALPHA_THRESHOLD) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error('抠图后没有剩下任何内容，检查背景色是否和主体太接近');
  return {
    x: Math.max(0, minX - CROP_PADDING),
    y: Math.max(0, minY - CROP_PADDING),
    w: Math.min(width, maxX + CROP_PADDING + 1) - Math.max(0, minX - CROP_PADDING),
    h: Math.min(height, maxY + CROP_PADDING + 1) - Math.max(0, minY - CROP_PADDING),
  };
}

function crop(png, box) {
  const out = new PNG({ width: box.w, height: box.h });
  PNG.bitblt(png, out, box.x, box.y, box.w, box.h, 0, 0);
  return out;
}

function resizeWithFfmpeg(file, size) {
  const tmp = file.replace(/\.png$/i, '.tmp.png');
  const scale = `scale='if(gt(iw,ih),${size},-1)':'if(gt(iw,ih),-1,${size})':flags=lanczos`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', scale, tmp]);
  fs.renameSync(tmp, file);
}

function main() {
  const { input, output, size } = parseArgs(process.argv.slice(2));
  const png = PNG.sync.read(fs.readFileSync(input));
  const bg = sampleBackground(png);
  keyOut(png, bg);
  const result = crop(png, contentBounds(png));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, PNG.sync.write(result));
  if (size) resizeWithFfmpeg(output, size);
  console.log(`${path.basename(input)} → ${output}  bg=rgb(${bg.join(',')})  ${result.width}x${result.height}${size ? ` → max ${size}px` : ''}`);
}

try {
  main();
} catch (err) {
  console.error(`抠图失败: ${err.message}`);
  process.exit(1);
}
