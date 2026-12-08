# grok_bot_testing

Testing Grok Bot

## iOPEX Task Tracker

A single static page for tracking team tasks in this browser. Version 1 uses plain HTML, CSS, and JavaScript: `index.html`, `styles.css`, and `app.js` at the repo root. There is no framework, build step, or backend.

This page is the scaffold for the tracker. The form, filters, and list are on the page. Adding a task, saving it, marking it done, deleting it, showing overdue tasks, and filtering are the following issues.

### Run locally

Open `index.html` in a browser, or serve this directory:

```bash
python3 -m http.server 8080
```

Then open `http://127.0.0.1:8080/`. Styles and script use relative paths so the same files work on GitHub Pages under `/grok_bot_testing/`.

### GitHub Pages

The repository publishes the `main` branch (root folder) at:

https://mohanakanna-iopex.github.io/grok_bot_testing/

That address serves the default branch. The tracker page shows up there after the scaffold is merged to `main`.

### Unit tests

The domain and storage helpers are covered with Node's built-in test runner. No packages to install.

```bash
node --test
```
