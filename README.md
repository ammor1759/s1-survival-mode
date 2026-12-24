# S1 Survival Mode

A mobile-first French study app demo built with React, Vite, Tailwind CSS, Zustand, and IndexedDB.

## Run locally

```sh
npm ci
npm run dev
```

## Demo features

- Sample lessons and quizzes for six S1 subjects
- Local progress, summaries, YouTube links, and image storage
- Dark, responsive interface

Course texts are demonstration examples, not official course materials. PDF import, OCR, and AI features are not included.

## Publish on GitHub Pages

For the first deployment, open the repository's **Settings → Pages**, choose **GitHub Actions** as the build and deployment source, then run the **Deploy to GitHub Pages** workflow from the Actions tab. Later pushes to `main` deploy automatically.

## Checks

```sh
npm run lint
npm run build
```
