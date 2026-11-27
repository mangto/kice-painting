import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 상대 경로로 빌드해 GitHub Pages(/저장소이름/) 등 어느 경로에 올려도 동작
  base: './',
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 1500 },
});
