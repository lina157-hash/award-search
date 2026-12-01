// 機票搜索雷達 國泰查詢外掛: the background. When 機票搜索雷達 asks (site-bridge.js), it opens one Cathay award search
// in a background tab for that route and day, hands the job to that tab (cx-bridge.js), forwards each day back to
// the 機票搜索雷達 tab and closes the Cathay tab when it's done. One search at a time.
/* global ASR_CX */
importScripts('cx-core.js');

var KEY = 'job';
var load = function () { return chrome.storage.session.get(KEY).then(function (x) { return x[KEY] || null; }); };
var save = function (j) { return j ? chrome.storage.session.set({ [KEY]: j }) : chrome.storage.session.remove(KEY); };
var toSite = function (j, msg) { if (j && j.siteTab != null) chrome.tabs.sendMessage(j.siteTab, msg).catch(function () {}); };

// A request from the page: a route of two airport codes, a start day (today or later) and 1–31 days.
function validJob(x) {
  if (!x || !/^[A-Z]{3}$/.test(x.from) || !/^[A-Z]{3}$/.test(x.to) || x.from === x.to) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return null;
  var days = Math.floor(Number(x.days));
  if (!(days >= 1 && days <= 31)) return null;
  return { from: x.from, to: x.to, date: x.date, days: days };
}

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg || typeof msg.type !== 'string') return false;
  var tabId = sender.tab && sender.tab.id;
  (async function () {
    var j = await load();
    if (msg.type === 'cx-search') {
      var job = validJob(msg.job);
      if (!job) { reply({ ok: false, reason: 'bad-job' }); return; }
      if (j) { // an older search: drop it (its tab too) so a stuck one never blocks the next
        await save(null);
        if (j.cxTab != null) chrome.tabs.remove(j.cxTab).catch(function () {});
        toSite(j, { type: 'cx-stopped', reason: 'replaced' });
      }
      var tab = await chrome.tabs.create({ url: ASR_CX.cxSessionUrl(job.from, job.to, job.date), active: false });
      await save({ job: job, siteTab: tabId, cxTab: tab.id, at: Date.now() });
      reply({ ok: true });
    } else if (msg.type === 'cx-cancel') {
      if (j && j.siteTab === tabId) {
        if (j.cxTab != null) chrome.tabs.remove(j.cxTab).catch(function () {});
        await save(null);
      }
      reply({ ok: true });
    } else if (msg.type === 'cx-hello') {
      reply({ job: j && j.cxTab === tabId ? j.job : null });
    } else if (j && j.cxTab === tabId) {
      // From the Cathay tab: pass it on; finish on done or stopped; on need-session show the tab so the person can
      // sign in or pass Cathay's check, and the search carries on there.
      toSite(j, msg);
      if (msg.type === 'cx-need-session') {
        chrome.tabs.update(tabId, { active: true }).catch(function () {});
        if (sender.tab && sender.tab.windowId != null) chrome.windows.update(sender.tab.windowId, { focused: true }).catch(function () {});
      } else if (msg.type === 'cx-done' || msg.type === 'cx-stopped') {
        await save(null);
        if (msg.type === 'cx-done') chrome.tabs.remove(tabId).catch(function () {});
      }
      reply({ ok: true });
    } else reply({ ok: false });
  })();
  return true;
});

// The Cathay tab closed before the end, or the 機票搜索雷達 tab went away.
chrome.tabs.onRemoved.addListener(function (tabId) {
  load().then(function (j) {
    if (!j) return;
    if (j.cxTab === tabId) { toSite(j, { type: 'cx-stopped', reason: 'closed' }); save(null); }
    else if (j.siteTab === tabId) { if (j.cxTab != null) chrome.tabs.remove(j.cxTab).catch(function () {}); save(null); }
  });
});
