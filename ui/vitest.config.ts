import { defineConfig } from 'vitest/config';

// The @sbui packages ship extensionless ESM imports that Node cannot load on its own; let Vite process them.
export default defineConfig({
  test: {
    server: { deps: { inline: [/@sbui\//] } },
  },
});
