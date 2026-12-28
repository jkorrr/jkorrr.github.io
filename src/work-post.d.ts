declare module "*.post.md" {
  const post: {
    title: string;
    description: string;
    author: string;
    date: string;
    codeUrl: string;
    retail?: import("./RolloutFigures").Study | null;
    headings: Array<{ id: string; title: string }>;
    blocks: Array<{ html: string } | { figure: keyof typeof import("./RolloutFigures").figures | "retailEvaluation" | "retailTraces" }>;
  };
  export default post;
}

declare module "*.post.md?meta" {
  const meta: { title: string; date: string };
  export default meta;
}
