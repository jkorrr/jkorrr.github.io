import { readFile } from "node:fs/promises";
import katex from "katex";
import MarkdownIt from "markdown-it";
import type { Plugin } from "vite";
import { parse } from "yaml";

const source = new URL("../content/work/long-horizon-training.post.md", import.meta.url);
const markdown = new MarkdownIt({ html: false });
const figures = ["system", "loop", "order", "backlog", "backpressure", "age", "conversation", "ratios", "ppo", "prefix", "tokens", "centering", "evaluation", "traces", "feedback"] as const;

markdown.inline.ruler.before("escape", "work_inline_math", (state, silent) => {
  if (!state.src.startsWith("\\(", state.pos)) return false;
  const end = state.src.indexOf("\\)", state.pos + 2);
  if (end === -1 || end + 2 > state.posMax) return false;
  if (!silent) state.push("work_inline_math", "", 0).content = state.src.slice(state.pos + 2, end);
  state.pos = end + 2;
  return true;
});

markdown.renderer.rules.work_inline_math = (tokens, index) => {
  const tex = tokens[index].content;
  try {
    return katex.renderToString(tex, { trust: false });
  } catch {
    return '<code class="rollout-math-error">' + markdown.utils.escapeHtml(tex) + "</code>";
  }
};

const renderFence = markdown.renderer.rules.fence!;
markdown.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  if (token.info.trim() !== "math") return renderFence(tokens, index, options, env, renderer);

  const tex = token.content.trim();
  let rendered: string;
  try {
    rendered = katex.renderToString(tex, { displayMode: true, trust: false });
  } catch {
    return `<pre class="rollout-math-error" aria-label="Unrendered equation">${markdown.utils.escapeHtml(tex)}</pre>\n`;
  }
  return `<div class="rollout-equation" role="region" aria-label="Equation" tabindex="0">${rendered}</div>\n`;
};

function figureName(text: string) {
  return figures.find((name) => text === `::figure ${name}`);
}

function headingText(tokens: ReturnType<typeof markdown.parseInline>[number]["children"]): string {
  return (tokens ?? []).map((token) => {
    if (token.type === "image") return headingText(token.children);
    if (token.type === "softbreak" || token.type === "hardbreak") return " ";
    return token.content;
  }).join("");
}

function readPost(text: string) {
  const frontMatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!frontMatter) throw new Error("The Work post needs a YAML header between --- lines.");

  const fields: Record<string, unknown> = parse(frontMatter[1]) ?? {};
  const { title, description, author, date, codeUrl } = fields;
  if (typeof title !== "string" || !title.trim() || typeof description !== "string" || typeof author !== "string") {
    throw new Error("The Work post needs a title, description, and author.");
  }

  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new Error("Use a valid YYYY-MM-DD date for the Work post.");
  }

  if (codeUrl && (typeof codeUrl !== "string" || !URL.canParse(codeUrl) || new URL(codeUrl).protocol !== "https:")) {
    throw new Error("Use an HTTPS URL for the Work post’s code link.");
  }

  const tokens = markdown.parse(text.slice(frontMatter[0].length), {});
  const headings: { id: string; title: string }[] = [];
  const blocks: Array<{ html: string } | { figure: (typeof figures)[number] }> = [];
  const usedIds = new Set(["root", "top", "main-content", "rollout-title"]);

  for (const [index, token] of tokens.entries()) {
    if (token.type !== "heading_open" || token.level !== 0) continue;
    const heading = headingText(tokens[index + 1].children).trim();
    if (!heading) continue;
    const slug = heading.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
    let id = slug;
    for (let suffix = 2; usedIds.has(id); suffix++) id = `${slug}-${suffix}`;
    usedIds.add(id);
    token.attrSet("id", id);
    if (token.tag === "h2") headings.push({ id, title: heading });
  }

  function appendMarkdown(start: number, end: number) {
    if (start === end) return;
    blocks.push({ html: markdown.renderer.render(tokens.slice(start, end), markdown.options, {}) });
  }

  let start = 0;
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "paragraph_open" || token.level !== 0) continue;
    const name = figureName(tokens[index + 1].content);
    if (!name) continue;
    appendMarkdown(start, index);
    blocks.push({ figure: name });
    start = index + 3;
  }
  appendMarkdown(start, tokens.length);

  return {
    title, description, author, date, codeUrl: typeof codeUrl === "string" ? codeUrl : "",
    headings, blocks,
  };
}

export function workPost(): Plugin {
  return {
    name: "work-post-markdown",
    transform: {
      filter: { id: /\.post\.md(?:\?[^#]*)?$/ },
      handler(text, id) {
        const post = readPost(text);
        if (id.endsWith("?meta")) {
          return { code: `export default ${JSON.stringify({ title: post.title, date: post.date })};`, map: null };
        }
        return { code: `export default ${JSON.stringify(post)};`, map: null };
      },
    },
    async transformIndexHtml(html, context) {
      if (!/[\\/]work[\\/]exploring-rl-for-long-horizon-tasks[\\/]index\.html$/.test(context.filename)) return;
      const post = readPost(await readFile(source, "utf8"));
      return html
        .replaceAll("%WORK_POST_TITLE%", () => markdown.utils.escapeHtml(post.title))
        .replaceAll("%WORK_POST_DESCRIPTION%", () => markdown.utils.escapeHtml(post.description));
    },
  };
}
