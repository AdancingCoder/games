'use strict';

const startMiniGame = require('./mini-game.js');

startMiniGame(wx, {
  createAudioContext: wx.createWebAudioContext ? () => wx.createWebAudioContext() : null,
});
