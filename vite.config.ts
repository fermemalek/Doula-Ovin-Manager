import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

export default defineConfig({
  base: './',
  plugins: [react(), {
    name: 'doula-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle).filter(path => path.startsWith('assets/') && !path.endsWith('.map'))
      this.emitFile({ type: 'asset', fileName: 'ov-offline.js',
        source: 'const files = ' + JSON.stringify(['index.html', ...assets]) + ';\n' +
          readFileSync('offline-worker.js', 'utf8') })
    }
  }],
})
