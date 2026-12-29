// Applies the saved theme before first paint (dark is the default).
(function () {
  var theme = 'dark';
  try {
    var saved = window.localStorage.getItem('maplead-theme');
    if (saved === 'light') theme = 'light';
  } catch (error) {
    /* storage may be blocked; keep the default dark theme */
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
