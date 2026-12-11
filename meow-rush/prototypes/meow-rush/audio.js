'use strict';

const PRIORITY = { start: 2, pop: 0, gem: 1, hurt: 2, upgrade: 3, burst: 1, boss: 3, wave: 1, claw: 1, clear: 4 };
// Leave a short gap after common combat sounds so large waves stay quiet enough.
const PLAY_WINDOW_MS = { start: 745, pop: 440, gem: 320, hurt: 540, upgrade: 485, burst: 330, boss: 520, wave: 360, claw: 270, clear: 660 };
const GAIN = { start: 0.76, pop: 0.32, gem: 0.52, hurt: 0.64, upgrade: 0.8, burst: 0.5, boss: 0.82, wave: 0.48, claw: 0.46, clear: 0.85 };

module.exports = function createSoundPlayer(api) {
  if (typeof api.createInnerAudioContext !== 'function') return undefined;
  let context, current, busyUntil = 0, volume = 1;

  function stop() {
    if (context && current && context.paused !== true) {
      try { context.stop(); } catch (error) { console.warn('小游戏音效停止失败', error); }
    }
    current = undefined;
    busyUntil = 0;
  }

  return {
    stop,
    setVolume(value) {
      volume = value;
      if (context && current) context.volume = volume * GAIN[current];
    },
    play(name) {
      const now = Date.now();
      if (now < busyUntil && PRIORITY[name] <= PRIORITY[current]) return;
      try {
        if (!context) {
          context = api.createInnerAudioContext();
          context.onError(error => {
            console.warn('小游戏音效播放失败', current, error?.errMsg);
            current = undefined;
            busyUntil = 0;
          });
        }
        if (current) stop();
        context.src = 'assets/audio/' + name + '.mp3';
        context.volume = volume * GAIN[name];
        current = name;
        busyUntil = now + PLAY_WINDOW_MS[name];
        context.play();
      } catch (error) {
        current = undefined;
        busyUntil = 0;
        console.warn('小游戏音效初始化失败', error);
      }
    },
  };
};
