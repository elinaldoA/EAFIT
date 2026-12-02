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
const GAP = 0.12; // pausa mínima entre duas falas
const SCENE_TAIL = 0.3; // respiro antes de trocar de cena
const END_TAIL = 1; // o final do vídeo faz fade: a última fala termina antes

export const SCRIPT = {
  fantasma: [
    [[0.2, 'Tem alguém querendo te ultrapassar.']],
    [[0.2, 'E essa pessoa é você.']],
    [[0.2, 'Escolha uma corrida antiga e toque em: correr de novo contra esta.']],
    [[0.2, 'Veja na hora se está ganhando.'], [2.4, 'No mesmo ponto.'], [4.4, 'Doze segundos à frente!']],
    [[0.2, 'Fim da corrida: doze segundos mais rápido que a sua melhor versão anterior.'], [1.2, 'Hoje você ganhou de você?']],
    [[0.2, 'Aceita o duelo? Link na bio.']],
  ],
  'peito-perna': [
    [[0.2, 'Eu treino o corpo todo.']],
    [[0.1, 'O corpo todo: segunda, supino. Terça, supino. Quinta, supino inclinado. Sexta, supino de novo.']],
    [[0.2, 'Dia de perna?'], [1.6, 'Silêncio constrangedor.']],
    [[0.2, 'O É A Fit conta as séries de cada músculo.']],
    [[0.2, 'E entrega quem foi esquecido: posterior de coxa e quadríceps.']],
    [[0.2, 'Tá bom.'], [0.9, 'Perna.']],
    [[0.2, 'Marque quem foge do dia de perna. Link na bio.']],
  ],
  anilhas: [
    [[0.1, 'Oitenta quilos no supino.'], [1.8, 'Barra de vinte, sobram sessenta, vai um...']],
    [[0.1, 'Resultado da conta:'], [1.3, 'deu errado.']],
    [[0.2, 'Um toque no botão Anilhas.']],
    [[0.2, 'Pronto.'], [1.1, 'Vinte e cinco mais cinco de cada lado.']],
    [[0.2, 'Gaste a energia no supino, não na conta.']],
    [[0.2, 'Já montou a barra torta? Link na bio.']],
  ],
  personal: [
    [[0.1, 'Vida de personal: que horas é a aula mesmo? Já te paguei, né? Pode remarcar? Qual era o Pix?']],
    [[0.2, 'Chega de depender da memória.']],
    [[0.2, 'Agende, e o aluno confirma no aplicativo.']],
    [[0.2, 'Registre o que vence.'], [2.9, 'Recebeu? Dê baixa.'], [4, 'O pagamento é feito por fora. No aplicativo, você vê os atrasos.']],
    [[0.2, 'Organize seus alunos. Personal, o link está na bio.']],
  ],
  desenho: [
    [[0.2, 'O que o seu percurso parece?']],
    [[0.2, 'Um coração?']],
    [[0.2, 'Um peixe?']],
    [[0.2, 'Um macarrão?']],
    [[0.2, 'Monte o cartão da sua corrida.']],
    [[0.2, 'Grave, poste nos stories e marque a gente.']],
    [[0.2, 'Qual desenho sai da sua rua? Link na bio.']],
  ],
};

// Com EDGE_TTS=caminho do programa edge-tts (pip install edge-tts), usa a voz neural da Microsoft pela
// internet (o texto das falas é enviado ao serviço). Sem ele, a voz Daniel do Windows, que é mais robótica.
function speak(lines, json) {
  if (process.env.EDGE_TTS) {
    for (const { text, out } of lines) execFileSync(process.env.EDGE_TTS, ['--voice', VOICE, '--text', text, '--write-media', out]);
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
