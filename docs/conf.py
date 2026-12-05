"""Sphinx configuration for the Batuta documentation site.

Build locally from the repository root:

    pip install -r docs/requirements.txt
    sphinx-build -W --keep-going -b html docs docs/_build/html
"""

project = "Batuta"
author = "Tiago Fonseca"
copyright = "2026, Tiago Fonseca and the SoftCPS research group, ISEP and INESC TEC"

extensions = [
    "myst_parser",
    "sphinx_copybutton",
]

source_suffix = {".md": "markdown"}
root_doc = "index"
exclude_patterns = ["_build", "requirements.txt", "images/src"]

# Heading anchors let pages link to sections such as configuration.md#worker-agent.
myst_heading_anchors = 3
myst_enable_extensions = ["colon_fence", "deflist", "tasklist"]

# Strip shell prompts from copied commands. The examples do not use prompts,
# but this keeps copied text clean if one is added later.
copybutton_prompt_text = r"\$ "
copybutton_prompt_is_regexp = True

html_theme = "sphinx_rtd_theme"
html_title = "Batuta documentation"
html_logo = "images/batuta-logo-maestro.png"
html_static_path = ["_static"]
# Files copied unchanged to the site root, such as the Google Search Console
# verification file.
html_extra_path = ["_extra"]
html_css_files = ["batuta.css"]
html_show_sourcelink = False
html_theme_options = {
    "collapse_navigation": False,
    "navigation_depth": 2,
    "logo_only": True,
    # The logo has dark text, so use the light background of the web console.
    "style_nav_header_background": "#f4f1eb",
}
html_context = {
    "display_github": True,
    "github_user": "Soft-CPS-Research-Group",
    "github_repo": "batuta",
    "github_version": "main",
    "conf_py_path": "/docs/",
}

# Public address of the site. Sphinx adds canonical links from it, and the
# sitemap below lists every page under it for search engines.
html_baseurl = "https://soft-cps-research-group.github.io/batuta/"


def _write_sitemap(app, exception):
    """Write sitemap.xml with one entry per documentation page."""
    if exception or app.builder.name != "html":
        return
    from pathlib import Path
    from xml.sax.saxutils import escape

    urls = []
    for docname in sorted(app.env.found_docs):
        page = "" if docname == root_doc else app.builder.get_target_uri(docname)
        urls.append(f"  <url><loc>{escape(html_baseurl + page)}</loc></url>")
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )
    Path(app.outdir, "sitemap.xml").write_text(sitemap, encoding="utf-8")


def setup(app):
    app.connect("build-finished", _write_sitemap)
