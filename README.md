# jkorr — a place for unfinished things

A single-page, writing-first personal site built with React, TypeScript, Vite, and Motion.

## Local development

```bash
npm install
npm run dev
```

Update homepage copy, social links, and curated essay entries in `src/content.ts`.

Edit [Exploring RL for Long-Horizon Tasks](content/work/long-horizon-training.post.md) in Markdown. The YAML header controls the title, description, byline, and optional code link. Write under the existing headings and add an `##` heading for each new section. The site builds the contents links from those headings automatically.

Move a figure by editing its own paragraph, such as `::figure loop`. Leave a blank line on either side. The figure names are listed in [RolloutFigures.tsx](src/RolloutFigures.tsx). The SVGs in `public/long-horizon` contain editable scenes and open directly in Excalidraw.

For a display equation, put LaTeX in a fenced code block with `math` after the opening fence. For inline math, write `\(x^2\)`. A formula with a syntax error shows its source in the preview while you edit.

## Publishing

The GitHub Pages workflow builds and deploys the site whenever `main` is pushed to the `jkorrr.github.io` repository.
