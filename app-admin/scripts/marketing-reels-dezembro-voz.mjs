// Narração dos Reels de dezembro (voz masculina) sobre a música de cada vídeo, que abaixa enquanto há fala.
// Cada fala é [início, fim da janela, texto]; os tempos acompanham as cenas de marketing-reels-dezembro.mjs.
// Fala maior que a janela é acelerada o necessário para não atropelar a cena seguinte.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const VOICE = process.env.VOICE || 'pt-BR-AntonioNeural';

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

export const LINES = {
  fantasma: [
    [0.2, 3, 'Tem alguém querendo te ultrapassar.'],
    [3.2, 6, 'E essa pessoa é você.'],
    [6.2, 10, 'Escolha uma corrida antiga e corra de novo contra ela.'],
    [10.4, 17, 'Na tela, você vê se está atrás ou à frente do seu fantasma.'],
    [17.3, 21.4, 'No fim, a pergunta: hoje você ganhou de você?'],
    [21.8, 24.8, 'Aceita o duelo? Link na bio.'],
  ],
  'peito-perna': [
    [0.3, 3, 'Eu treino o corpo todo.'],
    [3.1, 7, 'O corpo todo: supino, supino, e mais supino.'],
    [7.4, 10, 'E o dia de perna?'],
    [10.2, 15, 'O É A Fit conta as séries de cada músculo.'],
    [15.3, 19, 'E entrega quem está ficando para trás.'],
    [19.2, 22, 'Tá bom. Perna.'],
    [22.3, 25.2, 'Marque quem foge do dia de perna.'],
  ],
  anilhas: [
    [0.2, 4.5, 'Oitenta quilos na barra. Vai um...'],
    [5.2, 8, 'Deu errado.'],
    [8.3, 12, 'No É A Fit é um toque.'],
    [12.4, 17.4, 'Vinte e cinco mais cinco de cada lado. Pronto.'],
    [17.7, 20.5, 'Gaste a energia no supino.'],
    [20.8, 23.8, 'Montou a barra torta? Link na bio.'],
  ],
  personal: [
    [0.3, 4, 'Horário, pagamento, remarcação...'],
    [4.2, 7, 'Chega de depender da memória.'],
    [7.3, 12.4, 'Marque as aulas, e o aluno confirma no aplicativo.'],
    [12.7, 18, 'Registre o que vence e dê baixa ao receber.'],
    [18.3, 21, 'Personal, o link está na bio.'],
  ],
  desenho: [
    [0.3, 3.5, 'O que o seu percurso parece?'],
    [3.7, 6.1, 'Um coração?'],
    [6.3, 9.1, 'Um peixe?'],
    [9.3, 12.4, 'Ou um macarrão?'],
    [12.8, 18.4, 'No É A Fit Run, você monta o cartão da sua corrida.'],
    [18.7, 21.9, 'Grave, poste e marque a gente.'],
    [22.3, 25.2, 'Qual desenho sai da sua rua?'],
  ],
};

const seconds = file => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());

// Mistura a narração com a música (`song` a partir de `start`) e devolve o WAV pronto.
export function narratedWav(name, total, { song, start }) {
  const lines = LINES[name].map(([at, end, text], i) => ({ at, end, text, out: join(tmpdir(), `eafit-dez-${name}-${i}.wav`) }));
  const json = join(tmpdir(), `eafit-dez-${name}.json`);
  speak(lines, json);

  const filters = lines.map((line, i) => {
    // A voz do Windows deixa silêncio no fim de cada fala: corta antes de medir a janela.
    const trimmed = line.out.replace(/\.wav$/, '-t.wav');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', line.out, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', trimmed]);
    line.out = trimmed;
    const tempo = Math.max(1, seconds(trimmed) / (line.end - line.at));
    if (tempo > 1) console.log(`  ${name}: "${line.text}" acelerada ${tempo.toFixed(2)}x`);
    return `[${i + 1}:a]aresample=48000,atempo=${tempo.toFixed(3)},adelay=${Math.round(line.at * 1000)}:all=1[v${i}]`;
  });
  const out = join(tmpdir(), `eafit-dez-${name}-mix.wav`);
  const graph = [
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-24:TP=-3:LRA=7[music]`,
    ...filters,
    `${lines.map((_, i) => `[v${i}]`).join('')}amix=inputs=${lines.length}:normalize=0,volume=1.6,apad,aresample=48000,aformat=channel_layouts=stereo,asplit=2[voice][key]`,
    '[music][key]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=500[ducked]',
    '[voice][ducked]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=0.95[out]',
  ].join(';');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(start), '-t', String(total), '-i', song,
    ...lines.flatMap(l => ['-i', l.out]), '-filter_complex', graph, '-map', '[out]', '-t', String(total), out]);
  return out;
}
