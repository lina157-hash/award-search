// A linked tab (#points, #rules…) shows from the first paint instead of 航線查詢 first; app.js showTab takes over.
// Runs right after <main> (see index.html), as a file so the Content-Security-Policy can stay scripts-from-this-site.
(function () { var p = document.getElementById('tab-' + location.hash.slice(1).split('/')[0]); if (p && p.classList.contains('panel')) document.querySelectorAll('main > .panel').forEach(function (s) { s.hidden = s !== p; }); })();
