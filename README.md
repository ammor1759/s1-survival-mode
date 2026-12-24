# S1 Survival Mode

A mobile-first French study app demo built with React, Vite, Tailwind CSS, Zustand, and IndexedDB.

## Run locally

```sh
npm ci
npm run dev
```

## Demo features

- Sample lessons and quizzes for six S1 subjects
- Personal revision planner with subjects, due dates, and completion tracking
- Local progress, summaries, YouTube links, and image storage
- Import PDFs up to 30 MB / 500 pages and search extracted text in the browser
- Search for USMBA S1 Gestion professors on the web and keep a private local list
- Dark, responsive interface

Course texts are demonstration examples, not official course materials. PDFs are processed locally; only extracted text is saved in this browser, and nothing is uploaded. Scanned PDFs need OCR, which is not included. Professor search opens external web search; local professor entries are not shared between users. There is no verified, complete public directory of every USMBA professor in this demo.

## Publish on GitHub Pages

For the first deployment, open the repository's **Settings → Pages** and choose **GitHub Actions** as the build and deployment source. The workflow runs on pushes to `main` and can be started from the Actions tab. If GitHub marks a push run as requiring approval, approve it or start **Deploy to GitHub Pages** manually.

## Checks

```sh
npm run lint
npm run build
```
