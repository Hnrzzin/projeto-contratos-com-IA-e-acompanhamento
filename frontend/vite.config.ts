import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    port: 5173,
    proxy: { "/api": { target: process.env.BACKEND_URL ?? "http://127.0.0.1:3000", rewrite: (p) => p.replace(/^\/api/, "") } },
  },
});

