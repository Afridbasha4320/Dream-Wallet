// QA only: the real app against the local Firebase emulators (Auth 9099, Firestore 8181).
// Run: npx vite --config e2e/emu/vite.emu.config.ts   (port 8098)
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

const root = path.resolve(__dirname, "../..").replace(/\\/g, "/");
export default defineConfig({
  root,
  plugins: [
    {
      name: "emu-firebase",
      enforce: "pre",
      async resolveId(src, importer, opts) {
        if (src === "virtual:pwa-register/react") return `${root}/e2e/emu/pwa.ts`;
        if (importer?.replace(/\\/g, "/").includes("/e2e/emu/")) return null;
        const r = await this.resolve(src, importer, { ...opts, skipSelf: true });
        if (r && r.id.replace(/\\/g, "/").endsWith("/src/lib/firebase.ts")) return `${root}/e2e/emu/firebase-emu.ts`;
        return null;
      },
    },
    TanStackRouterVite({ routesDirectory: `${root}/src/routes`, generatedRouteTree: `${root}/src/routeTree.gen.ts` }),
    react(),
    tailwindcss(),
    tsconfigPaths({ root }),
  ],
  server: { port: 8098, strictPort: true },
});
