import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5180, // 5173 (Vite default) is often taken by other projects
    // In development the browser only talks to Vite (5173); Vite forwards API calls to Express (4000).
    // Same origin for the browser, so the API never needs to allow other sites (no CORS).
    proxy: { "/api": "http://localhost:4000", "/uploads": "http://localhost:4000", "/docs": "http://localhost:4000" },
  },
});
