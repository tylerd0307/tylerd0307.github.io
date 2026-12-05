"""
build.py: turns the content folder into a website.

  content/site.yaml          -> site-wide text (name, tagline, links, experience)
  content/projects/*.yaml    -> one case study per file
  templates/*.html           -> jinja2 templates that lay the content out
  static/                    -> css, js, images (copied as-is to dist/static/)
  public/                    -> files served at the site root (copied as-is)
  content/resume.pdf         -> copied to dist/resume.pdf

everything is written to dist/, which is the folder github pages serves.

usage:
  python build.py                       build once
  python build.py --serve               build, then preview at http://localhost:8000
  python build.py --serve --port 4173   preview on another port
  python build.py --serve --no-build    preview dist/ as it is (the tests use this)
"""

import base64
import functools
import hashlib
import http.server
import os
import shutil
import sys
from datetime import date
from pathlib import Path

import yaml
from jinja2 import Environment, FileSystemLoader, StrictUndefined, pass_context, select_autoescape
from markupsafe import Markup, escape
from dotenv import load_dotenv

root = Path(__file__).resolve().parent
load_dotenv(root / ".env")
content_dir = root / "content"
templates_dir = root / "templates"
static_dir = root / "static"
public_dir = root / "public"
dist = root / "dist"

# a case study can't be published without these
required_fields = ["title", "one_liner", "timeframe", "tags", "problem", "what_i_did"]
# these are optional; missing ones become empty so templates can just check "if"
optional_fields = {"role": "", "stack": [], "decisions": [], "result": "", "note": "", "stats": [], "links": []}
# keep write-ups skimmable: the build fails instead of letting a case study get long
max_bullets = 3


def read_yaml(path):
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def load_projects():
    projects = []
    for path in sorted((content_dir / "projects").glob("*.yaml")):
        project = read_yaml(path)
        if project.get("draft"):
            print(f"  skip   {path.name} (draft)")
            continue
        missing = [field for field in required_fields if not project.get(field)]
        if missing:
            sys.exit(f"error: {path.name} is missing: {', '.join(missing)}")
        for field, empty in optional_fields.items():
            project.setdefault(field, empty)
            if project[field] is None:
                project[field] = empty
        if len(project["what_i_did"]) > max_bullets:
            sys.exit(f"error: {path.name} has {len(project['what_i_did'])} what_i_did bullets (max {max_bullets})")
        if not (project["result"] or project["stats"]):
            sys.exit(f"error: {path.name} needs a result or at least one stat")
        project["slug"] = path.stem  # file name becomes the url: /work/<slug>/
        projects.append(project)

    projects.sort(key=lambda p: p.get("order", 99))
    for i, project in enumerate(projects):
        project["index"] = i + 1
        project["next"] = projects[(i + 1) % len(projects)]  # "next case study" link wraps around
    return projects


def asset_url(rel_path):
    """link to a static file with a short content hash, so browsers re-download it after a change."""
    data = (static_dir / rel_path).read_bytes()
    return f"/static/{rel_path}?v={hashlib.sha1(data).hexdigest()[:8]}"


@pass_context
def wf(ctx, kind, i, note=None, at="right"):
    """attributes that mark an element for the intro wireframe (home page only).

    kind: "text" draws placeholder lines, "box" draws an outlined block
    i:    order in the stagger
    note: optional handwritten annotation, placed to the right / above / below
    """
    if not ctx.get("is_home"):
        return ""
    attrs = f' data-wf="{kind}" style="--i:{i}"'
    if note:
        attrs += f' data-wf-note="{escape(note)}" data-wf-note-at="{at}"'
    return Markup(attrs)


def inline_symbols_font():
    """put the tiny arrows-and-check-mark font straight into the built css.

    the source css links to static/fonts/symbols.woff2 so it stays readable. inlining it in the
    built copy means the symbols are ready on the very first paint, so the browser never has to
    search the system's fonts for an arrow (that search was the slowest part of loading the page).
    """
    css_path = dist / "static" / "css" / "site.css"
    font = (static_dir / "fonts" / "symbols.woff2").read_bytes()
    data_url = "data:font/woff2;base64," + base64.b64encode(font).decode("ascii")
    css = css_path.read_text(encoding="utf-8")
    link = 'url("../fonts/symbols.woff2")'
    if link not in css:
        sys.exit("error: site.css no longer links to ../fonts/symbols.woff2")
    css_path.write_text(css.replace(link, f'url("{data_url}")'), encoding="utf-8")


def render(env, template_name, out_path, **context):
    html = env.get_template(template_name).render(**context)
    out = dist / out_path
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print(f"  wrote  {out_path}")


def configure_posthog(site):
    """Expose build-time PostHog configuration to the shared HTML template."""
    analytics = site.setdefault("analytics", {})
    analytics["posthog_project_token"] = (os.getenv("POSTHOG_PROJECT_TOKEN") or "").strip()
    analytics["posthog_host"] = (os.getenv("POSTHOG_HOST") or "").strip()

    if os.getenv("ENV", os.getenv("PYTHON_ENV", "development")).lower() != "production":
        for variable in ("POSTHOG_PROJECT_TOKEN", "POSTHOG_HOST"):
            if not os.getenv(variable, "").strip():
                print(
                    f"{variable} variable required by PostHog is missing or un-configured, "
                    f"this causes events to be silently missed. This error stops appearing once {variable} is configured",
                    file=sys.stderr,
                )


def build():
    print("building site")
    site = read_yaml(content_dir / "site.yaml")
    configure_posthog(site)
    projects = load_projects()

    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir()

    env = Environment(
        loader=FileSystemLoader(templates_dir),
        autoescape=select_autoescape(["html"]),
        undefined=StrictUndefined,  # a typo in a template fails the build instead of rendering blank
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.globals.update(site=site, year=date.today().year, asset=asset_url, wf=wf)

    render(env, "index.html", "index.html", projects=projects, project=None, is_home=True, path="/")
    for project in projects:
        render(
            env, "project.html", f"work/{project['slug']}/index.html",
            project=project, is_home=False, path=f"/work/{project['slug']}/",
        )
    render(env, "404.html", "404.html", project=None, is_home=False, path="/404.html")

    shutil.copytree(static_dir, dist / "static")
    inline_symbols_font()
    if public_dir.exists():
        shutil.copytree(public_dir, dist, dirs_exist_ok=True)

    resume = content_dir / "resume.pdf"
    if resume.exists():
        shutil.copy2(resume, dist / "resume.pdf")
        print("  copied resume.pdf")
    else:
        print("  warn   content/resume.pdf not found: the resume links will 404 and the tests will fail")

    print(f"done: {len(projects)} case studies -> dist/")


class preview_handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # keep connections open instead of one connection per file
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".woff2": "font/woff2"}

    def log_message(self, *args):
        pass  # keep the terminal quiet


class preview_server(http.server.ThreadingHTTPServer):
    # python's default queue is 5 connections; a browser opens more than that at once,
    # and windows resets the extras (net::ERR_CONNECTION_RESET)
    request_queue_size = 64


def serve(port):
    handler = functools.partial(preview_handler, directory=str(dist))
    with preview_server(("localhost", port), handler) as httpd:
        print(f"preview at http://localhost:{port}  (ctrl+c to stop)")
        httpd.serve_forever()


def arg_value(name, default):
    if name in sys.argv:
        return sys.argv[sys.argv.index(name) + 1]
    return default


if __name__ == "__main__":
    if "--no-build" not in sys.argv:
        build()
    if "--serve" in sys.argv:
        serve(int(arg_value("--port", 8000)))
