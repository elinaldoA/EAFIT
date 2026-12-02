// Narração completa dos Reels de dezembro: tudo o que aparece escrito é falado, cena por cena. A cena dura o
// necessário para a fala terminar (a voz nunca é acelerada) e a música abaixa enquanto há fala.
// SCRIPT[reel][cena] = [[quando dentro da cena (s), texto], ...], na ordem das cenas de
// marketing-reels-dezembro.mjs. Fala que começaria em cima da anterior espera ela terminar.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const VOICE = process.env.VOICE || 'pt-BR-AntonioNeural';
const RATE = process.env.RATE || '+14%'; // um pouco mais rápida e animada
const PITCH = process.env.PITCH || '+3Hz';
const GAP = 0.12; // pausa mínima entre duas falas
const SCENE_TAIL = 0.2; // respiro antes de trocar de cena
const END_TAIL = 0.9; // o final do vídeo faz fade: a última fala termina antes

export const SCRIPT = {
  fantasma: [
    [[0.1, 'Tem alguém querendo te passar.']],
    [[0.1, 'E essa pessoa é você.']],
    [[0.1, 'Escolha uma corrida antiga.']],
    [[0.1, 'Está ganhando?'], [1.7, 'Doze segundos à frente!']],
    [[0.1, 'Fim da corrida: doze segundos mais rápido.'], [1.4, 'Ganhou de você!']],
    [[0.1, 'Aceita o duelo? Link na bio.']],
  ],
  'peito-perna': [
    [[0.1, 'Eu treino o corpo todo.']],
    [[0.1, 'O corpo todo: supino, supino, supino e supino.']],
    [[0.1, 'Dia de perna?'], [1.4, 'Silêncio.']],
    [[0.1, 'O app conta cada série.']],
    [[0.1, 'E entrega: ficando para trás, posterior de coxa e quadríceps.']],
    [[0.1, 'Tá bom.'], [0.7, 'Perna.']],
    [[0.1, 'Marque quem foge do dia de perna. Link na bio.']],
  ],
  anilhas: [
    [[0.1, 'Oitenta quilos.'], [1.2, 'Barra de vinte, sobram sessenta, vai um...']],
    [[0.1, 'Resultado da conta:'], [0.9, 'deu errado!']],
    [[0.1, 'Um toque em Anilhas.']],
    [[0.1, 'Pronto: vinte e cinco mais cinco de cada lado.']],
    [[0.1, 'Energia no supino, não na conta.']],
    [[0.1, 'Já montou a barra torta? Link na bio.']],
  ],
  personal: [
    [[0.1, 'Vida de personal: que horas é a aula? Já paguei? Pode remarcar?']],
    [[0.1, 'Chega de depender da memória.']],
    [[0.1, 'Agende, e o aluno confirma.']],
    [[0.1, 'Cobre e dê baixa.'], [2, 'O pagamento é fora do app.']],
    [[0.1, 'Organize seus alunos. Link na bio.']],
  ],
  desenho: [
    [[0.1, 'O que o seu percurso parece?']],
    [[0.1, 'Um coração?']],
    [[0.1, 'Um peixe?']],
    [[0.1, 'Um macarrão?']],
    [[0.1, 'Monte o cartão da corrida.']],
    [[0.1, 'Poste e marque a gente.']],
    [[0.1, 'Qual desenho sai da sua rua? Link na bio.']],
  ],
};

// Com EDGE_TTS=caminho do programa edge-tts (pip install edge-tts), usa a voz neural da Microsoft pela
// internet (o texto das falas é enviado ao serviço). Sem ele, a voz Daniel do Windows, que é mais robótica.
function speak(lines, json) {
  if (process.env.EDGE_TTS) {
    for (const { text, out } of lines) execFileSync(process.env.EDGE_TTS, ['--voice', VOICE, `--rate=${RATE}`, `--pitch=${PITCH}`, '--text', text, '--write-media', out]);
    return;
  }
  writeFileSync(json, JSON.stringify(lines.map(({ text, out }) => ({ text, out }))));
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'marketing-reels-dezembro-tts.ps1'), '-Json', json], { stdio: 'inherit' });
}

const seconds = file => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());

// Gera as falas e calcula o tempo de cada uma. `base` são as durações mínimas das cenas; devolve as durações
// finais, o total (segundos inteiros) e as falas com o instante em que entram no vídeo.
export function narration(name, base) {
  const script = SCRIPT[name];
  if (script.length !== base.length) throw new Error(`${name}: narração com ${script.length} cenas, vídeo com ${base.length}`);
  const lines = script.flatMap((scene, s) => scene.map(([offset, text], i) => (
    { scene: s, offset, text, out: join(tmpdir(), `eafit-dez-${name}-${s}-${i}.wav`) }
  )));
  speak(lines, join(tmpdir(), `eafit-dez-${name}.json`));
  for (const line of lines) {
    // As vozes deixam silêncio nas pontas: corta antes de medir.
    const trimmed = line.out.replace(/\.wav$/, '-t.wav');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', line.out, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', trimmed]);
    line.out = trimmed;
    line.length = seconds(trimmed);
  }
  let start = 0;
  const durations = base.map((min, s) => {
    let end = 0;
    for (const line of lines.filter(l => l.scene === s)) {
      const at = Math.max(line.offset, end ? end + GAP : 0);
      line.at = start + at;
      end = at + line.length;
    }
    const dur = Math.max(min, end + (s === base.length - 1 ? END_TAIL : SCENE_TAIL));
    start += dur;
    return dur;
  });
  const total = Math.ceil(start);
  durations[durations.length - 1] += total - start;
  return { durations, total, lines };
}

// Mistura as falas com a música (`song` a partir de `start`) e devolve o WAV pronto. A música é lida com folga:
// os filtros entregam alguns segundos a menos do que recebem e, sem isso, a última fala saía cortada.
export function narratedWav(name, { total, lines }, { song, start }) {
  const out = join(tmpdir(), `eafit-dez-${name}-mix.wav`);
  const graph = [
    '[0:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-24:TP=-3:LRA=7[music]',
    ...lines.map((line, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(line.at * 1000)}:all=1[v${i}]`),
    `${lines.map((_, i) => `[v${i}]`).join('')}amix=inputs=${lines.length}:normalize=0,volume=1.6,apad,aresample=48000,aformat=channel_layouts=stereo,asplit=2[voice][key]`,
    '[music][key]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=500[ducked]',
    '[voice][ducked]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=0.95[out]',
  ].join(';');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(start), '-t', String(total + 6), '-i', song,
    ...lines.flatMap(l => ['-i', l.out]), '-filter_complex', graph, '-map', '[out]', '-t', String(total), out]);
  return out;
}
