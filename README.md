# tylerd0307.github.io

[![build, test, deploy](https://github.com/tylerd0307/tylerd0307.github.io/actions/workflows/deploy.yml/badge.svg)](https://github.com/tylerd0307/tylerd0307.github.io/actions/workflows/deploy.yml)

My portfolio: **[tylerd0307.github.io](https://tylerd0307.github.io)**. I'm a business analyst who writes the spec, tests it, and ships it, and this site is built the same way.

## How it's built

| Piece | What it does |
|---|---|
| **Content as data** | Each case study is one YAML file in `content/projects/`. The name, tagline, highlights, experience, and contact details are in `content/site.yaml`. Adding a project means adding one file. |
| **Python build** (`build.py`) | Reads the YAML and renders it through Jinja templates (`templates/`) into plain HTML in `dist/`. The build enforces the template: it fails if a case study is missing a field or has more than 3 "what I did" bullets. |
| **One type system** (`static/css/site.css`) | Two typefaces and eight text styles, defined once. The serif only appears at large sizes; green is used only for key numbers. |
| **Case study panel** (`static/js/panel.js`) | Cards open the write-up in a panel that slides over the home page, with arrows to flip between projects. Each case study also has its own page at `/work/<name>/`, for sharing and for browsers without JavaScript. |
| **First screen** | Who I am, the roles I want, resume/LinkedIn/GitHub links, and my four strongest outcomes, all visible without scrolling. Visitors see it immediately; the entrance animation takes under a second. |
| **The intro** (`static/js/intro.js`) | "Spec to shipped", about 7.5 seconds: a pencil sketches the page as a wireframe, a test run takes center stage, a render pass turns the sketch into the real page, and a "shipped" stamp lands. It plays only when someone clicks "Watch the intro" in the footer, any click or scroll skips it, and it never plays for people who have reduced motion turned on. |
| **Tests** (`tests/smoke.spec.js`) | Playwright checks that the layout renders, the intro plays and can be skipped, every case study opens, the resume link works, nothing scrolls sideways on a phone, and no internal link is broken. The intro's checklist items are these real tests. |
| **CI/CD** (`.github/workflows/deploy.yml`) | Every push builds the site, runs the tests, checks every link, and runs a Lighthouse audit (performance ≥ 90 and accessibility ≥ 95, median of 3 runs). The site deploys to GitHub Pages only if all of it passes. |
| **Analytics** (optional) | PostHog funnel: landed → opened a case study → downloaded the resume. It's off until a key is added to `content/site.yaml`, and no analytics code loads without one. |

A few decisions worth noting:
- **Fonts are self-hosted.** Loading them from Google Fonts made the browser wait on two extra servers before it could draw anything.
- **Arrows and check marks have their own 1.3 KB font, inlined in the CSS.** Without it, the browser searched the system's fonts for every arrow, and that search was the slowest part of the first page load.
- **Every number on the site is real.** If a number isn't confirmed, it's left out.

## Run it locally

```bash
python -m venv .venv
.venv/Scripts/activate          # mac/linux: source .venv/bin/activate
pip install -r requirements.txt
python build.py --serve         # builds, then previews at http://localhost:8000
```

To run the tests (Node 20+):

```bash
npm install
npx playwright install chromium
python build.py
npx playwright test
```

## Add a case study

1. Copy any file in `content/projects/` and rename it. The file name becomes the URL (`/work/<file-name>/`).
2. Fill in the fields. `title`, `one_liner`, `timeframe`, `tags`, `problem`, and `what_i_did` (3 bullets at most) are required, plus a `result` or at least one entry in `stats`. The card shows the first stat. `order` sets its position.
3. Run `python build.py --serve` and check it.

## Folder map

```
content/      site.yaml, one yaml per case study, resume.pdf
templates/    base.html, index.html, project.html, case_body.html, 404.html
static/       css, js (site.js, intro.js, panel.js), fonts
public/       files served as-is at the site root
tests/        playwright smoke tests
build.py      content + templates -> dist/
```
