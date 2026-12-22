import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { federation } from "@module-federation/vite";

const amh = fileURLToPath(new URL("../amh/src", import.meta.url));
const amhFonts = fileURLToPath(new URL("../amh/public/fonts/manrope", import.meta.url)).replaceAll("\\", "/");
const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      // Dev only: reloading on an app route (/customer) found no file and showed a blank page; serve the standalone page instead
      name: "standalone-route-fallback",
      configureServer: (server) =>
        void server.middlewares.use((req, _res, next) => {
          // amh's stylesheet asks for its own Manrope files, which this app does not have
          if (req.url?.startsWith("/fonts/manrope/")) req.url = req.url.replace("/fonts/manrope", `/@fs/${amhFonts}`);
          if (req.headers.accept?.includes("text/html") && !req.url?.split("?")[0].includes(".")) req.url = "/standalone.html";
          next();
        }),
    },
    federation({
      name: "dashboard",
      filename: "remoteEntry.js",
      dts: false,
      // Dev only matters: standalone.html is a remote page without a host, so the shared react must be set up before the entry runs
      hostInitInjectLocation: "entry",
      exposes: { "./Application": "./src/application.tsx", "./Pages": "./src/pages.ts" },
      shared: { react: { singleton: true }, "react-dom": { singleton: true } },
    }),
  ],
  // Dev only: the standalone page draws amh's real header and page menu from the amh checkout next to this one.
  // shortcut: needs ../amh beside this repo for `npm run dev`; the build leaves the standalone page out, so it never does
  // "~" is this app (shadcn imports); in dev "@" is amh, so shadcn cannot use its usual "@/" here
  resolve: { alias: (command === "serve" ? { "~": src, "@": amh } : { "~": src }) as Record<string, string>, dedupe: command === "serve" ? ["react", "react-dom"] : [] },
  build: { target: "es2022", rollupOptions: { input: "src/application.tsx" } },
  // amh loads remoteEntry.js from another origin, so both servers allow CORS
  server: { host: "127.0.0.1", port: 3100, strictPort: true, cors: true, fs: { allow: [".", amh, amhFonts] } },
  preview: { host: "127.0.0.1", port: 3100, strictPort: true, cors: true },
}));
