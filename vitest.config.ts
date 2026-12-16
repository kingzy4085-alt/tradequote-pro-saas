import { defineConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'react' },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.git/**', '**/.claude/**', '**/.worktrees/**'],
  },
  resolve: {
    alias: [
      { find: '@/middleware', replacement: path.resolve(__dirname, 'middleware.ts') },
      { find: '@/lib', replacement: path.resolve(__dirname, 'lib') },
      { find: '@/app', replacement: path.resolve(__dirname, 'app') },
      { find: '@/components', replacement: path.resolve(__dirname, 'components') },
      { find: '@', replacement: path.resolve(__dirname, '.') },
    ],
    extensions: ['.js', '.ts', '.tsx', '.json'],
    dedupe: ['react', 'react-dom'],
  },
});