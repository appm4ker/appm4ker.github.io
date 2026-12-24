(function () {
  var pendingHref = null;
  var FLUSH_DELAY_MS = 200;

  function detectStore(href) {
    if (!href) return null;
    if (href.indexOf('play.google.com/store/apps/details') !== -1) {
      return {
        gaStore: 'google_play',
        redditCustomEvent: 'google_play_click'
      };
    }
    if (href.indexOf('apps.apple.com') !== -1) {
      return {
        gaStore: 'apple_app_store',
        redditCustomEvent: 'app_store_click'
      };
    }
    return null;
  }

  function detectPlatform() {
    var ua = (navigator && navigator.userAgent) || '';
    var platform = (navigator && navigator.platform) || '';
    var maxTouchPoints = (navigator && navigator.maxTouchPoints) || 0;
    if (/iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) {
      return 'apple_app_store';
    }
    if (/Android/i.test(ua)) {
      return 'google_play';
    }
    return null;
  }

  function highlightPlatformStore() {
    var container = document.querySelector('[data-store-actions]');
    if (!container) return;
    var preferred = detectPlatform();
    if (!preferred) return;

    var buttons = container.querySelectorAll('[data-store]');
    var preferredBtn = container.querySelector('[data-store="' + preferred + '"]');
    if (!preferredBtn) return;

    if (container.firstChild !== preferredBtn) {
      container.insertBefore(preferredBtn, container.firstChild);
    }

    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      if (btn === preferredBtn) {
        btn.classList.remove('secondary');
        btn.setAttribute('data-recommended', 'true');
      } else {
        btn.classList.add('secondary');
        btn.removeAttribute('data-recommended');
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', highlightPlatformStore);
  } else {
    highlightPlatformStore();
  }

  window.addEventListener('pageshow', function () {
    pendingHref = null;
  });

  document.addEventListener('click', function (e) {
    var target = e.target;
    var link = target && target.closest ? target.closest('a[href]') : null;
    if (!link) return;

    var href = link.href;
    var store = detectStore(href);
    if (!store) return;

    var shouldIntercept = !(
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0 ||
      (link.target && link.target !== '_self') ||
      e.defaultPrevented
    );

    if (pendingHref && pendingHref === href) {
      if (shouldIntercept) e.preventDefault();
      return;
    }

    var linkText = (link.textContent || '').replace(/\s+/g, ' ').trim();

    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'store_link_click', {
          store: store.gaStore,
          link_url: href,
          link_text: linkText,
          page_path: window.location.pathname,
          transport_type: 'beacon'
        });
      }
    } catch (err) {
      // Ignore analytics errors so store navigation is never blocked.
    }

    try {
      if (typeof window.rdt === 'function') {
        window.rdt('track', 'Lead');
        window.rdt('track', 'Custom', {
          customEventName: store.redditCustomEvent
        });
      }
    } catch (err) {
      // Ignore pixel errors so store navigation is never blocked.
    }

    if (!shouldIntercept) return;

    e.preventDefault();
    pendingHref = href;
    setTimeout(function () {
      pendingHref = null;
      window.location.assign(href);
    }, FLUSH_DELAY_MS);
  });
})();
