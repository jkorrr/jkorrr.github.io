import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import katex from "katex";
import MarkdownIt from "markdown-it";
import { normalizePath, type Plugin } from "vite";
import { parse } from "yaml";

const source = new URL("../content/work/long-horizon-training.post.md", import.meta.url);
const markdown = new MarkdownIt({ html: false });
const figures = ["system", "loop", "order", "backlog", "backpressure", "age", "conversation", "ratios", "ppo", "prefix", "tokens", "centering", "evaluation", "traces", "feedback", "retailEvaluation", "retailTraces"] as const;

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

const retailSetup = new URL("../content/work/retail-setup.md", import.meta.url);
const reviewedFile = new URL("../content/work/retail-results.json", import.meta.url);
const draftFile = new URL("../data/private/retail-preview.json", import.meta.url);

async function readResults(file: URL) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// The live monitor can only stage a draft. A production build never reads it.
async function withStudy(text: string, dev: boolean) {
  const reviewed = await readResults(reviewedFile);
  if (!reviewed && !dev) return readPost(text);
  const plan = reviewed ?? await readResults(draftFile);
  if (!plan) return readPost(text);
  const retail = plan.runs ? plan : null;
  const labels: Record<string, string | number> = {
    heading: reviewed ? "Experimental Setup" : "Next experiment · Retail",
    train: plan.train, heldout: plan.heldout, model: plan.model, seed: plan.seed,
    repeats: plan.attempts / plan.heldout, checkpoints: plan.checkpoints.join(", "),
  };
  const setup = (await readFile(retailSetup, "utf8")).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in labels)) throw new Error("Unknown Retail field " + key);
    return String(labels[key]);
  });
  let after = "";
  if (reviewed) {
    const start = text.search(/^### Experimental Setup\s*$/m);
    if (start < 0) throw new Error("Missing experimental setup heading");
    const following = text.slice(start).search(/^## /m);
    if (following !== -1) after = "\n\n" + text.slice(start + following);
    text = text.slice(0, start);
  }
  const status = reviewed ? "### Results" : retail
    ? "#### Retail results · local preview"
    : "*Local preview. The plots will appear once both runs and their evaluations are verified.*";
  const charts = retail ? "\n\n::figure retailEvaluation\n\n::figure retailTraces" : "";
  return { ...readPost(text + "\n\n" + setup + "\n" + status + charts + after), retail };
}

export function workPost(): Plugin {
  let dev = false;
  return {
    configResolved(config) { dev = config.command === "serve"; },
    name: "work-post-markdown",
    configureServer(server) {
      // Optional snapshots don't exist on a fresh checkout. Watch for creation too.
      const files = [retailSetup, reviewedFile, draftFile].map(url => normalizePath(fileURLToPath(url)));
      server.watcher.add(files);
      server.watcher.on("all", (event, path) => {
        if (!["add", "change", "unlink"].includes(event) || !files.includes(normalizePath(path))) return;
        const modules = server.moduleGraph.getModulesByFile(normalizePath(fileURLToPath(source)));
        for (const mod of modules ?? []) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      });
    },
    transform: {
      filter: { id: /\.post\.md(?:\?[^#]*)?$/ },
      async handler(text, id) {
        if (id.endsWith("?meta")) {
          const post = readPost(text);
          return { code: `export default ${JSON.stringify({ title: post.title, date: post.date })};`, map: null };
        }
        const post = await withStudy(text, dev);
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
