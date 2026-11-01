import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// https://vite.dev/config/
// `vite build --mode portable` inlines everything (JS, CSS, fonts, sample MIDI) into one HTML file
// that runs by double-click, with no server or install.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'portable' ? [react(), viteSingleFile()] : [react()],
  base: './',
  build: {
    outDir: mode === 'portable' ? 'dist-portable' : 'dist',
    // three.js + postprocessing + Tone.js form one large, cache-friendly vendor bundle.
    chunkSizeWarningLimit: 2500,
  },
}))
