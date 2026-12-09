// Converte para MP4 os GIFs novos de public/gifs (saída do Gemini) e apaga o GIF.
// O app só lê .mp4 (src/data/exerciseGifs.js); o MP4 fica ~96% menor que o GIF.
// Uso: node scripts/gif-para-mp4.mjs   (precisa do ffmpeg no PATH)
import { readdirSync, rmSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const DIR = 'public/gifs'
const gifs = readdirSync(DIR).filter(f => f.toLowerCase().endsWith('.gif'))
if (!gifs.length) { console.log('Nenhum .gif para converter.'); process.exit(0) }

let falhas = 0
for (const gif of gifs) {
  const entrada = join(DIR, gif)
  const saida = join(DIR, gif.replace(/\.gif$/i, '.mp4'))
  const r = spawnSync('ffmpeg', [
    '-v', 'error', '-y', '-i', entrada, '-an', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', saida,
  ], { stdio: 'inherit' })
  if (r.status === 0 && existsSync(saida)) { rmSync(entrada); console.log(`ok  ${gif}`) }
  else { falhas++; console.error(`ERRO ${gif}`) }
}
process.exit(falhas ? 1 : 0)
