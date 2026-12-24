# S1 Survival Mode

A mobile-first French study app demo built with React, Vite, Tailwind CSS, Zustand, and IndexedDB.

## Run locally

```sh
npm ci
npm run dev
```

## Features

- Seven editable module placeholders (replace them with your current syllabus)
- Cold quizzes built from your own questions; wrong answers reveal your correction note
- TD templates and past-exam pattern tracking
- Personal revision triage based on quiz scores and an exam date
- JSON export/import backup that merges instead of overwriting local data
- Shareable links for an individual quiz (the link contains its questions and corrections)
- Import PDFs up to 30 MB / 500 pages and search extracted text in the browser
- French and Arabic OCR for scanned pages; confidence under 80% is flagged
- USMBA professor intel, test-style tags, linked resources, and manually tracked notices
- Local progress, summaries, YouTube links, and image storage

Course content and professor insights are user-created, not official or verified. PDF files and OCR processing stay in the browser; OCR worker, WebAssembly core, and French/Arabic language models are bundled with the app. Professor searches open an external search engine; notices are logged manually, not monitored automatically. Local data is not synced between devices; use the JSON backup to transfer it.

## Publish on GitHub Pages

For the first deployment, open the repository's **Settings → Pages** and choose **GitHub Actions** as the build and deployment source. The workflow runs on pushes to `main` and can be started from the Actions tab. If GitHub marks a push run as requiring approval, approve it or start **Deploy to GitHub Pages** manually.

## Checks

```sh
npm run lint
npm run build
```
