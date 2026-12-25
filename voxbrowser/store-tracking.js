(function () {
  var pendingHref = null;
  var FLUSH_DELAY_MS = 200;
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  var UTM_STORAGE_KEY = 'vox_utm_params';

  function getUtmParams() {
    var result = {};
    try {
      var stored = window.sessionStorage && window.sessionStorage.getItem(UTM_STORAGE_KEY);
      if (stored) {
        var parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          for (var s = 0; s < UTM_KEYS.length; s++) {
            var sk = UTM_KEYS[s];
            if (typeof parsed[sk] === 'string' && parsed[sk]) {
              result[sk] = parsed[sk];
            }
          }
        }
      }
    } catch (err) {
      // Ignore storage access errors.
    }

    var search = window.location && window.location.search;
    if (search && typeof URLSearchParams === 'function') {
      var params = new URLSearchParams(search);
      var updated = false;
      for (var i = 0; i < UTM_KEYS.length; i++) {
        var k = UTM_KEYS[i];
        var v = params.get(k);
        if (v) {
          result[k] = v.slice(0, 128);
          updated = true;
        }
      }
      if (updated) {
        try {
          if (window.sessionStorage) {
            window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(result));
          }
        } catch (err) {
          // Ignore storage write errors.
        }
      }
    }
    return result;
  }

  function hasUtms(utms) {
    for (var i = 0; i < UTM_KEYS.length; i++) {
      if (utms[UTM_KEYS[i]]) return true;
    }
    return false;
  }

  function sanitizeCampaignToken(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
  }

  function decorateStoreUrl(href, utms) {
    if (!href || !hasUtms(utms)) return href;
    try {
      var url = new URL(href);
      if (href.indexOf('play.google.com/store/apps/details') !== -1) {
        if (!url.searchParams.has('referrer')) {
          var refParts = [];
          for (var i = 0; i < UTM_KEYS.length; i++) {
            var k = UTM_KEYS[i];
            if (utms[k]) {
              refParts.push(encodeURIComponent(k) + '=' + encodeURIComponent(utms[k]));
            }
          }
          if (refParts.length > 0) {
            url.searchParams.set('referrer', refParts.join('&'));
          }
        }
        return url.toString();
      }
      if (href.indexOf('apps.apple.com') !== -1) {
        var token = sanitizeCampaignToken(utms.utm_campaign || utms.utm_source);
        if (token && !url.searchParams.has('ct')) {
          url.searchParams.set('ct', token);
        }
        if (!url.searchParams.has('mt')) {
          url.searchParams.set('mt', '8');
        }
        return url.toString();
      }
    } catch (err) {
      return href;
    }
    return href;
  }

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

  function decorateAllStoreLinks(utms) {
    if (!hasUtms(utms)) return;
    var links = document.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      if (detectStore(link.href)) {
        var next = decorateStoreUrl(link.href, utms);
        if (next && next !== link.href) {
          link.href = next;
        }
      }
    }
  }

  function highlightPlatformStore() {
    var preferred = detectPlatform();
    if (!preferred) return;
    var containers = document.querySelectorAll('[data-store-actions]');
    for (var c = 0; c < containers.length; c++) {
      var container = containers[c];
      var buttons = container.querySelectorAll('[data-store]');
      var preferredBtn = container.querySelector('[data-store="' + preferred + '"]');
      if (!preferredBtn) continue;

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
  }

  var activeUtms = getUtmParams();

  function onReady() {
    highlightPlatformStore();
    decorateAllStoreLinks(activeUtms);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }

  window.addEventListener('pageshow', function () {
    pendingHref = null;
  });

  document.addEventListener('click', function (e) {
    var target = e.target;
    var link = target && target.closest ? target.closest('a[href]') : null;
    if (!link) return;

    var store = detectStore(link.href);
    if (!store) return;

    activeUtms = getUtmParams();
    var href = decorateStoreUrl(link.href, activeUtms);
    if (href !== link.href) {
      link.href = href;
    }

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
        var eventData = {
          store: store.gaStore,
          link_url: href,
          link_text: linkText,
          page_path: window.location.pathname,
          transport_type: 'beacon'
        };
        if (activeUtms.utm_source) eventData.utm_source = activeUtms.utm_source;
        if (activeUtms.utm_campaign) eventData.utm_campaign = activeUtms.utm_campaign;
        window.gtag('event', 'store_link_click', eventData);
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
