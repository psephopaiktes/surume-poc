import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rolldown } from 'rolldown'

const read = path => readFileSync(path, 'utf8')
const scripts = ['world', 'graphics', 'stage', 'actors', 'input', 'main']
const bundle = await rolldown({ input: './.build/renderer.js', platform: 'browser' })
const { output } = await bundle.generate({ format: 'iife', name: 'Surume3D', minify: true })
await bundle.close()
if (output.length !== 1 || output[0].imports.length) throw Error('3D描画を単体ファイルにまとめられませんでした。')
const game = [
  '/* ' + read('node_modules/three/LICENSE') + ' */',
  output[0].code,
  ...scripts.map(name => read('.build/' + name + '.js'))
].join('\n').replace(/<\/script/gi, '<\\/script')
const html = read('src/game.html')
  .replace('/* STYLE */', () => read('src/style.css'))
  .replace('/* DESKTOP */', () => read('src/vendor/qr.js')+'\n'+read('.build/desktop.js'))
  .replace('/* GAME */', () => game)
mkdirSync('docs', { recursive: true })
writeFileSync('docs/index.html', html)
