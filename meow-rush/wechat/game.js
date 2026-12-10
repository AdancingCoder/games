'use strict';

const startMiniGame = require('./mini-game.js');
const createSoundPlayer = require('./audio.js');
const createRewardedAds = require('./rewarded-ads.js');
const { adUnitId } = require('./ad-config.js');

startMiniGame(wx, {
  createAudioContext: wx.createWebAudioContext ? () => wx.createWebAudioContext() : null,
  soundPlayer: createSoundPlayer(wx),
  rewardedAds: createRewardedAds(wx, adUnitId),
  redesigned: true,
});
