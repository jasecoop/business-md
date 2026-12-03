import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { compileBrain } from "./scripts/compile-brain.mjs";
import { isRecentWorkSave } from "./scripts/write-work.mjs";
import { companyRoots } from "./scripts/companies.mjs";
import {
  companyToolsMiddleware,
  disposeLocalTools,
} from "./scripts/company-tools-local.mjs";
import { memoryMiddleware } from "./scripts/memory-local.mjs";
import { mapperMiddleware } from "./scripts/mapper-local.mjs";
import { companyIdentityMiddleware } from "./scripts/company-identity.mjs";
import { onboardingProfileMiddleware } from "./scripts/onboarding-profile.mjs";
import { brainMiddleware, isRecentSourceSave } from "./scripts/write-brain.mjs";
import { planMiddleware } from "./scripts/local-plan.mjs";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "company-brain-markdown",
      buildStart() {
        compileBrain();
      },
      handleHotUpdate({ file }) {
        // Source changes trigger one explicit reload after validation. Do not
        // interrupt an editor's save response with a generated JSON HMR event.
        if (file.endsWith("/src/generated/brain.json")) return [];
      },
      configureServer(server) {
        server.middlewares.use(planMiddleware);
        server.middlewares.use(companyToolsMiddleware);
        server.httpServer?.once("close", () => {
          void disposeLocalTools();
        });
        server.middlewares.use(memoryMiddleware);
        server.middlewares.use(mapperMiddleware);
        server.middlewares.use(companyIdentityMiddleware);
        server.middlewares.use(onboardingProfileMiddleware);
        server.middlewares.use(brainMiddleware);
        const roots = Object.values(companyRoots);
        server.watcher.add(roots);
        let refreshTimer: ReturnType<typeof setTimeout>;
        server.watcher.on("all", (event, path) => {
          // A registered client may live inside the parent's memory/projects.
          // Apply exclusions relative to the most specific company boundary.
          const ownerRoot = roots
            .filter((root) => path.startsWith(root))
            .sort((a, b) => b.length - a.length)[0];
          const companyPath = ownerRoot
            ? path.slice(ownerRoot.length).replace(/^\//, "")
            : "";
          if (
            !["add", "change", "unlink"].includes(event) ||
            isRecentWorkSave(path) ||
            isRecentSourceSave(path) ||
            !roots.some((root) => path.startsWith(root)) ||
            path.includes("/.control-station/generated/") ||
            path.includes("/.control-station/mapper/") ||
            companyPath.startsWith("memory/") ||
            !/\.(md|json)$/.test(path)
          )
            return;
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            try {
              // Only the company that owns the changed file; other registered
              // workspaces may not be checked out on this machine.
              for (const [id, root] of Object.entries(companyRoots)) {
                if (root !== ownerRoot) continue;
                if (id === "footwear-example") compileBrain();
                else
                  compileBrain(
                    root,
                    resolve(root, ".control-station/generated/brain.json"),
                  );
              }
              server.ws.send({ type: "full-reload" });
            } catch (error) {
              const message =
                error instanceof Error ? error.message : String(error);
              server.config.logger.error(message);
              server.ws.send({
                type: "error",
                err: { message, stack: "", plugin: "company-brain-markdown" },
              });
            }
          }, 250);
        });
      },
    },
  ],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.local-memory/**",
        "**/.local-tools/**",
        "**/.wrangler/**",
        "**/.dev.vars*",
        ...Object.values(companyRoots).map(
          (root) => resolve(root, "memory") + "/**",
        ),
      ],
    },
  },
  build: {
    rollupOptions: {
      input: {
        station: resolve(import.meta.dirname, "index.html"),
        companyTools: resolve(import.meta.dirname, "team-tools.html"),
        personalTools: resolve(import.meta.dirname, "connectors.html"),
        account: resolve(import.meta.dirname, "account.html"),
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
});
