'use strict';

const startMiniGame = require('./mini-game.js');
const createSoundPlayer = require('./audio.js');

const sidebar = {
  available: false,
  eligible: false,
  onShow(options = {}) {
    this.eligible = options.scene === '021036'
      || (options.launch_from === 'homepage' && options.location === 'sidebar_card');
    if (!tt.checkScene || !tt.navigateToScene) return;
    tt.checkScene({
      scene: 'sidebar',
      success: result => { this.available = result.isExist; },
      fail: () => { this.available = false; },
    });
  },
  open() {
    tt.navigateToScene({
      scene: 'sidebar',
      fail: () => { if (tt.showToast) tt.showToast({ title: '请从抖音首页侧边栏进入游戏', icon: 'none' }); },
    });
  },
};

sidebar.onShow(tt.getLaunchOptionsSync ? tt.getLaunchOptionsSync() : {});
startMiniGame(tt, {
  createAudioContext: tt.getAudioContext ? () => tt.getAudioContext() : null,
  soundPlayer: createSoundPlayer(tt),
  redesigned: true,
  sidebar,
});
