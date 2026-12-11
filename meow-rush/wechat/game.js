'use strict';

const startMiniGame = require('./mini-game.js');
const createSoundPlayer = require('./audio.js');
const createRewardedAds = require('./rewarded-ads.js');
const { adUnitId } = require('./ad-config.js');

const platform = (wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync?.())?.platform;
wx.onShareAppMessage?.(() => ({ title: '橘猫冲出糖果潮' }));
wx.showShareMenu?.({ fail: error => console.warn('微信转发菜单未启用', error?.errMsg) });

startMiniGame(wx, {
  desktop: platform === 'windows' || platform === 'mac',
  createAudioContext: wx.createWebAudioContext ? () => wx.createWebAudioContext() : null,
  soundPlayer: createSoundPlayer(wx),
  rewardedAds: createRewardedAds(wx, adUnitId),
  redesigned: true,
});
