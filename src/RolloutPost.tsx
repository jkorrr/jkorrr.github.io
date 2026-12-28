import { useEffect } from "react";
import rolloutPost from "../content/work/long-horizon-training.post.md";
import "katex/dist/katex.min.css";
import { Evaluation, Traces, figures } from "./RolloutFigures";
import "./rollout-figures.css";

const bylineDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(rolloutPost.date));

export function RolloutPost() {
  useEffect(() => {
    // The browser can try to follow the fragment before this lazy route mounts.
    const hash = window.location.hash;
    if (!hash || window.scrollY > 0) return;
    const heading = document.getElementById(hash.slice(1));
    if (!heading?.matches(".rollout-prose :is(h2, h3, h4)")) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled && hash === window.location.hash && window.scrollY === 0) {
        heading.scrollIntoView({ behavior: "instant" });
      }
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <main id="main-content" className="document-page rollout-page">
      <article className="rollout-article" aria-labelledby="rollout-title">
        <header className="rollout-header">
          <a href="/work/" className="rollout-back">back to work</a>
          <h1 id="rollout-title">{rolloutPost.title}</h1>
          <ul className="rollout-byline" aria-label="Post details">
            <li>{rolloutPost.author}</li>
            <li><time dateTime={rolloutPost.date}>{bylineDate}</time></li>
            {rolloutPost.codeUrl && <li><a href={rolloutPost.codeUrl}>Code on GitHub</a></li>}
          </ul>
          {rolloutPost.description ? <p className="rollout-deck">{rolloutPost.description}</p> : null}
        </header>

        {rolloutPost.headings.length > 0 ? (
          <nav className="rollout-contents" aria-label="Article sections">
            <ul role="list">
              {rolloutPost.headings.map(({ id, title }) => (
                <li key={id}><a href={`#${id}`}>{title}</a></li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="rollout-prose">
          {rolloutPost.blocks.map((block, index) => {
            if ("figure" in block) {
              if (block.figure === "retailEvaluation" || block.figure === "retailTraces") {
                const Chart = block.figure === "retailEvaluation" ? Evaluation : Traces;
                return rolloutPost.retail && <Chart key={index} study={rolloutPost.retail} />;
              }
              const Figure = figures[block.figure];
              return <Figure key={index} />;
            }
            // Vite compiles the local Markdown with raw HTML disabled.
            return <div key={index} dangerouslySetInnerHTML={{ __html: block.html }} />;
          })}
        </div>
      </article>
    </main>
  );
}
