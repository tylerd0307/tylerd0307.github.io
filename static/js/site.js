// site.js: small interactions and analytics events, loaded on every page.

(function () {
  // ---------- analytics ----------
  // track() sends an event to posthog when it's set up (see content/site.yaml).
  // without a posthog key, window.posthog doesn't exist and track() does nothing.
  window.track = function (event, props) {
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(event, props || {});
    }
  };

  // standalone case study pages carry data-project on <body>: count one open per visit
  // (case studies opened in the home page's panel are counted by panel.js)
  const project = document.body.dataset.project;
  if (project) window.track('case_study_opened', { project: project, via: 'page' });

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
    } else if (link.host && link.host !== location.host) {
      window.track('outbound_click', { url: link.href, label: link.dataset.label || link.textContent.trim() });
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
