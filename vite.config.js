import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The dev server must never hand out the database or secrets that sit in the project folder.
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem,key}', '*.db*', '**/.git/**', '**/data/**'] } },
  // The HEIC decoder is a large file by nature and only loads on its own page.
  build: { chunkSizeWarningLimit: 3500 },
});
