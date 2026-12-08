# grok_bot_testing

Testing Grok Bot

## iOPEX Task Tracker

A single static page for tracking team tasks in this browser. Version 1 uses plain HTML, CSS, and JavaScript: `index.html`, `styles.css`, and `app.js` at the repo root. There is no framework, build step, or backend.

Enter a title, an owner, and a due date, then choose Add task. The task appears in the list in the order it was added. Check Done to mark it finished: the title is struck through, the box stays checked, and that choice is saved with the task. Uncheck Done to open it again. Choose Delete on a row to remove that task at once. A refresh shows the list without it, and the other tasks stay in the order they were added. Tasks are saved in this browser under the localStorage key `iopexTaskTracker.v1`. Overdue highlighting and filtering are the following issues.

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

Pull requests run the same command in GitHub Actions.
