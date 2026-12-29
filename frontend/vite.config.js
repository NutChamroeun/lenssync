import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'lenssync-shell',
      apply: 'build',
      writeBundle({ dir }, bundle) {
        const files = [
          'index.html',
          'manifest.webmanifest',
          'pair.svg',
          ...readdirSync('public/icons').map((name) => 'icons/' + name),
          ...Object.keys(bundle).filter((name) => name.startsWith('assets/') && !name.endsWith('.map')),
        ]
        const worker = readFileSync('src/worker.js', 'utf8')
        const hash = createHash('sha256').update(worker)
        for (const file of files) hash.update(file).update(readFileSync(join(dir, file)))
        writeFileSync(
          join(dir, 'sw.js'),
          worker
            .replace('BUILD_ID', JSON.stringify(hash.digest('hex').slice(0, 16)))
            .replace('SHELL_FILES', JSON.stringify(files.map((f) => '/' + f))),
        )
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:9000',
      '/ws': { target: 'ws://localhost:9000', ws: true },
    },
  },
})
