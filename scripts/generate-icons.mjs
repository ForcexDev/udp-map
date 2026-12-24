// Ejecutar con node scripts/generate-icons.mjs desde la raíz del proyecto.
import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'node:fs'

const svg = readFileSync('public/favicon.svg', 'utf8')
function render(size, source = svg) {
  return new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng()
}

for (const size of [64, 192, 512]) {
  writeFileSync(`public/pwa-${size}x${size}.png`, render(size))
}
// iOS y los lanzadores aplican su propia máscara.
const square = svg.replace('rx="8"', 'rx="0"')
writeFileSync('public/apple-touch-icon-180x180.png', render(180, square))
// Escala 0.82 centrada para mantener las esquinas dentro de la zona segura (r <= 40 %).
writeFileSync(
  'public/maskable-icon-512x512.png',
  render(512, square.replace('<g>', '<g transform="translate(2.88 2.88) scale(.82)">')),
)

// ICO de una entrada con PNG embebido.
const png = render(32)
const header = Buffer.from([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0])
header.writeUInt32LE(png.length, 14)
writeFileSync('public/favicon.ico', Buffer.concat([header, png]))
