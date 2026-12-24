import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  build: {
    // The CLI bundle goes next to dist/app, so it must not wipe the folder.
    emptyOutDir: !isSsrBuild,
    chunkSizeWarningLimit: 800,
  },
}))
