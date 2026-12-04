'use strict';

const { copyFileSync, mkdirSync, readdirSync, statSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseArgs } = require('node:util');

const root = join(__dirname, '..');
const prototype = join(root, 'prototypes', 'meow-rush');
const platforms = {
  wechat: { name: '微信', appid: /^wx[0-9a-f]{16}$/ },
  douyin: { name: '抖音', appid: /^tt[a-z0-9]{18}$/i, requiresAppId: true },
};

function build(defaultPlatform) {
  const { values } = parseArgs({ options: { platform: { type: 'string' }, appid: { type: 'string' } } });
  const target = values.platform ?? defaultPlatform;
  if (!Object.hasOwn(platforms, target)) {
    throw new Error('请使用 --platform wechat 或 --platform douyin。');
  }
  const platform = platforms[target];
  if ((platform.requiresAppId || values.appid !== undefined) && !platform.appid.test(values.appid ?? '')) {
    throw new Error(`请使用 --appid 传入有效的${platform.name}小游戏 AppID。`);
  }

  const sourceDir = join(root, target);
  const output = join(root, 'dist', target);
  const { SPRITE_NAMES } = require(join(prototype, 'field.js'));
  const project = require(join(sourceDir, 'project.config.json'));
  if (values.appid) {
    project.appid = values.appid;
    delete project.isGameTourist;
  }

  const files = [
    [sourceDir, 'game.js'],
    [sourceDir, 'game.json'],
    [prototype, 'config.js'],
    [prototype, 'field.js'],
    [prototype, 'run.js'],
    [prototype, 'meow-game.js'],
    [prototype, 'mini-game.js'],
    ...SPRITE_NAMES.map(name => [prototype, `assets/${name}.png`]),
  ];
  if (target === 'douyin') {
    files.push([sourceDir, 'audio.js']);
    for (const name of readdirSync(join(sourceDir, 'assets', 'audio')).filter(name => name.endsWith('.mp3'))) {
      files.push([sourceDir, `assets/audio/${name}`]);
    }
    mkdirSync(join(output, 'assets', 'audio'), { recursive: true });
  }
  for (const [source, file] of files) statSync(join(source, file));

  mkdirSync(join(output, 'assets'), { recursive: true });
  for (const [source, file] of files) copyFileSync(join(source, file), join(output, file));
  writeFileSync(join(output, 'project.config.json'), JSON.stringify(project, null, 2) + '\n');
  console.log(`${platform.name}小游戏已构建到 ${output}`);
}

function main(defaultPlatform) {
  try {
    build(defaultPlatform);
  } catch (error) {
    console.error(`构建失败 ${error.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();
module.exports = main;
