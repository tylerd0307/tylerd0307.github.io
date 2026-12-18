// intro.js: the "spec to shipped" intro, about 7.5 seconds.
//
// the storyboard:
//   0.0s  blank paper. a dot grid fades in and a pencil appears.
//   0.5s  the pencil sketches a wireframe box over each part of the page as the view slowly pulls back.
//   2.2s  the pencil writes margin notes.
//   3.5s  a test run takes center stage. each test spins, then passes.
//   5.4s  the test run shrinks to a "shipped" tag, and a render pass sweeps down the page:
//         the sketch turns into the real page and the name rises in, letter by letter.
//   6.7s  the tag flies to the "shipped" stamp, which slams onto the page.
//   7.5s  the page is live.
// exact times come from plan_timeline(), based on how many boxes are on screen.
//
// the real page is rendered underneath the whole time (css hides the parts marked data-wf),
// so the last frame *is* the page and nothing jumps when the intro ends.
// it only plays when someone asks for it ("watch the intro" in the footer), never with
// prefers-reduced-motion, and any click, scroll, or key like esc skips it.
// first-time visitors see the page right away: hiring managers don't wait for intros.

(function () {
  const root = document.documentElement;
  if (!root.classList.contains('intro')) return;

  // pacing, in milliseconds. change these to make the intro slower or faster.
  const pace = {
    hold: 500,          // blank paper before the first pencil stroke
    box: 130,           // gap between boxes being sketched...
    sketch_max: 1500,   // ...but every box starts within this window
    note_hop: 110,      // the pencil moving to a note
    note_write: 360,    // writing it (keep in sync with --write in site.css)
    test_wait: 300,     // the test run settling in before the first test
    test: 380,          // each test: spin, then pass
    sweep: 1000,        // the render pass, top of the screen to the bottom
  };

  // every item describes the page itself, and each one has a real playwright test
  const checks = ['layout renders', 'case studies load', 'resume links', 'mobile view'];

  const timers = [];
  const listeners = new AbortController();
  let finished = false;
  let paper = null;
  let layer = null;
  let scan = null;
  let checklist = null;
  let skip_button = null;

  // schedule one step, in ms from the start of the intro
  function at(ms, step) {
    timers.push(setTimeout(function () { if (!finished) step(); }, ms));
  }

  begin();

  async function begin() {
    const replay = location.hash === '#replay-intro';
    if (replay) history.replaceState(null, '', location.pathname + location.search);  // a refresh shouldn't replay it

    root.classList.add('intro-running');
    root.classList.remove('intro');
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

    paper = make('div', 'wf-paper');
    paper.setAttribute('aria-hidden', 'true');
    document.body.appendChild(paper);
    skip_button = make_skip_button();
    listen_for_skip();
    if (replay && window.track) window.track('intro_replayed');

    // measure after web fonts load, or the boxes would be the wrong size.
    // on a slow connection, skip the intro instead of making people wait.
    const ready = await fonts_ready(2500);
    if (finished) return;
    if (!ready) return finish('error');
    try {
      play();
    } catch (err) {
      console.warn('intro failed, showing the page instead', err);
      finish('error');
    }
  }

  function play() {
    // read phase: measure everything before changing anything. reading positions between
    // changes would make the browser re-lay-out the whole page each time ("layout thrashing").
    const view = { width: window.innerWidth, height: window.innerHeight };
    const targets = Array.from(document.querySelectorAll('[data-wf]')).filter(in_view);
    const plans = targets.map(measure);
    const name = document.querySelector('[data-wf-name]');
    const letters = targets.includes(name) ? measure_letters(name) : null;
    const stamp = document.querySelector('[data-wf-stamp]');
    const stamp_spot = stamp ? measure_stamp(stamp) : null;
    const page_height = root.scrollHeight;
    const main = document.querySelector('main');

    // write phase: build the sketch from those measurements
    layer = make('div', 'wf-layer');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.height = page_height + 'px';
    layer.innerHTML = pencil_filter();
    const boxes = plans.map(function (plan) {
      const box = make_box(plan);
      layer.appendChild(box);
      return box;
    });
    const notes = plans.map(function (plan) { return plan.note ? add_note(plan) : null; });
    const pencil = make_pencil();
    layer.appendChild(pencil);
    const letter_nodes = letters ? make_letters(letters) : null;
    scan = make('div', 'wf-scan');
    scan.setAttribute('aria-hidden', 'true');
    checklist = make_checklist();
    document.body.append(layer, scan, checklist);
    const note_spots = place_notes(plans, notes, view.width);  // one read of the note sizes, then one write

    const time = plan_timeline(boxes.length, notes.filter(Boolean).length);
    const pen = pen_for(pencil);

    // 0.0s: the grid fades in, the pencil appears, and the view starts pulling back
    at(0, function () {
      paper.classList.add('is-grid');
      layer.animate([{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
        { duration: time.check, easing: 'cubic-bezier(.2, .7, .2, 1)' });
    });
    if (plans.length) {
      pen.jump(plans[0].rect.left, plans[0].rect.top);
      at(250, function () { pencil.classList.add('is-on'); });
    }

    // sketch: the pencil visits each box as its outline draws in
    boxes.forEach(function (box, i) {
      const start = time.sketch + i * time.box_gap;
      at(start - 110, function () { pen.glide(plans[i].rect.left, plans[i].rect.top, 110); });
      at(start, function () { box.classList.add('is-drawn'); });
    });

    // notes: the pencil writes each one, left to right
    let written = 0;
    notes.forEach(function (note, i) {
      if (!note) return;
      const spot = note_spots[i];
      const start = time.notes + written * (pace.note_hop + pace.note_write);
      written += 1;
      at(start, function () { pen.glide(spot.left, spot.baseline, pace.note_hop); });
      at(start + pace.note_hop, function () {
        note.classList.add('is-on');
        pen.glide(spot.right, spot.baseline, pace.note_write, 'linear');
      });
    });
    at(time.check - 150, function () { pencil.classList.remove('is-on'); });

    // the test run takes center stage while the sketch dims behind it
    at(time.check, function () {
      checklist.classList.add('is-on');
      layer.classList.add('is-dim');
    });
    checklist.querySelectorAll('li').forEach(function (li, i) {
      const start = time.tests + i * pace.test;
      at(start, function () { li.classList.add('is-running'); });
      at(start + pace.test * 0.7, function () {
        li.classList.remove('is-running');
        li.classList.add('is-pass');
        set_count(i + 1);
      });
    });

    // the test run shrinks to a "shipped" tag, then the render pass sweeps down the page
    at(time.collapse, collapse_checklist);
    at(time.sweep, function () {
      layer.classList.remove('is-dim');
      paper.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }],
        { duration: pace.sweep, easing: 'linear', fill: 'forwards' });
      scan.animate([{ transform: 'translateY(-170px)' }, { transform: 'translateY(' + (view.height - 170) + 'px)' }],
        { duration: pace.sweep, easing: 'linear', fill: 'forwards' });
    });
    at(time.sweep + pace.sweep, function () { scan.classList.add('is-out'); });

    // each box fills in at the moment the sweep reaches it
    targets.forEach(function (el, i) {
      const r = plans[i].rect;
      const reach = Math.min(1, Math.max(0, (r.top + r.height * 0.3) / view.height));
      at(time.sweep + reach * pace.sweep, function () {
        boxes[i].classList.add('is-filled');
        if (notes[i]) notes[i].classList.add('is-off');
        const reveal = el.closest('[data-reveal]');
        if (reveal) reveal.classList.add('is-visible');
        if (el === name && letter_nodes) rise_letters(name, letter_nodes);
        else el.classList.add('wf-in');
      });
    });

    // the tag flies to the stamp, which slams onto the page
    at(time.fly, function () { fly_to(stamp_spot); });
    at(time.stamp, function () { if (stamp) stamp.classList.add('wf-stamped'); });
    at(time.stamp + 140, function () { impact(stamp_spot, main); });

    at(time.done, function () { finish('completed'); });
  }

  // when each beat happens, worked out from how many boxes and notes are on screen
  // (a phone shows fewer boxes, so its intro is a little shorter)
  function plan_timeline(box_count, note_count) {
    const box_gap = Math.min(pace.box, pace.sketch_max / Math.max(1, box_count));
    const sketch = pace.hold;
    const notes = sketch + box_gap * box_count + 350;   // the last outline is mostly drawn by now
    const notes_end = notes + note_count * (pace.note_hop + pace.note_write);
    const check = notes_end - 100;
    const tests = check + pace.test_wait;
    const tests_end = tests + checks.length * pace.test;
    const collapse = tests_end + 150;
    const sweep = collapse + 200;
    const fly = sweep + pace.sweep + 50;
    const stamp = fly + 300;
    const done = stamp + 500;
    return { box_gap, sketch, notes, check, tests, collapse, sweep, fly, stamp, done };
  }

  // ---------- ending: completed, skipped, or error ----------

  function finish(reason) {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    listeners.abort();  // removes the skip listeners

    // read first: which scroll-reveal sections are on screen
    const items = Array.from(document.querySelectorAll('[data-wf]'));
    const reveals = items.map(function (el) {
      const reveal = el.closest('[data-reveal]');
      return reveal && in_view(reveal) ? reveal : null;
    });

    // then write: show everything
    if (reason !== 'completed') root.classList.add('wf-fast');
    document.querySelectorAll('.wf-letter').forEach(function (node) { node.remove(); });
    items.forEach(function (el, i) {
      el.classList.add('wf-in');
      if (reveals[i]) reveals[i].classList.add('is-visible');
    });
    const stamp = document.querySelector('[data-wf-stamp]');
    if (stamp) stamp.classList.add('wf-stamped');
    [paper, layer, scan, checklist, skip_button].forEach(function (node) { if (node) node.classList.add('is-out'); });

    try { sessionStorage.setItem('intro_seen', '1'); } catch (e) { /* private mode: fine */ }
    if (reason !== 'error' && window.track) {
      window.track(reason === 'skipped' ? 'intro_skipped' : 'intro_completed');
    }

    setTimeout(cleanup, 450);
  }

  function cleanup() {
    [paper, layer, scan, checklist, skip_button].forEach(function (node) { if (node) node.remove(); });
    root.classList.remove('intro-running', 'wf-fast');
    root.classList.add('intro-done');
    document.querySelectorAll('.wf-in, .wf-now').forEach(function (el) { el.classList.remove('wf-in', 'wf-now'); });
    document.querySelectorAll('.wf-stamped').forEach(function (el) { el.classList.remove('wf-stamped'); });
    if ('scrollRestoration' in history) history.scrollRestoration = 'auto';
  }

  function listen_for_skip() {
    const opts = { signal: listeners.signal, passive: true };
    const skip = function () { finish('skipped'); };
    const start_width = window.innerWidth;

    window.addEventListener('pointerdown', skip, opts); // any click or tap skips
    window.addEventListener('wheel', skip, opts);       // trying to scroll = wants the page
    window.addEventListener('touchmove', skip, opts);
    window.addEventListener('keydown', function (e) {
      if (['Escape', ' ', 'PageDown', 'ArrowDown', 'End'].includes(e.key)) skip();
    }, opts);
    window.addEventListener('resize', function () {
      if (window.innerWidth !== start_width) skip();    // the boxes were measured for the old size
    }, opts);
  }

  // ---------- measuring (read phase) ----------

  // everything the sketch needs to know about one element.
  // the intro starts scrolled to the top, so viewport and page coordinates match.
  function measure(el) {
    const kind = el.dataset.wf;  // "text" or "box"
    const r = kind === 'text' ? text_rect(el) : el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      kind: kind,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      line: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2,
      // match the element's rounded corners (buttons are pills, cards are rounded)
      radius: kind === 'box' ? Math.min(parseFloat(style.borderTopLeftRadius) || 0, r.height / 2) : 3,
      note: el.dataset.wfNote || null,
      note_at: el.dataset.wfNoteAt || 'right',
    };
  }

  // where each letter of the name sits, so copies can be placed exactly on top of it
  function measure_letters(el) {
    const text = Array.from(el.childNodes).find(function (n) { return n.nodeType === 3 && n.data.trim(); });
    if (!text) return null;
    const style = getComputedStyle(el);
    const range = document.createRange();
    const letters = [];
    for (let i = 0; i < text.data.length; i++) {
      if (!text.data[i].trim()) continue;
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const r = range.getBoundingClientRect();
      letters.push({ ch: text.data[i], left: r.left, top: r.top, height: r.height });
    }
    return {
      letters: letters,
      font: [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' '),
      variation: style.fontVariationSettings,
      optical: style.fontOpticalSizing,
    };
  }

  // the stamp's center and its real (untransformed) width
  function measure_stamp(stamp) {
    const r = stamp.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: stamp.offsetWidth };
  }

  // ---------- building the sketch (write phase) ----------

  function make_box(plan) {
    const r = plan.rect;
    const pad = plan.kind === 'text' ? 6 : 0;
    const box = make('div', 'wf-box wf-' + plan.kind);
    box.style.left = r.left - pad + 'px';
    box.style.top = r.top - pad + 'px';
    box.style.width = r.width + pad * 2 + 'px';
    box.style.height = r.height + pad * 2 + 'px';
    // pathlength="1" lets css draw the outline with stroke-dashoffset 1 -> 0, whatever its size
    box.innerHTML = '<svg aria-hidden="true"><rect x="0" y="0" width="100%" height="100%" rx="' + plan.radius + '" pathLength="1"/></svg>';

    placeholder_bars(plan, pad).forEach(function (bar) {
      const node = make('span', 'wf-bar');
      node.style.top = bar.top + 'px';
      node.style.left = bar.left;
      node.style.width = bar.width;
      node.style.height = bar.height + 'px';
      box.appendChild(node);
    });
    return box;
  }

  // gray bars standing in for content: one per line of text, or a few rows inside a block
  function placeholder_bars(plan, pad) {
    const bars = [];
    const height = plan.rect.height;
    if (plan.kind === 'text') {
      const lines = Math.max(1, Math.round(height / plan.line));
      for (let i = 0; i < lines; i++) {
        const last = lines > 1 && i === lines - 1;
        bars.push({
          top: pad + i * plan.line + plan.line * 0.22,
          left: pad + 'px',
          width: last ? '62%' : 'calc(100% - ' + pad * 2 + 'px)',
          height: plan.line * 0.56,
        });
      }
    } else if (height < 64) {
      bars.push({ top: height / 2 - 4, left: '25%', width: '50%', height: 8 });
    } else {
      const widths = [32, 80, 64, 46];
      const rows = Math.min(widths.length, Math.floor((height - 40) / 24));
      for (let i = 0; i < rows; i++) {
        bars.push({ top: 22 + i * 24, left: '22px', width: 'calc(' + widths[i] + '% - 22px)', height: 10 });
      }
    }
    return bars;
  }

  // notes need their own size before they can be placed: add them all, measure them all, place them all
  function add_note(plan) {
    const note = make('div', 'wf-note');
    note.textContent = '← ' + plan.note;
    layer.appendChild(note);
    return note;
  }

  function place_notes(plans, notes, view_width) {
    const sizes = notes.map(function (note) {
      return note ? { w: note.offsetWidth, h: note.offsetHeight } : null;
    });
    return notes.map(function (note, i) {
      if (!note) return null;
      const r = plans[i].rect;
      const size = sizes[i];
      const text = plans[i].note;
      let left;
      let top;
      if (plans[i].note_at === 'right' && r.right + 28 + size.w < view_width - 8) {
        left = r.right + 22;
        top = r.top + r.height / 2 - size.h / 2;
      } else if (plans[i].note_at === 'below') {
        note.textContent = '↑ ' + text;
        left = r.left + 10;
        top = r.bottom + 12;
      } else {
        note.textContent = text + ' ↓';
        left = r.left;
        top = r.top - size.h - 10;
      }
      left = Math.max(8, Math.min(left, view_width - size.w - 8));
      note.style.left = left + 'px';
      note.style.top = top + 'px';
      return { left: left, right: left + size.w, baseline: top + size.h * 0.78 };
    });
  }

  function make_letters(info) {
    return info.letters.map(function (letter) {
      const node = make('span', 'wf-letter');
      node.textContent = letter.ch;
      node.style.font = info.font;
      node.style.fontVariationSettings = info.variation;
      node.style.fontOpticalSizing = info.optical;
      node.style.lineHeight = letter.height + 'px';
      node.style.left = letter.left + 'px';
      node.style.top = letter.top + 'px';
      layer.appendChild(node);
      return node;
    });
  }

  // the name rises in letter by letter. the letters are copies placed exactly over the real
  // letters; once they land, the real name takes their place (same pixels, so no jump).
  function rise_letters(name, nodes) {
    const stagger = 45;
    const duration = 620;
    nodes.forEach(function (node, i) {
      node.animate([{ opacity: 0, transform: 'translateY(.32em)' }, { opacity: 1, transform: 'none' }],
        { duration: duration, delay: i * stagger, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'both' });
    });
    timers.push(setTimeout(function () {
      if (finished) return;
      name.classList.add('wf-now', 'wf-in');
      nodes.forEach(function (node) { node.remove(); });
    }, duration + (nodes.length - 1) * stagger + 30));
  }

  function make_checklist() {
    const box = make('div', 'wf-check');
    box.setAttribute('aria-hidden', 'true');
    const tick = '<svg viewBox="0 0 12 12"><path d="M2.6 6.4l2.2 2.2 4.6-4.9" pathLength="1"/></svg>';
    box.innerHTML =
      '<div class="wf-check-head"><span class="wf-check-name">test run</span><span class="wf-check-count">0/' + checks.length + '</span></div>' +
      '<ul>' + checks.map(function (c) { return '<li><span class="wf-tick">' + tick + '</span>' + c + '</li>'; }).join('') + '</ul>';
    return box;
  }

  function set_count(passed) {
    const count = checklist.querySelector('.wf-check-count');
    const all = passed === checks.length;
    count.textContent = passed + '/' + checks.length + (all ? ' passed' : '');
    count.classList.toggle('is-pass', all);
  }

  function collapse_checklist() {
    checklist.classList.add('is-collapsed');
    checklist.querySelector('.wf-check-name').textContent = 'shipped ✓';
  }

  // send the "shipped" tag onto the stamp (if the stamp is on screen; otherwise it just fades)
  function fly_to(spot) {
    const from = checklist.getBoundingClientRect();
    checklist.classList.add('is-flying');
    if (!spot || spot.y < 0 || spot.y > window.innerHeight) return;
    const dx = spot.x - (from.left + from.width / 2);
    const dy = spot.y - (from.top + from.height / 2);
    const scale = spot.width / from.width;
    checklist.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px)) scale(' + scale + ') rotate(-6deg)';
  }

  // the stamp lands: an ink ring spreads out and the page shakes for a moment
  function impact(spot, main) {
    if (spot) {
      const ring = make('div', 'wf-ring');
      ring.style.left = spot.x + 'px';
      ring.style.top = spot.y + 'px';
      layer.appendChild(ring);
      ring.animate([{ opacity: 0.55, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(1.9)' }],
        { duration: 650, easing: 'cubic-bezier(.2, .7, .2, 1)' });
    }
    if (main) {
      main.animate([
        { transform: 'translate(0, 0)' },
        { transform: 'translate(-3px, 2px)' },
        { transform: 'translate(3px, -2px)' },
        { transform: 'translate(-2px, 1px)' },
        { transform: 'translate(1px, 0)' },
        { transform: 'translate(0, 0)' },
      ], { duration: 320, easing: 'ease-out' });
    }
  }

  function make_skip_button() {
    const button = make('button', 'wf-skip');
    button.type = 'button';
    button.innerHTML = 'Skip intro <span aria-hidden="true">→</span>';
    button.addEventListener('click', function () { finish('skipped'); });
    document.body.appendChild(button);
    return button;
  }

  function make_pencil() {
    const pencil = make('div', 'wf-pencil');
    pencil.innerHTML = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">' +
      '<path d="M3 25l2.5-6.5L20 4l4 4L9.5 22.5z" fill="#fafaf8" stroke="#5f5d57" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<path d="M5.5 18.5l4 4M17.5 6.5l4 4" stroke="#5f5d57" stroke-width="1.4"/>' +
      '<path d="M3 25l1.3-3.4 2.1 2.1z" fill="#5f5d57"/></svg>';
    return pencil;
  }

  // moves the pencil. each glide starts where the last one ended.
  function pen_for(node) {
    let x = 0;
    let y = 0;
    return {
      jump: function (nx, ny) {
        x = nx;
        y = ny;
        node.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
      },
      glide: function (nx, ny, ms, easing) {
        const from = 'translate(' + x + 'px, ' + y + 'px)';
        const to = 'translate(' + nx + 'px, ' + ny + 'px)';
        x = nx;
        y = ny;
        node.style.transform = to;
        node.animate([{ transform: from }, { transform: to }], { duration: ms, easing: easing || 'cubic-bezier(.3, .7, .3, 1)' });
      },
    };
  }

  // a tiny svg filter that wobbles straight lines so they look hand-drawn
  function pencil_filter() {
    return '<svg width="0" height="0" style="position:absolute"><filter id="wf-pencil">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7"/>' +
      '<feDisplacementMap in="SourceGraphic" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>' +
      '</filter></svg>';
  }

  // ---------- helpers ----------

  function make(tag, class_name) {
    const node = document.createElement(tag);
    node.className = class_name;
    return node;
  }

  // the box around the actual text, not the whole (often full-width) element
  function text_rect(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return r.width > 0 ? r : el.getBoundingClientRect();
  }

  function in_view(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight - 24;
  }

  // resolves true once every font the intro shows has loaded, or false if that takes longer than max_ms
  function fonts_ready(max_ms) {
    if (!document.fonts) return Promise.resolve(true);
    const fonts = ['400 1rem fraunces', 'italic 300 1rem fraunces', '400 1rem inter', '500 1rem "jetbrains mono"', '500 1rem caveat'];
    const loaded = Promise.all(fonts.map(function (f) { return document.fonts.load(f); }))
      .then(function () { return true; }, function () { return false; });
    const timeout = new Promise(function (resolve) { setTimeout(function () { resolve(false); }, max_ms); });
    return Promise.race([loaded, timeout]);
  }
})();
