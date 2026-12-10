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
  const { values } = parseArgs({ options: { platform: { type: 'string' }, appid: { type: 'string' }, 'rewarded-ad-unit': { type: 'string' } } });
  const target = values.platform ?? defaultPlatform;
  if (!Object.hasOwn(platforms, target)) {
    throw new Error('请使用 --platform wechat 或 --platform douyin。');
  }
  const platform = platforms[target];
  const adUnitId = values['rewarded-ad-unit'];
  if ((platform.requiresAppId || values.appid !== undefined) && !platform.appid.test(values.appid ?? '')) {
    throw new Error(`请使用 --appid 传入有效的${platform.name}小游戏 AppID。`);
  }
  if (adUnitId !== undefined && (target !== 'wechat' || !/^adunit-[a-z0-9]+$/i.test(adUnitId))) {
    throw new Error('--rewarded-ad-unit 需要微信激励视频广告位 ID。');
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
    [prototype, 'audio.js'],
    ...SPRITE_NAMES.map(name => [prototype, `assets/${name}.png`]),
    ...readdirSync(join(prototype, 'assets', 'audio')).filter(name => name.endsWith('.mp3'))
      .map(name => [prototype, `assets/audio/${name}`]),
  ];
  if (target === 'wechat') files.push([sourceDir, 'rewarded-ads.js']);
  for (const [source, file] of files) statSync(join(source, file));

  mkdirSync(join(output, 'assets', 'audio'), { recursive: true });
  for (const [source, file] of files) copyFileSync(join(source, file), join(output, file));
  if (target === 'wechat') writeFileSync(join(output, 'ad-config.js'), `module.exports = ${JSON.stringify({ adUnitId: adUnitId ?? '' })};\n`);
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
