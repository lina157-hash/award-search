// gf.html: reads the Google 航班 page that the bookmark sent (?u=, ?title=, ?v=) and goes on to the matching 航線查詢.
(function () {
  var q = new URLSearchParams(location.search);
  var page = { title: q.get('title') || '' };
  try { page.v = JSON.parse(q.get('v') || '[]'); } catch (e) { page.v = []; }
  if (!Array.isArray(page.v)) page.v = [];
  var target = '/#search';
  try {
    var today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    target = GF.searchTarget(GF.parseGoogleFlights(q.get('u') || '', page, today), today);
  } catch (e) { target = '/#gf?'; }
  document.getElementById('msg').innerHTML = '正在前往機票搜索雷達…<br><small><a href="' + target.replace(/"/g, '&quot;') + '">沒有自動跳轉請點這裡</a></small>';
  location.replace(target);
})();
