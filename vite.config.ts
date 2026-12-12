import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url))

// base './': the build runs from any folder, opened as a plain file tree
// two pages: Bermuda (index.html) and Space (space.html), which shares nothing with it
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { rollupOptions: { input: { main: page('./index.html'), space: page('./space.html') } } },
})
