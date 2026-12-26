// smoke tests for the built site (dist/).
// the intro's checklist says "layout renders, case studies load, resume links, mobile view":
// each of those is a real test below, plus tests for the intro and the case study panel.

const { test, expect } = require('@playwright/test');

// skip the intro for tests that aren't about the intro
async function skip_intro(page) {
  await page.addInitScript(() => sessionStorage.setItem('intro_seen', '1'));
}

// collect page errors and console errors so a test can assert there were none
function watch_errors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  return errors;
}

async function card_links(page) {
  await page.goto('/');
  return page.locator('.card').evaluateAll((cards) => cards.map((a) => ({
    href: a.getAttribute('href'),
    slug: a.dataset.slug,
    title: a.querySelector('.card-title').textContent.trim(),
  })));
}

test('layout renders', async ({ page }) => {
  await skip_intro(page);
  const errors = watch_errors(page);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Tyler Nguyen');
  await expect(page.locator('#work .card')).not.toHaveCount(0);
  await expect(page.locator('#contact')).toBeAttached();
  expect(errors).toEqual([]);
});

test('experience shows one Evercast entry, with internship work dated before the promotion', async ({ page }) => {
  await skip_intro(page);
  await page.goto('/');
  const evercast = page.locator('#experience .job', { hasText: 'Evercast' });
  await expect(evercast).toHaveCount(1);
  await expect(evercast).toContainText('Marketing Intern (part-time, Jan to Oct 2026), promoted to Business Analyst, Marketing & QA (Oct 2026 to Present)');
  const internship = evercast.locator('.job-period', { hasText: 'Jan to Oct 2026' });
  await expect(internship).toContainText('51 customer domains');
  await expect(internship).toContainText('2,100 verified deals');
});

test('no em dashes on any page', async ({ page }) => {
  await skip_intro(page);
  const cards = await card_links(page);
  for (const url of ['/', ...cards.map((card) => card.href), '/404.html']) {
    await page.goto(url);
    expect((await page.content()).includes('\u2014'), url).toBe(false);
  }
});

test('first visit shows the page right away, with the 10-second essentials', async ({ page }) => {
  const errors = watch_errors(page);
  await page.goto('/');
  await expect(page.locator('.wf-paper, .wf-layer')).toHaveCount(0);  // no intro unless asked for
  await expect(page.locator('h1')).toHaveCSS('opacity', '1', { timeout: 1000 });
  // who, which roles, the links, and the strongest numbers are all on the first screen
  for (const selector of ['.hero-who', '.hero-roles', '.highlights li']) {
    await expect(page.locator(selector).first()).toBeInViewport();
  }
  for (const name of ['Resume', 'LinkedIn', 'GitHub']) {
    await expect(page.locator('.site-header').getByRole('link', { name })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('intro plays on request and can be skipped', async ({ page }) => {
  const errors = watch_errors(page);
  await page.goto('/#replay-intro');
  await expect(page.locator('.wf-layer')).toBeAttached();
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect(page.locator('.wf-layer, .wf-paper')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/intro-running/);
  await expect(page.locator('h1')).toHaveCSS('opacity', '1');

  // the request is cleared, so a reload goes straight to the page
  await page.reload();
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.wf-paper')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('clicking anywhere skips the intro', async ({ page }) => {
  await page.goto('/#replay-intro');
  await expect(page.locator('.wf-layer')).toBeAttached();
  await page.mouse.click(700, 300);
  await expect(page.locator('html')).toHaveClass(/intro-done/);
  await expect(page.locator('h1')).toHaveCSS('opacity', '1');
});

test('intro finishes on its own and leaves the real page', async ({ page }) => {
  const errors = watch_errors(page);
  await page.goto('/#replay-intro');
  await expect(page.locator('.wf-layer')).toBeAttached();
  await expect(page.locator('html')).toHaveClass(/intro-done/, { timeout: 12000 });
  await expect(page.locator('.wf-paper, .wf-layer, .wf-scan, .wf-check, .wf-skip, .wf-letter')).toHaveCount(0);
  await expect(page.locator('h1')).toHaveCSS('opacity', '1');
  await expect(page.locator('.stamp')).toHaveCSS('opacity', '1');
  expect(errors).toEqual([]);
});

test('intro can be replayed from the footer', async ({ page }) => {
  await skip_intro(page);
  await page.goto('/');
  await page.getByRole('link', { name: /Watch the intro/ }).click();
  await expect(page.locator('.wf-skip')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);  // the #replay-intro is cleared, so a refresh won't replay it
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect(page.locator('html')).toHaveClass(/intro-done/);
});

test('no intro with reduced motion', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/#replay-intro');  // even when asked for
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.wf-paper, .wf-layer')).toHaveCount(0);
  await context.close();
});

test('case studies open in the panel', async ({ page }) => {
  await skip_intro(page);
  const errors = watch_errors(page);
  const cards = await card_links(page);
  const panel = page.locator('dialog.panel');

  await page.locator('.card').first().click();
  await expect(panel).toBeVisible();
  await expect(panel.locator('.case-title')).toHaveText(cards[0].title);
  await expect(page).toHaveURL(new RegExp('#' + cards[0].slug + '$'));

  // the arrow keys flip through every case study without closing the panel
  for (const card of cards.slice(1)) {
    await page.keyboard.press('ArrowRight');
    await expect(panel.locator('.case-title')).toHaveText(card.title);
  }

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});

test('a shared case study link opens its panel', async ({ page }) => {
  await page.goto('/#card-kata');  // a #link never plays the intro
  await expect(page.locator('dialog.panel .case-title')).toContainText('Card Kata');
});

test('case studies load as their own pages', async ({ page }) => {
  await skip_intro(page);
  const errors = watch_errors(page);
  const cards = await card_links(page);
  expect(cards.length).toBeGreaterThanOrEqual(5);
  for (const card of cards) {
    const response = await page.goto(card.href);
    expect(response.status(), card.href).toBe(200);
    await expect(page.locator('h1')).toHaveText(card.title);
    await expect(page.locator('.case-sec').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('resume links', async ({ page, request }) => {
  await skip_intro(page);
  await page.goto('/');
  const hrefs = await page.locator('[data-resume]').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of new Set(hrefs)) {
    const response = await request.get(href);
    expect(response.status(), href).toBe(200);
    expect(response.headers()['content-type']).toContain('pdf');
  }
});

test('mobile view has no sideways scroll', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 740 } });
  const page = await context.newPage();
  await skip_intro(page);
  const cards = await card_links(page);
  for (const path of ['/', ...cards.map((c) => c.href)]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('internal links all resolve', async ({ page, request }) => {
  await skip_intro(page);
  const cards = await card_links(page);
  const seen = new Set();
  for (const path of ['/', ...cards.map((c) => c.href)]) {
    await page.goto(path);
    const hrefs = await page.locator('a[href^="/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    hrefs.forEach((h) => seen.add(h.split('#')[0] || '/'));
  }
  for (const href of seen) {
    const response = await request.get(href);
    expect(response.status(), href).toBe(200);
  }
});
