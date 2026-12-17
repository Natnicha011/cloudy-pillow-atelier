(function () {
  var USER_KEY = 'cloudy_user';
  var path = (window.location.pathname || '').split('/').pop().toLowerCase() || 'index.html';

  if (path === 'login.html' || path === 'admin.html') return;

  var isAuthenticated = false;
  try {
    var consoleRole = sessionStorage.getItem('cloudy_admin_session') || '';
    if (consoleRole === 'owner' || consoleRole === 'admin' || consoleRole === 'verified') {
      isAuthenticated = true;
    }
    if (!isAuthenticated) {
      var raw = localStorage.getItem(USER_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed.email === 'string' && parsed.email.trim().length > 0) {
          isAuthenticated = true;
        }
      }
    }
  } catch (e) {
    isAuthenticated = false;
  }

  if (!isAuthenticated) {
    var target = path + (window.location.search || '') + (window.location.hash || '');
    window.location.replace('login.html?mode=register&next=' + encodeURIComponent(target));
  }
})();
