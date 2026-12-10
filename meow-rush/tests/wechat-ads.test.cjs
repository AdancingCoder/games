'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const createRewardedAds = require('../wechat/rewarded-ads.js');

function sdk({ rejectShow = false } = {}) {
  const events = {};
  const calls = { show: 0, load: 0 };
  const api = {
    createRewardedVideoAd(options) {
      calls.options = options;
      return {
        onLoad(fn) { events.load = fn; },
        onClose(fn) { events.close = fn; },
        onError(fn) { events.error = fn; },
        async show() {
          calls.show++;
          if (rejectShow) throw new Error('No inventory');
        },
        async load() { calls.load++; },
      };
    },
  };
  return { api, calls, events };
}

test('WeChat rewards require a loaded video and an explicit completed close callback', async () => {
  const { api, calls, events } = sdk();
  const ads = createRewardedAds(api, 'adunit-test');
  assert.deepEqual(calls.options, { adUnitId: 'adunit-test', disableFallbackSharePage: true });
  assert.equal(ads.ready, false);
  events.load({ useFallbackSharePage: true });
  assert.equal(await ads.watch(), 'unavailable');
  assert.equal(calls.show, 0);

  for (const [close, result] of [[{ isEnded: false }, 'closed'], [undefined, 'closed'], [{ isEnded: true }, 'completed']]) {
    events.load();
    const pending = ads.watch();
    assert.equal(await ads.watch(), 'unavailable');
    events.close(close);
    events.close({ isEnded: true });
    assert.equal(await pending, result);
    assert.equal(ads.ready, false);
  }
  assert.equal(calls.show, 3);
});

test('a failed WeChat ad opens no reward and can load again', async () => {
  const { api, calls, events } = sdk({ rejectShow: true });
  assert.equal(createRewardedAds(api, ''), undefined);
  assert.equal(createRewardedAds({ ...api, getAppBaseInfo: () => ({ SDKVersion: '2.0.4' }) }, 'adunit-test'), undefined);
  assert.equal(calls.options, undefined);
  const ads = createRewardedAds(api, 'adunit-test');
  events.load();
  events.error({ errCode: 1004 });
  assert.equal(await ads.watch(), 'unavailable');
  assert.equal(calls.show, 0);
  events.load();
  assert.equal(await ads.watch(), 'unavailable');
  assert.equal(calls.load, 1);
  assert.equal(ads.ready, false);
});
