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
