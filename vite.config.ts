import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { workPost } from "./scripts/work-post";

export default defineConfig({
  base: "/",
  plugins: [workPost(), react()],
  build: {
    rollupOptions: {
      input: {
        home: "index.html",
        work: "work/index.html",
        "work-long-horizon": "work/exploring-rl-for-long-horizon-tasks/index.html",
        "work-preview-redirect": "work/the-ticket-at-turn-5/index.html",
        thoughts: "thoughts/index.html",
        fitness: "fitness/index.html",
        books: "books/index.html",
        eats: "eats/index.html",
        travel: "travel/index.html",
        "travel-belgium": "travel/belgium/index.html",
        "travel-london": "travel/london/index.html",
        "travel-amsterdam": "travel/amsterdam/index.html",
        "travel-guatemala": "travel/guatemala/index.html",
        "travel-mexico-city": "travel/mexico-city/index.html",
        "travel-hyderabad": "travel/hyderabad/index.html",
        "travel-kashmir": "travel/kashmir/index.html",
      },
    },
  },
});
