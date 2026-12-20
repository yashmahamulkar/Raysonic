import { defineConfig, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    {
      name: 'treat-js-files-as-jsx',
      async transform(code, id) {
        if (!id.match(/src\/.*\.js$/)) return null;
        return transformWithEsbuild(code, id, {
          loader: 'jsx',
          jsx: 'automatic',
        });
      },
    },
    react(),
  ],
  optimizeDeps: {
    esbuildOptions: {
      loader: {
        '.js': 'jsx',
      },
    },
  },
  server: {
    port: 3000,
    watch: {
      ignored: ['**/.taste-skill/**'],
    },
    proxy: {
      '/api': 'http://localhost:5000',
      '/signup': {
        target: 'http://localhost:5000',
        bypass(req) {
          if (req.method === 'GET' && req.headers.accept?.includes('text/html')) {
            return '/';
          }
        },
      },
      '/homepagedata': 'http://localhost:5000',
      '/chartdata': 'http://localhost:5000',
      '/cctvdata': 'http://localhost:5000',
      '/stop_feed': 'http://localhost:5000',
      '/health': 'http://localhost:5000',
      '/ws': {
        target: 'ws://localhost:5000',
        ws: true,
      },
    },
  },
});
