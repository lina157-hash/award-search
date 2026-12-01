// 機票搜索雷達 國泰查詢外掛: the extension's side on book.cathaypacific.com. It asks the background whether this tab is
// one it opened for a 機票搜索雷達 search; only then does it hand the job to cx-main.js (the page's own world) and pass
// each day it reads back to the background. On any other Cathay tab it does nothing.
(function () {
  var TAG = 'asr-cx';
  var job = null;
  var sent = false;
  var down = function (msg) { window.postMessage(Object.assign({ tag: TAG, dir: 'down' }, msg), location.origin); };
  var give = function () { if (job && !sent) { sent = true; down({ type: 'job', job: job }); } };

  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.tag !== TAG || e.data.dir !== 'up') return;
    var m = e.data;
    if (m.type === 'main-ready') { give(); return; }
    if (!job) return;
    var out = { type: 'cx-' + m.type };
    ['date', 'rows', 'failed', 'i', 'n', 'reason'].forEach(function (k) { if (m[k] !== undefined) out[k] = m[k]; });
    try { chrome.runtime.sendMessage(out); } catch (err) { /* extension reloaded */ }
  });

  chrome.runtime.sendMessage({ type: 'cx-hello' }, function (res) {
    if (chrome.runtime.lastError || !res || !res.job) return;
    job = res.job;
    down({ type: 'ping' }); // cx-main.js answers main-ready (also on its own when it loads later), then gets the job
  });
})();
