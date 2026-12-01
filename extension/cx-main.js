// 機票搜索雷達 國泰查詢外掛: runs in the page's own world on book.cathaypacific.com. It waits for a job from cx-bridge.js
// (only for the tab the extension opened from 機票搜索雷達), takes the search session this page already has
// (window.requestParams) and asks Cathay for one day at a time, slowly, one request at a time. Each day goes back to
// cx-bridge.js and on to the 機票搜索雷達 tab. It never logs in, never reads a password and sends nothing anywhere else.
/* global ASR_CX */
(function () {
  if (window.__asrCxMain) return;
  window.__asrCxMain = true;
  var TAG = 'asr-cx';
  var up = function (msg) { window.postMessage(Object.assign({ tag: TAG, dir: 'up' }, msg), location.origin); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  // 1.2–2 s between days: slower than a person paging through the calendar quickly, gentler on Cathay.
  var pause = function () { return sleep(1200 + Math.floor(Math.random() * 800)); };
  var session = null;

  function capture() {
    var rp = window.requestParams;
    if (rp) {
      try { var p = typeof rp === 'string' ? JSON.parse(rp) : rp; if (p && p.TAB_ID) return p; } catch (e) { /* next */ }
    }
    for (var i = 0; i < document.scripts.length; i++) {
      var t = document.scripts[i].textContent || '';
      if (t.indexOf('requestParams') < 0) continue;
      var x = ASR_CX.cxExtractParams(t);
      if (x && x.TAB_ID) return x;
    }
    var tab = document.querySelector('input[name="TAB_ID"]');
    if (tab && tab.value) {
      var params = { TAB_ID: tab.value };
      var form = tab.closest('form');
      if (form) for (var j = 0; j < form.elements.length; j++) { var el = form.elements[j]; if (el.name && el.value) params[el.name] = el.value; }
      return params;
    }
    return null;
  }
  async function waitSession(ms) {
    var end = Date.now() + ms;
    while (Date.now() < end) {
      var p = capture();
      if (p) return p;
      await sleep(500);
    }
    return null;
  }
  // An expired TAB_ID: ask for a new one with the session's ENC, as Cathay's own page does.
  async function refresh() {
    if (!session || !session.ENC) return false;
    try {
      var body = new URLSearchParams({ SERVICE_ID: '1', LANGUAGE: 'TW', EMBEDDED_TRANSACTION: 'AirAvailabilityServlet', SITE: 'CXAWCXAW', ENC: session.ENC, ENCT: '2', ENTRYCOUNTRY: '', ENTRYLANGUAGE: '' });
      var res = await fetch(ASR_CX.CX_AVAILABILITY, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString() });
      var p = ASR_CX.cxExtractParams(await res.text());
      if (p && p.TAB_ID) { session = p; return true; }
    } catch (e) { /* fall through */ }
    return false;
  }
  function post(o, d, date) {
    return fetch(ASR_CX.CX_AVAILABILITY + '?TAB_ID=' + encodeURIComponent(session.TAB_ID), {
      method: 'POST', credentials: 'include',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json, text/plain, */*' },
      body: ASR_CX.cxBuildParams(session, o, d, date),
    });
  }
  // One day → rows, or null when Cathay didn't answer with data (expired session, bot check, error page).
  async function day(o, d, date) {
    var res = await post(o, d, date);
    if (res.status === 404 || res.status >= 300) {
      if (!(await refresh())) return null;
      res = await post(o, d, date);
    }
    if (!res.ok) return null;
    var data;
    try { data = await res.json(); } catch (e) { return null; }
    var rows = ASR_CX.cxParseResponse(data, o, d, date);
    var keys = ASR_CX.cxMilesKeys(rows);
    var info = {};
    if (keys.length) {
      try {
        var mr = await fetch(ASR_CX.CX_MILES_INFO, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', accept: 'application/json, text/plain, */*' }, body: JSON.stringify({ milesInfoList: keys }) });
        if (mr.ok) info = (await mr.json()).milesInfo || {};
      } catch (e) { /* seats without miles */ }
    }
    return ASR_CX.cxApplyMiles(rows, info);
  }
  function addDays(iso, n) {
    var t = new Date(iso + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }

  var running = false;
  async function run(job) {
    if (running) return;
    running = true;
    session = await waitSession(25000);
    if (!session) { running = false; up({ type: 'need-session' }); return; }
    up({ type: 'started' });
    var fails = 0;
    for (var i = 0; i < job.days; i++) {
      var date = addDays(job.date, i);
      if (i) await pause();
      var rows = null;
      try { rows = await day(job.from, job.to, date); } catch (e) { rows = null; }
      if (rows === null) {
        fails += 1;
        up({ type: 'day', date: date, failed: true, i: i + 1, n: job.days });
        // Three days in a row with no answer: Cathay is blocking or the session ended, so stop rather than push on.
        if (fails >= 3) { running = false; up({ type: 'stopped', reason: 'blocked', date: date }); return; }
        continue;
      }
      fails = 0;
      up({ type: 'day', date: date, rows: rows, i: i + 1, n: job.days });
    }
    running = false;
    up({ type: 'done' });
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.tag !== TAG || e.data.dir !== 'down') return;
    if (e.data.type === 'job' && e.data.job) run(e.data.job);
    else if (e.data.type === 'ping') up({ type: 'main-ready' });
  });
  up({ type: 'main-ready' });
})();
