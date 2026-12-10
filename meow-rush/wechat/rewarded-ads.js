'use strict';

const OPEN_TIMEOUT_MS = 8000;
const CLOSE_TIMEOUT_MS = 120000;

module.exports = function createRewardedAds(api, adUnitId) {
  if (!adUnitId || typeof api.createRewardedVideoAd !== 'function') return undefined;
  let ad;
  try {
    const { SDKVersion } = api.getAppBaseInfo?.() || api.getSystemInfoSync?.() || {};
    if (SDKVersion) {
      const [major, minor] = SDKVersion.split('.').map(Number);
      if (major < 2 || (major === 2 && minor < 1)) return undefined;
    }
    ad = api.createRewardedVideoAd({ adUnitId, disableFallbackSharePage: true });
  } catch (error) {
    console.warn('激励视频初始化失败', error);
    return undefined;
  }
  if (!ad || typeof ad.onLoad !== 'function' || typeof ad.onError !== 'function'
    || typeof ad.onClose !== 'function' || typeof ad.show !== 'function') return undefined;

  let ready = false, pending;
  function finish(request, result) {
    if (pending !== request) return;
    clearTimeout(request.timer);
    pending = undefined;
    request.resolve(result);
  }

  ad.onLoad(result => { ready = !result?.useFallbackSharePage; });
  ad.onError(() => {
    ready = false;
    if (pending) finish(pending, pending.shown ? 'closed' : 'unavailable');
  });
  ad.onClose(result => {
    if (pending) finish(pending, result?.isEnded === true ? 'completed' : 'closed');
  });

  return {
    get ready() { return ready && !pending; },
    async watch() {
      if (!ready || pending) return 'unavailable';
      ready = false;
      return new Promise(resolve => {
        const request = { resolve, shown: false };
        pending = request;
        request.timer = setTimeout(() => finish(request, 'unavailable'), OPEN_TIMEOUT_MS);
        const openFailed = () => {
          finish(request, 'unavailable');
          if (!pending && typeof ad.load === 'function') Promise.resolve().then(() => ad.load()).catch(() => {});
        };
        try {
          Promise.resolve(ad.show()).then(() => {
            if (pending !== request) return;
            request.shown = true;
            clearTimeout(request.timer);
            request.timer = setTimeout(() => finish(request, 'closed'), CLOSE_TIMEOUT_MS);
          }, openFailed);
        } catch { openFailed(); }
      });
    },
  };
};
