import { defineConfig } from "vitest/config";

// Testes rodam a partir da raiz de app/ (o vite.config.ts aponta para web/).
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
