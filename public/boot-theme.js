// 外觀 (siteopts.js): a saved 淺色／深色 applies before the first paint, so the page doesn't flash. Loaded from <head>
// as a file (not inline) so the page's Content-Security-Policy can allow scripts from this site only.
try { var t = JSON.parse(localStorage.getItem('theme')); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) {}
