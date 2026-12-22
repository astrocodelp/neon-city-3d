// A classic script, loaded before the game module: if a module never arrives, the module
// that would report it never runs, and the loading screen would sit there for ever.
(function () {
  // The desktop app loads from disk: no connection to blame, and no resource entries to show
  // that a slow disk is still busy, so it waits longer.
  var disk = location.protocol === 'file:';
  var MESSAGE = disk ? 'The city could not load. Try again.' : 'The city could not load. Check your connection.';
  var STALL_MS = disk ? 90000 : 25000;
  var done = false;
  var stalled = false;
  var timer = 0;

  // The default buffer (250) is smaller than a full first visit, and js/pwa.js reads it.
  try { performance.setResourceTimingBufferSize(1500); } catch (error) { /* optional */ }

  function show(text) {
    var line = document.getElementById('load-text');
    var box = document.getElementById('loading');
    if (!line || !box) return;
    line.textContent = text;
    if (document.getElementById('boot-retry')) return;
    var button = document.createElement('button');
    button.id = 'boot-retry';
    button.type = 'button';
    button.textContent = 'Try again';
    button.addEventListener('click', function () { location.reload(); });
    line.parentNode.insertBefore(button, line.nextSibling);
  }

  function hide() {
    var button = document.getElementById('boot-retry');
    if (button) button.remove();
    var line = document.getElementById('load-text');
    if (line && line.textContent === MESSAGE) line.textContent = 'Still loading…';
  }

  // Anything arriving restarts the clock, so a slow load is not called a failure.
  function arm() {
    clearTimeout(timer);
    if (done) return;
    timer = setTimeout(function () { stalled = true; show(MESSAGE); }, STALL_MS);
  }

  function stop() {
    done = true;
    clearTimeout(timer);
    window.removeEventListener('error', onError, true);
  }

  // Called by resource entries and by the game itself, which also sees bytes mid-file.
  function progress() {
    if (done) return;
    if (stalled) { stalled = false; hide(); }
    arm();
  }

  function onError(event) {
    var target = event.target;
    var script = target && target.tagName === 'SCRIPT';
    // A module that fails to parse or run reports on the window, with its file name.
    var broken = !script && /\/js\/[^/]+\.js/.test(event.filename || '');
    if (script || broken) show(MESSAGE);
  }

  window.addEventListener('error', onError, true);
  try {
    new PerformanceObserver(progress).observe({ type: 'resource' });
  } catch (error) { /* the game's own progress() calls still count */ }
  arm();

  window.__neonBoot = {
    progress: progress,
    ready: function () { stop(); var button = document.getElementById('boot-retry'); if (button) button.remove(); },
    fail: function (text) { stop(); show(text || MESSAGE); },
  };
})();
