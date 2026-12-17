import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { Resvg } from '@resvg/resvg-js'

// 编译时列出本站应用资源。媒体源、影片、海报和同域其他项目均不在离线列表中。
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'pianyu-offline',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const hash = createHash('sha256')
        for (const file of Object.values(bundle))
          hash.update(file.type === 'asset' ? file.source : file.code)
        for (const width of [192, 512]) {
          const source = new Resvg(readFileSync('public/icon.svg'), {
            fitTo: { mode: 'width', value: width },
          })
            .render()
            .asPng()
          const fileName = 'icon-' + width + '.png'
          this.emitFile({ type: 'asset', fileName, source })
        }
        const files = ['icon.svg', 'app.webmanifest', 'island.svg']
        for (const path of files) hash.update(readFileSync('public/' + path))
        const worker = readFileSync('src/sw.js', 'utf8')
        const version = hash.update(worker).digest('hex').slice(0, 16)
        const assets = [
          ...Object.keys(bundle).filter((path) => path !== 'index.html'),
          ...files,
        ].map((path) => '/' + path)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: worker
            .replace('__VERSION__', version)
            .replace('__ASSETS__', JSON.stringify(assets)),
        })
      },
    },
  ],
  build: { target: 'es2020' },
})
