// panel.js: case studies open in a slide-over panel instead of a new page.
//
// each card is still a real link to /work/<slug>/, so ctrl/cmd-click, middle-click, or a browser
// without javascript just opens the standalone page. while the panel is open the address shows
// #<slug>, so the link can be shared, and the browser's back button closes the panel.

(function () {
  const root = document.documentElement;
  const panel = document.querySelector('.panel');
  if (!panel || typeof panel.showModal !== 'function') return;  // very old browsers: plain links

  const body = panel.querySelector('.panel-body');
  const count = panel.querySelector('.panel-count');
  const cards = Array.from(document.querySelectorAll('.card[data-slug]'));
  const slugs = cards.map(function (card) { return card.dataset.slug; });
  let current = -1;
  let pushed = false;        // did opening the panel add an entry to the browser history?
  let closing = false;
  let closed_by_us = false;

  // put case study number `index` into the panel. direction: 1 = next, -1 = previous, 0 = no slide.
  function show(index, direction) {
    const slug = slugs[index];
    const template = document.getElementById('case-' + slug);
    if (!template) return;
    const swap = function () {
      body.replaceChildren(template.content.cloneNode(true));
      body.scrollTop = 0;
      body.classList.remove('is-leaving');
      panel.setAttribute('aria-labelledby', 'case-title-' + slug);
      count.textContent = (index + 1) + ' of ' + slugs.length;
    };
    if (direction && body.firstElementChild) {
      body.style.setProperty('--leave', direction > 0 ? '-14px' : '14px');
      body.classList.add('is-leaving');   // the old write-up slides away first
      setTimeout(swap, 160);
    } else {
      swap();
    }
    current = index;
    if (window.track) window.track('case_study_opened', { project: slug, via: 'panel' });
    if (window.posthogLog) window.posthogLog('info', 'case study panel opened', {
      project_slug: slug,
      navigation_direction: direction > 0 ? 'next' : direction < 0 ? 'previous' : 'direct',
    });
  }

  function open(index, push) {
    show(index, 0);
    set_address(slugs[index], push);
    if (panel.open) return;
    panel.showModal();
    root.classList.add('panel-open');
    // wait two frames so the closed position is on screen before it slides in
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { panel.classList.add('is-open'); });
    });
  }

  function step(delta) {
    const index = (current + delta + slugs.length) % slugs.length;
    show(index, delta);
    set_address(slugs[index], false);
  }

  function close(from_history) {
    if (!panel.open || closing) return;
    closing = true;
    panel.classList.remove('is-open');
    root.classList.remove('panel-open');

    let done = false;
    const on_end = function (e) { if (e.target === panel && e.propertyName === 'transform') end(); };
    const end = function () {
      if (done) return;
      done = true;
      panel.removeEventListener('transitionend', on_end);
      closed_by_us = true;
      panel.close();
      closing = false;
      current = -1;
    };
    panel.addEventListener('transitionend', on_end);
    setTimeout(end, 700);  // in case the transition never runs (reduced motion)

    if (!from_history) {
      if (pushed) history.back();  // removes the #slug entry the panel added
      else history.replaceState(history.state, '', location.pathname + location.search);
    }
    pushed = false;
  }

  function set_address(slug, push) {
    const url = location.pathname + location.search + '#' + slug;
    if (push) {
      history.pushState({ panel: slug }, '', url);
      pushed = true;
    } else {
      history.replaceState(history.state, '', url);
    }
  }

  // ---------- wiring ----------

  cards.forEach(function (card, i) {
    card.addEventListener('click', function (e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;  // new tab: let the link work
      e.preventDefault();
      open(i, true);
    });
  });

  panel.querySelector('[data-panel-prev]').addEventListener('click', function () { step(-1); });
  panel.querySelector('[data-panel-next]').addEventListener('click', function () { step(1); });
  panel.querySelector('[data-panel-close]').addEventListener('click', function () { close(false); });
  panel.addEventListener('click', function (e) { if (e.target === panel) close(false); });  // the dimmed backdrop
  panel.addEventListener('cancel', function (e) { e.preventDefault(); close(false); });       // esc
  panel.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });

  // if the browser closes the panel by itself (say, esc pressed twice quickly), tidy up the same way
  panel.addEventListener('close', function () {
    if (closed_by_us) { closed_by_us = false; return; }
    panel.classList.remove('is-open');
    root.classList.remove('panel-open');
    if (pushed) history.back();
    else history.replaceState(history.state, '', location.pathname + location.search);
    pushed = false;
    current = -1;
  });

  // back and forward buttons
  window.addEventListener('popstate', function () {
    const index = slugs.indexOf(location.hash.slice(1));
    if (index >= 0) {
      if (panel.open) {
        show(index, index > current ? 1 : -1);
      } else {
        open(index, false);
        pushed = true;  // reopened with "forward", so that history entry exists
      }
    } else if (panel.open) {
      pushed = false;
      close(true);
    }
  });

  // arriving with a case study in the address (a shared link): open it right away
  const start = slugs.indexOf(location.hash.slice(1));
  if (start >= 0) open(start, false);
})();
