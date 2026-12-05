// site.js: small interactions and analytics events, loaded on every page.

(function () {
  // ---------- analytics ----------
  // track() sends an event to PostHog when the shared browser client is configured.
  // Without a client, track() does nothing.
  window.track = function (event, props) {
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(event, props || {});
    }
  };

  // posthogLog() only exports the structured lines this site deliberately adds.
  // It does not forward existing browser console output.
  window.posthogLog = function (level, message, attributes) {
    const logger = window.posthog && window.posthog.logger;
    if (logger && typeof logger[level] === 'function') {
      logger[level](message, attributes || {});
    }
  };


  // one click listener for the whole page (event delegation)
  document.addEventListener('click', function (e) {
    const link = e.target.closest('a');
    if (!link) return;

    if (link.hasAttribute('data-replay')) {
      // "replay intro": load the home page with #replay-intro, which tells the intro to play again
      e.preventDefault();
      if (location.pathname === '/') {
        history.replaceState(null, '', '/#replay-intro');
        location.reload();
      } else {
        location.href = '/#replay-intro';
      }
    } else if (link.hasAttribute('data-resume')) {
      window.track('resume_downloaded', { location: link.dataset.resume });
    } else if (link.protocol === 'mailto:') {
      window.track('contact_email_clicked', { location: link.dataset.contactLocation });
    } else if (link.host && link.host !== location.host) {
      window.track('outbound_click', {
        destination_domain: link.hostname,
        link_label: link.dataset.label || 'unlabeled',
      });
    }
  });

  // ---------- header border once the page scrolls ----------
  const header = document.querySelector('.site-header');
  const on_scroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
  window.addEventListener('scroll', on_scroll, { passive: true });
  on_scroll();

  // ---------- reveal on scroll ----------
  const reveal_items = document.querySelectorAll('[data-reveal]');
  if (!('IntersectionObserver' in window)) {
    reveal_items.forEach(function (el) { el.classList.add('is-visible'); });
    return;
  }
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);  // reveal once, then stop watching
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  reveal_items.forEach(function (el) { observer.observe(el); });
})();
