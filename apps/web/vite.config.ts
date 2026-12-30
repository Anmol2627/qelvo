import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2022",
    emptyOutDir: false,
    rollupOptions: {
      output: { manualChunks: { auth: ["@supabase/supabase-js"] } },
    },
  },
  server: { proxy: { "/api": "http://localhost:8000" } },
});
