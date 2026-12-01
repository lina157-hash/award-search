// 機票搜索雷達 國泰查詢外掛: the extension's side on 機票搜索雷達. It tells the page the extension is here
// (<html data-asr-ext="version">), passes the page's 「查國泰」 request to the background and each answer back.
(function () {
  var TAG_IN = 'asr-site';
  var TAG_OUT = 'asr-ext';
  // At document_start the <html> element may not exist yet: mark it as soon as it does (cxext.js watches for the mark).
  var mark = function () { if (document.documentElement) document.documentElement.dataset.asrExt = chrome.runtime.getManifest().version; return Boolean(document.documentElement); };
  if (!mark()) {
    var mo = new MutationObserver(function () { if (mark()) mo.disconnect(); });
    mo.observe(document, { childList: true });
  }
  var out = function (msg) { window.postMessage(Object.assign({ tag: TAG_OUT }, msg), location.origin); };

  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.tag !== TAG_IN) return;
    if (e.data.type === 'cx-search') {
      chrome.runtime.sendMessage({ type: 'cx-search', job: e.data.job }, function (res) {
        if (chrome.runtime.lastError) { out({ type: 'cx-error', reason: 'extension' }); return; }
        out(res && res.ok ? { type: 'cx-queued' } : { type: 'cx-error', reason: (res && res.reason) || 'extension' });
      });
    } else if (e.data.type === 'cx-cancel') {
      chrome.runtime.sendMessage({ type: 'cx-cancel' });
    }
  });
  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && typeof msg.type === 'string' && msg.type.indexOf('cx-') === 0) out(msg);
  });
})();
