// Reels de 09/12/2026 a 02/01/2027 com a apresentadora animada Duda (HyperFrames), no layout da série. Nunca falar de preço; nada de "compensar" a ceia; o Natal não vende nada.
//
//   HF=<pasta com node_modules/hyperframes e gsap> EDGE_TTS=<edge-tts> node app-admin/scripts/marketing-duda.mjs   (grava em marketing)
//   ONLY=<slug> refaz um só; AUDIO=1 refaz só o som
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { HF, EDGE_TTS } = process.env;
const VOICE = process.env.VOICE || 'pt-BR-FranciscaNeural';
const FPS = 30;
const RATE = 16000;

// `say` é a fala; o resto é o que aparece acima da Duda.
// `quiet` (Natal): sem chamada para criar conta e sem endereço na tela.
const oi = 'Oi, eu sou a Duda, do EAFIT App.';
const t = (say, kicker, title, print) => ({ say, kicker, title, print });
const g = (say, gif, label) => ({ say, gif, label });
const fim = print => ({ say: 'Crie sua conta e compartilhe!', title: 'Crie sua conta', sub: 'eafit.com.br/app', print });
const natal = (say, title) => ({ say, title, sub: 'EAFIT App', print: 'historico' });

const REELS = [
  { date: '2026-12-08', slug: 'lembretes', scenes: [
    t('Vive esquecendo o horário do treino?', 'Rotina', 'Esqueceu de novo?'),
    t(`${oi} Um lembrete ajuda muito.`, 'Dica', 'Ligue o lembrete'),
    t('Escolha um horário que caiba no seu dia.', 'Primeiro', 'Horário possível'),
    t('Deixe a roupa e a garrafa separadas.', 'Segundo', 'Deixe pronto'),
    t('No sino do EAFIT App, você liga os lembretes neste aparelho.', 'No EAFIT App', 'Ligue no sino', 'treino'),
    fim('treino'),
  ] },
  { date: '2026-12-09', slug: 'respiracao', scenes: [
    t('Você prende o ar na hora de levantar o peso?', 'Respiração', 'Prende o ar?'),
    t(`${oi} Respirar bem ajuda no controle do movimento.`, 'Na prática', 'Respire no ritmo'),
    g('Solte o ar na hora do esforço.', 'Supino Reto com Halteres', 'Solte no esforço'),
    g('Puxe o ar na volta, sem pressa.', 'Agachamento Livre', 'Puxe na volta'),
    t('Sentiu tontura? Pare e procure orientação.', 'Atenção', 'Tontura? Pare'),
    t('No EAFIT App, o modo treino guia você série por série.', 'No EAFIT App', 'Série por série', 'ao-vivo'),
    fim('ao-vivo'),
  ] },
  { date: '2026-12-10', slug: 'anotar', scenes: [
    t('Quanto você levantou na semana passada?', 'Memória', 'Lembra a carga?'),
    t(`${oi} Quem anota não precisa adivinhar.`, 'Anote', 'Sem adivinhar'),
    g('Anote o peso de cada exercício.', 'Rosca Scott', 'Peso'),
    g('E quantas repetições você fez.', 'Remada Curvada com Halteres', 'Repetições'),
    t('No EAFIT App, a última carga aparece na hora de treinar.', 'No EAFIT App', 'Última carga', 'ao-vivo'),
    t('E o gráfico mostra a sua evolução.', 'Evolução', 'Veja o gráfico', 'evolucao'),
    fim('evolucao'),
  ] },
  { date: '2026-12-11', slug: 'suor', scenes: [
    t('Suou muito, então queimou muita gordura?', 'Mito ou verdade', 'Mais suor?'),
    t(`${oi} Não é bem assim.`, 'Resposta', 'Não é bem assim'),
    t('O suor serve para o corpo se resfriar.', 'Por quê', 'Resfriar o corpo'),
    t('Calor, roupa e o seu próprio corpo mudam o quanto você sua.', 'Depende de', 'Calor e roupa'),
    g('Olhe para o que você consegue fazer.', 'Cardio — Esteira', 'Desempenho'),
    t('No histórico do EAFIT App, os seus treinos ficam registrados.', 'No EAFIT App', 'Seu histórico', 'historico'),
    fim('historico'),
  ] },
  { date: '2026-12-12', slug: 'proteina', scenes: [
    t('A proteína do seu dia fica toda no jantar?', 'Alimentação', 'Só no jantar?'),
    t(`${oi} Vale distribuir ao longo do dia.`, 'Dica', 'Distribua'),
    t('Um pouco no café da manhã, como ovo ou iogurte.', 'Café', 'Ovo ou iogurte'),
    t('No almoço, feijão, frango, carne ou peixe.', 'Almoço', 'No prato'),
    t('A quantidade certa varia: um nutricionista pode ajudar.', 'Atenção', 'Cada um é um'),
    t('No diário do EAFIT App, você vê a proteína do dia.', 'No EAFIT App', 'Proteína do dia', 'nutricao-diario'),
    fim('nutricao-diario'),
  ] },
  { date: '2026-12-13', slug: 'aquecimento', scenes: [
    t('Você começa direto na carga pesada?', 'Antes do treino', 'Direto no peso?'),
    t(`${oi} Cinco minutos de aquecimento já ajudam.`, 'Primeiro', 'Aqueça antes'),
    g('Comece com uma caminhada leve.', 'Cardio — Caminhada Leve', 'Caminhada leve'),
    g('Solte os ombros.', 'Círculos de Ombro', 'Ombros'),
    t('E faça séries leves antes das pesadas.', 'Depois', 'Séries leves'),
    t('No EAFIT App, o treino do dia já está montado.', 'No EAFIT App', 'Treino do dia', 'treino'),
    fim('treino'),
  ] },
  { date: '2026-12-14', slug: 'agua', scenes: [
    t('Quantos copos de água você bebeu hoje?', 'Hidratação', 'Quantos copos?'),
    t(`${oi} É fácil esquecer na correria.`, 'Rotina', 'Fácil esquecer'),
    t('Deixe a garrafa sempre à vista.', 'Primeiro', 'Garrafa à vista'),
    t('Beba um pouco ao acordar.', 'Segundo', 'Ao acordar'),
    t('E leve água para o treino.', 'Terceiro', 'No treino'),
    t('No EAFIT App, cada copo é um toque.', 'No EAFIT App', 'Um toque por copo', 'agua'),
    fim('agua'),
  ] },
  { date: '2026-12-15', slug: 'festas', scenes: [
    t('Dezembro cheio e o treino ficando para depois?', 'Fim de ano', 'Sem tempo?'),
    t(`${oi} Um treino curto ainda conta.`, 'Vale', 'Curto conta'),
    t('Marque o dia como um compromisso.', 'Primeiro', 'Marque o dia'),
    g('Escolha os exercícios principais.', 'Agachamento Livre', 'O principal'),
    t('E sem culpa se um dia escapar.', 'Sem cobrança', 'Sem culpa'),
    t('No EAFIT App, você enxuga o treino quando o tempo aperta.', 'No EAFIT App', 'Encurte o treino', 'treino'),
    fim('treino'),
  ] },
  { date: '2026-12-16', slug: 'carga', scenes: [
    t('Quando é hora de aumentar o peso?', 'Progressão', 'Subir a carga?'),
    t(`${oi} Observe a sua última série.`, 'Sinal', 'Olhe a série'),
    g('Se completou as repetições com boa técnica, dá para subir.', 'Supino Reto com Barra', 'Com boa técnica'),
    g('Suba pouco de cada vez.', 'Leg Press 45°', 'Aos poucos'),
    t('Se a forma piorar, volte um passo.', 'Atenção', 'Piorou? Volte'),
    t('O EAFIT App sugere a carga a partir da última vez.', 'No EAFIT App', 'Carga sugerida', 'ao-vivo'),
    fim('evolucao'),
  ] },
  { date: '2026-12-17', slug: 'prancha', scenes: [
    t('Quanto tempo você segura a prancha?', 'Abdômen', 'Quanto tempo?'),
    t(`${oi} Forma vale mais que cronômetro.`, 'Primeiro a forma', 'Forma antes'),
    g('Cotovelos abaixo dos ombros e corpo em linha.', 'Prancha Frontal Estática', 'Corpo em linha'),
    g('Varie com a prancha lateral.', 'Prancha Lateral Estática', 'Lateral'),
    t('A lombar cedeu ou doeu? Pare.', 'Atenção', 'Doeu? Pare'),
    t('Registre no EAFIT App e acompanhe.', 'No EAFIT App', 'Acompanhe', 'historico'),
    fim('historico'),
  ] },
  { date: '2026-12-18', slug: 'alongar', scenes: [
    t('Alongar antes ou depois do treino?', 'Alongamento', 'Antes ou depois?'),
    t(`${oi} Cada momento pede uma coisa.`, 'Entenda', 'Cada um na sua hora'),
    g('Antes, prefira movimentos que aquecem.', 'Círculos de Ombro', 'Antes: movimento'),
    g('Depois, segure o alongamento com calma.', 'Alongamento de Posterior Sentado', 'Depois: com calma'),
    g('Respire e relaxe o músculo.', 'Alongamento de Quadríceps em Pé', 'Respire'),
    t('Sem forçar: alongamento não precisa doer.', 'Atenção', 'Sem forçar'),
    fim('historico'),
  ] },
  { date: '2026-12-19', slug: 'abdominal', scenes: [
    t('Abdominal todo dia tira barriga?', 'Mito ou verdade', 'Tira barriga?'),
    t(`${oi} Sozinho, não.`, 'Resposta', 'É mito'),
    g('O exercício fortalece o músculo.', 'Abdominal na Máquina', 'Fortalece'),
    t('Mas não escolhe de onde sai a gordura.', 'Entenda', 'Gordura local não'),
    t('Alimentação, sono e rotina de treino contam juntos.', 'O conjunto', 'Tudo conta'),
    t('No EAFIT App, o abdômen entra no seu plano.', 'No EAFIT App', 'No seu plano', 'treino'),
    fim('treino'),
  ] },
  { date: '2026-12-20', slug: 'viagem', scenes: [
    t('Vai viajar e não vai ter academia?', 'Férias', 'Sem academia?'),
    t(`${oi} Vinte minutos já mantêm o hábito.`, 'Sem equipamento', 'Só o corpo'),
    g('Agachamento para as pernas.', 'Agachamento Livre', 'Pernas'),
    g('Prancha para o abdômen.', 'Prancha Frontal Estática', 'Abdômen'),
    t('E uma caminhada para conhecer o lugar.', 'Passeio', 'Caminhe'),
    t('No EAFIT App, toque em Viajando e receba um treino sem equipamento.', 'No EAFIT App', 'Modo viagem', 'viagem'),
    fim('viagem'),
  ] },
  { date: '2026-12-21', slug: 'treino-curto', scenes: [
    t('Só tem vinte minutos para treinar?', 'Pergunta rápida', 'Só 20 minutos?'),
    t(`${oi} Dá para fazer um bom treino nesse tempo.`, 'Plano curto', '20 minutos', 'treino'),
    g('Comece pelo agachamento, três séries no seu ritmo.', 'Agachamento Livre', 'Pernas'),
    g('Depois, uma remada para as costas.', 'Remada Curvada com Halteres', 'Costas'),
    g('E feche com supino, controlando a descida.', 'Supino Inclinado com Halteres', 'Peito'),
    t('Sentiu dor ou tontura? Pare e procure orientação.', 'Atenção', 'Sentiu dor? Pare'),
    t('No EAFIT App, você enxuga o treino do dia quando o tempo aperta.', 'No EAFIT App', 'Encurte o treino', 'treino'),
    fim('historico'),
  ] },
  { date: '2026-12-22', slug: 'calor-agua', scenes: [
    t('Você espera a sede para beber água?', 'Verão', 'Só com sede?'),
    t(`${oi} No calor, o ideal é se adiantar.`, 'No calor', 'Água antes da sede', 'agua'),
    g('Beba um pouco antes de começar o cardio.', 'Cardio — Esteira', 'Antes'),
    g('Durante o treino, vá em pequenos goles.', 'Cardio — Caminhada Inclinada', 'Durante'),
    t('E continue bebendo depois, ao longo do dia.', 'Depois', 'Continue bebendo'),
    t('No EAFIT App, cada copo é um toque, e você vê quanto falta.', 'No EAFIT App', 'Um toque por copo', 'agua'),
    fim('agua'),
  ] },
  { date: '2026-12-23', slug: 'ceia-sem-culpa', scenes: [
    t('Já está com culpa antes da ceia?', 'Natal', 'Culpa antes da ceia?'),
    t(`${oi} Pode ir com calma, a mesa é para aproveitar.`, 'Vá leve', 'Aproveite a mesa'),
    t('Coma o que você gosta, devagar.', 'Na hora', 'Coma devagar'),
    t('Não pule refeições para chegar com fome.', 'Durante o dia', 'Sem pular refeições'),
    t('No outro dia, volte à rotina normal, sem castigo.', 'No dia seguinte', 'Rotina normal'),
    t('O diário do EAFIT App serve para acompanhar, não para julgar.', 'No EAFIT App', 'Sem julgamento', 'nutricao-diario'),
    fim('nutricao-diario'),
  ] },
  { date: '2026-12-24', slug: 'vespera', quiet: true, scenes: [
    t('Hoje o plano é estar junto.', 'Véspera de Natal', 'Estar junto'),
    t(`${oi} Se der vontade de se mexer, vá com leveza.`, 'Sem pressa', 'Só se quiser'),
    g('Uma caminhada em boa companhia já é ótima.', 'Cardio — Caminhada Leve', 'Caminhada em família'),
    t('E descansar também vale.', 'Hoje', 'Descanse'),
    t('Cada treino que você fez este ano continua guardado.', 'EAFIT App', 'O seu ano', 'historico'),
    natal('Feliz Natal, da equipe EAFIT!', 'Feliz Natal'),
  ] },
  { date: '2026-12-25', slug: 'natal-descanso', quiet: true, scenes: [
    t('Descansar faz parte do treino.', 'Natal', 'Hoje, pausa'),
    t(`${oi} Hoje não precisa de meta nenhuma.`, 'Sem cobrança', 'Sem meta hoje'),
    t('Durma sem pressa.', 'Hoje', 'Durma bem'),
    t('Esteja com quem você gosta.', 'Hoje', 'Esteja presente'),
    g('Se quiser, só um alongamento leve.', 'Postura da Criança', 'Alongamento leve'),
    natal('O treino espera. Boas festas, da equipe EAFIT!', 'Boas festas'),
  ] },
  { date: '2026-12-26', slug: 'volta-sem-pressa', scenes: [
    t('Voltou da ceia querendo treinar dobrado?', 'Pós-Natal', 'Treinar dobrado?'),
    t(`${oi} Não precisa, é só voltar ao normal.`, 'Sem castigo', 'Volte normal', 'treino'),
    g('Faça a carga de sempre.', 'Leg Press 45°', 'Mesma carga'),
    g('Sem série extra por culpa.', 'Puxada Aberta Frente', 'Mesmas séries'),
    t('E cuide da água e do sono.', 'Não esqueça', 'Água e sono'),
    t('No EAFIT App, o treino do dia já está montado.', 'No EAFIT App', 'Siga a sua ficha', 'treino'),
    fim('historico'),
  ] },
  { date: '2026-12-27', slug: 'corrida-no-calor', scenes: [
    t('Vai correr no sol do meio-dia?', 'Corrida', 'Sol do meio-dia?'),
    t(`${oi} No verão, a hora faz muita diferença.`, 'Verão', 'Escolha a hora', 'run-inicio'),
    t('Prefira a manhã cedo ou o fim da tarde.', 'Horário', 'Cedo ou à tarde'),
    g('Aqueça bem e corra mais leve que o normal.', 'Corrida com Joelhos Altos', 'Aqueça e vá leve'),
    t('Leve água, boné e protetor solar.', 'Proteção', 'Água e protetor'),
    t('Sentiu tontura ou náusea? Pare e peça ajuda.', 'Atenção', 'Passou mal? Pare'),
    t('O EAFIT Run mostra o clima antes de você sair.', 'EAFIT Run', 'Veja o clima', 'run-inicio'),
    fim('run-inicio'),
  ] },
  { date: '2026-12-28', slug: 'sem-balanca', scenes: [
    t('A balança é a única medida?', 'Evolução', 'Só a balança?'),
    t(`${oi} Tem muito mais sinal de progresso.`, 'Olhe também', 'Outros sinais', 'evolucao'),
    g('A carga que subiu no mesmo exercício.', 'Rosca Scott', 'Carga'),
    g('As repetições a mais, com boa técnica.', 'Desenvolvimento com Halteres', 'Repetições'),
    t('As semanas treinadas e como a roupa veste.', 'E ainda', 'Constância'),
    t('O EAFIT App mostra a sua evolução em gráficos.', 'No EAFIT App', 'Sua evolução', 'evolucao'),
    fim('evolucao'),
  ] },
  { date: '2026-12-29', slug: 'meta-pequena', scenes: [
    t('Sua meta é treinar todo dia?', 'Metas para 2027', 'Todo dia?'),
    t(`${oi} Uma meta menor costuma durar mais.`, 'Troque por', 'Meta que cabe'),
    t('Três treinos por semana.', 'Primeiro', '3 por semana'),
    t('Com os dias marcados.', 'Segundo', 'Dias marcados'),
    t('E uma revisão no fim de cada mês.', 'Terceiro', 'Revise todo mês'),
    t('No histórico do EAFIT App, você vê o que foi feito.', 'No EAFIT App', 'Seu histórico', 'historico'),
    fim('historico'),
  ] },
  // 30/12 já está agendado como img/marketing/reel-ano.mp4: copiar o vídeo novo para lá.
  { date: '2026-12-30', slug: 'ano', scenes: [
    t('O que você construiu em dezembro?', 'Fim de ano', 'E o seu dezembro?'),
    t(`${oi} Vale olhar para o que você já fez.`, 'Antes de virar', 'Olhe para trás', 'historico'),
    t('A retrospectiva do mês mostra os seus treinos e séries.', 'No EAFIT App', 'Retrospectiva do mês', 'evolucao'),
    t('E também a sua maior sequência de dias.', 'Constância', 'Maior sequência', 'historico'),
    t('Muito ou pouco, foi seu.', 'Valorize', 'Foi seu'),
    t('Em janeiro, continue de onde parou.', 'Em 2027', 'Continue daqui'),
    fim('historico'),
  ] },
  { date: '2026-12-31', slug: 'ultimo-do-ano', scenes: [
    t('Vai fazer o último treino do ano?', '31 de dezembro', 'Último do ano?'),
    t(`${oi} Pode ser bem simples.`, 'Do seu jeito', 'Simples vale'),
    g('Uma corrida leve.', 'Cardio — Esteira', 'Corrida leve'),
    g('Um treino curto.', 'Agachamento Livre', 'Treino curto'),
    g('Ou só um alongamento.', 'Alongamento Afastado Sentado', 'Alongamento'),
    t('Registre no EAFIT App e feche o ano.', 'No EAFIT App', 'Feche o ano', 'ao-vivo'),
    fim('historico'),
  ] },
  { date: '2027-01-01', slug: 'comece-leve', scenes: [
    t('Primeiro treino do ano: vai com tudo?', 'Feliz 2027', 'Com tudo?'),
    t(`${oi} Comece leve, que o ano é longo.`, 'Sem pressa', 'Comece leve'),
    g('Use menos carga do que você aguenta.', 'Supino Reto na Máquina', 'Carga leve'),
    g('Aprenda bem o movimento.', 'Remada baixa triangulo', 'Técnica'),
    t('E suba a carga aos poucos.', 'Depois', 'Suba devagar'),
    t('No EAFIT App, você marca série por série.', 'No EAFIT App', 'Série por série', 'ao-vivo'),
    fim('ao-vivo'),
  ] },
  { date: '2027-01-02', slug: 'primeiros-5k', scenes: [
    t('Quer correr cinco quilômetros este ano?', 'Corrida', 'Primeiros 5 km'),
    t(`${oi} Dá para chegar lá aos poucos.`, 'Para começar', 'Um passo por vez', 'run-desafios'),
    g('Alterne trote e caminhada.', 'Cardio — Caminhada Leve', 'Trote e caminhada'),
    t('Três vezes por semana.', 'Frequência', '3 por semana'),
    t('E aumente a distância devagar.', 'Progressão', 'Aumente devagar'),
    t('Sentiu dor? Pare e procure orientação.', 'Atenção', 'Sentiu dor? Pare'),
    t('O EAFIT Run tem desafios para você seguir firme.', 'EAFIT Run', 'Desafios', 'run-desafios'),
    fim('run-desafios'),
  ] },
];

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
const pcm = file => {
  const buf = run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-']);
  return new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
};

// ---------- narração ----------
function speak(dir, reel) {
  let start = 0;
  return reel.scenes.map((scene, i) => {
    const raw = join(dir, `fala-${i}.mp3`);
    const wav = join(dir, `fala-${i}.wav`);
    // "EAFIT" é lido como "É A Fit".
    // O serviço de voz às vezes expira: tenta até 4 vezes.
    for (let attempt = 1; ; attempt += 1) {
      try {
        run(EDGE_TTS, ['--voice', VOICE, '--rate=-6%', '--text', scene.say.replaceAll('EAFIT', 'É A Fit'), '--write-media', raw]);
        break;
      } catch (error) {
        if (attempt === 4) throw error;
      }
    }
    run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', wav]);
    const length = pcm(wav).length / RATE;
    const out = { ...scene, wav, start, at: start + 0.15, length, end: start + length + 0.45 };
    start = out.end;
    return out;
  });
}

// Abertura da boca em cada quadro, pelo volume da fala: 0 fechada, 1 dentes, 2 média, 3 aberta.
function mouths(scenes, frames) {
  const shapes = new Array(frames).fill(0);
  for (const s of scenes) {
    const data = pcm(s.wav);
    const step = RATE / FPS;
    const rms = [];
    for (let i = 0; i < data.length; i += step) {
      const part = data.subarray(Math.floor(i), Math.floor(i + step));
      rms.push(Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / (part.length || 1)));
    }
    const peak = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 1;
    rms.forEach((v, i) => {
      const k = v / peak;
      const f = Math.round(s.at * FPS) + i - (i % 2); // troca a cada 2 quadros, sem tremer
      const shape = k < 0.12 ? 0 : k < 0.35 ? 1 : k < 0.65 ? 2 : 3;
      if (i % 2 === 0) { shapes[f] = shape; shapes[f + 1] = shape; }
    });
  }
  return shapes.slice(0, frames);
}

// Legendas de até 4 palavras, com a palavra falada em laranja.
function captions(scenes) {
  return scenes.flatMap(s => {
    const words = s.say.split(' ');
    const total = words.reduce((n, w) => n + w.length + 1, 0);
    let t = s.at;
    const timed = words.map(w => {
      const from = t;
      t += (s.length * (w.length + 1)) / total;
      return { w, from, to: t };
    });
    const groups = [];
    for (const word of timed) {
      const last = groups.at(-1);
      if (last && last.length < 4 && [...last, word].map(x => x.w).join(' ').length <= 24 && !/[.?!]$/.test(last.at(-1).w)) last.push(word);
      else groups.push([word]);
    }
    return groups;
  });
}

// ---------- desenho ----------
// Duda, nas mesmas coordenadas do quadro 1080x1920 do vídeo de referência.
const duda = `
<svg id="duda" viewBox="0 0 1080 1920" width="1080" height="1920" style="position:absolute;inset:0">
  <path d="M351 1398 C355 1270 420 1204 540 1204 C660 1204 725 1270 729 1398 Z" fill="#19191c"/>
  <rect x="507" y="1160" width="66" height="70" rx="26" fill="#c68a60"/>
  <path d="M489 1204 Q540 1274 591 1204" fill="none" stroke="#f97316" stroke-width="12"/>
  <rect x="571" y="1262" width="22" height="38" rx="11" fill="#52525b"/><rect x="580" y="1296" width="5" height="35" fill="#52525b"/>
  <g id="head">
    <g fill="#4a2412">
      ${[[540, 925, 68], [478, 945, 64], [602, 945, 64], [440, 985, 56], [640, 985, 56], [432, 1040, 50], [648, 1040, 50]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}
      <rect x="440" y="940" width="200" height="140"/>
    </g>
    <circle cx="420" cy="1055" r="25" fill="#dea97a"/><circle cx="660" cy="1055" r="25" fill="#dea97a"/>
    <path d="M422 1020 C422 940 470 906 540 906 C610 906 658 940 658 1020 L658 1085 C658 1150 605 1193 540 1193 C475 1193 422 1150 422 1085 Z" fill="#dea97a"/>
    <path d="M422 1018 C426 936 470 906 540 906 C610 906 654 936 658 1018 C625 970 590 955 540 955 C490 955 455 970 422 1018 Z" fill="#4a2412"/>
    <path d="M424 986 Q540 922 656 986" fill="none" stroke="#f97316" stroke-width="25" stroke-linecap="round"/>
    <path d="M458 1001 Q485 987 513 999 M567 999 Q595 987 622 1001" fill="none" stroke="#4a2412" stroke-width="13" stroke-linecap="round"/>
    <g id="eyes">${[486, 593].map(x => `<ellipse cx="${x}" cy="1041" rx="23" ry="26" fill="#fff"/><circle cx="${x}" cy="1045" r="13" fill="#1b0f08"/><circle cx="${x + 6}" cy="1038" r="5" fill="#fff"/>`).join('')}</g>
    <path d="M540 1057 Q530 1090 545 1092" fill="none" stroke="#c68a60" stroke-width="9" stroke-linecap="round"/>
    <circle cx="418" cy="1090" r="9" fill="#f97316"/><circle cx="662" cy="1090" r="9" fill="#f97316"/>
    <g id="m0"><rect x="514" y="1124" width="52" height="9" rx="4" fill="#8f2f2f"/></g>
    <g id="m1"><rect x="504" y="1112" width="73" height="31" rx="15" fill="#8f2f2f"/><rect x="510" y="1119" width="61" height="17" rx="8" fill="#4a1010"/><rect x="513" y="1118" width="54" height="10" rx="5" fill="#fff"/></g>
    <g id="m2"><ellipse cx="540" cy="1130" rx="35" ry="26" fill="#8f2f2f"/><ellipse cx="540" cy="1131" rx="27" ry="19" fill="#4a1010"/><rect x="519" y="1114" width="42" height="9" rx="4" fill="#fff"/></g>
    <g id="m3"><ellipse cx="540" cy="1134" rx="38" ry="39" fill="#8f2f2f"/><ellipse cx="540" cy="1135" rx="30" ry="31" fill="#4a1010"/><ellipse cx="540" cy="1153" rx="20" ry="11" fill="#e06a72"/><rect x="518" y="1109" width="44" height="11" rx="5" fill="#fff"/></g>
    <g id="m4"><path d="M506 1120 Q540 1150 574 1120" fill="none" stroke="#8f2f2f" stroke-width="10" stroke-linecap="round"/></g>
  </g>
</svg>`;

function composition(scenes, shapes, total, quiet) {
  const groups = captions(scenes);
  const top = (s, i) => {
    const len = (i < scenes.length - 1 ? s.end : total) - s.start;
    const time = `data-start="${s.start.toFixed(3)}" data-duration="${len.toFixed(3)}"`;
    if (s.gif) {
      return `<div id="g${i}" class="gif a${i}"><video id="v${i}" ${time} data-track-index="${i + 20}" src="gif-${i}.mp4" muted playsinline></video></div>
<div id="s${i}" class="clip" ${time} data-track-index="${i}"><div class="label a${i}">${s.label}</div></div>`;
    }
    const side = s.print ? 'left' : 'center';
    return `<div id="s${i}" class="clip" ${time} data-track-index="${i}">
<div class="text ${side} a${i}">${s.sub ? '<img src="logo.webp" class="big">' : ''}${s.kicker ? `<div class="kicker">${s.kicker}</div>` : ''}<h1>${s.title}</h1>${s.sub ? `<div class="sub">${s.sub}</div>` : ''}</div>
${s.print ? `<div class="phone a${i}"><img src="${s.print}.webp"></div>` : ''}</div>`;
  };
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
@font-face{font-family:'InterL';font-weight:100 900;src:url(inter.woff2)}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;font-family:'InterL',sans-serif;color:#fff;background:#0f0f13}
#bg{position:absolute;inset:0;background:radial-gradient(circle at 80% 11%,#633218 0,#35221b 28%,#131217 58%,#0f0f13 100%)}
.appicon{position:absolute;left:492px;top:110px;width:96px;height:96px;border-radius:22px}
.text{position:absolute;top:300px;height:480px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:14px}
.text.center{left:70px;width:940px}.text.left{left:80px;width:600px}
.kicker{color:#f97316;font-weight:800;font-size:44px;letter-spacing:4px;text-transform:uppercase}
h1{font-weight:900;font-size:66px;line-height:1.12;letter-spacing:-1px}
.sub{font-size:42px;font-weight:700;color:#d4d4d8}.big{width:130px;border-radius:30px}
.phone{position:absolute;left:681px;top:252px;width:268px;height:567px;border:9px solid #000;border-radius:46px;overflow:hidden;background:#fff;box-shadow:0 30px 60px rgba(0,0,0,.5)}
.phone img{width:100%;height:100%;object-fit:cover;object-position:top}
.gif{position:absolute;left:220px;top:268px;width:640px;height:480px;border-radius:32px;overflow:hidden;background:#fff}
.gif video{width:100%;height:100%;object-fit:contain}
.label{position:absolute;top:768px;width:1080px;text-align:center;font-weight:900;font-size:44px}
.cap{position:absolute;top:1440px;width:1080px;display:flex;justify-content:center}
.cap p{background:#000;border-radius:18px;padding:16px 26px;font-weight:900;font-size:46px;white-space:nowrap}
.cap span{display:inline-block;margin-right:.26em}.cap span:last-child{margin-right:0}
.url{position:absolute;top:1600px;width:1080px;text-align:center;color:#f97316;font-weight:800;font-size:36px}
</style><script src="gsap.min.js"></script></head><body>
<div id="root" data-composition-id="duda" data-start="0" data-duration="${total}" data-width="1080" data-height="1920" style="position:relative;width:1080px;height:1920px">
<div id="bg"></div><img class="appicon" src="logo.webp">
${scenes.map(top).join('\n')}
${duda}
${groups.map((g, i) => {
    const from = g[0].from;
    const to = i < groups.length - 1 ? groups[i + 1][0].from : total;
    return `<div id="c${i}" class="clip cap" data-start="${from.toFixed(3)}" data-duration="${(to - from - 0.001).toFixed(3)}" data-track-index="40"><p>${g.map((x, j) => `<span id="w${i}-${j}">${x.w}</span>`).join('')}</p></div>`;
  }).join('\n')}
${quiet ? '' : '<div class="url">eafit.com.br/app</div>'}
</div><script>
window.__timelines = {};
const tl = gsap.timeline({ paused: true });
const shapes = ${JSON.stringify(shapes)};
const smileFrom = ${Math.ceil((scenes.at(-1).at + scenes.at(-1).length) * FPS)};
let last = -1;
tl.set('#m0,#m1,#m2,#m3,#m4', { opacity: 0 }, 0);
shapes.forEach((s, f) => {
  const shape = f >= smileFrom ? 4 : s;
  if (shape === last) return;
  if (last >= 0) tl.set('#m' + last, { opacity: 0 }, f / ${FPS});
  tl.set('#m' + shape, { opacity: 1 }, f / ${FPS});
  last = shape;
});
for (let t = 2.1; t < ${total}; t += 3.4) {
  tl.to('#eyes', { scaleY: 0.1, svgOrigin: '540 1041', duration: 0.08 }, t);
  tl.to('#eyes', { scaleY: 1, svgOrigin: '540 1041', duration: 0.1 }, t + 0.09);
}
for (let t = 0, k = 0; t < ${total} - 1.4; t += 1.4, k += 1) {
  tl.to('#head', { rotation: k % 2 ? 1.8 : -1.8, y: k % 2 ? 0 : 6, svgOrigin: '540 1190', duration: 1.4, ease: 'sine.inOut' }, t);
}
${JSON.stringify(scenes.map(s => +s.start.toFixed(3)))}.forEach((at, i) => {
  tl.from('.a' + i, { y: 40, opacity: 0, duration: 0.35, ease: 'power3.out' }, at);
});
${JSON.stringify(groups.map(g => g.map(x => [+x.from.toFixed(3), +x.to.toFixed(3)])))}.forEach((g, i) => g.forEach(([from, to], j) => {
  tl.set('#w' + i + '-' + j, { color: '#f97316' }, from);
  if (j < g.length - 1) tl.set('#w' + i + '-' + j, { color: '#ffffff' }, to);
}));
${scenes.map((s, i) => (s.gif ? `tl.set('#g${i}', { visibility: 'hidden' }, 0);
tl.set('#g${i}', { visibility: 'visible' }, ${s.start.toFixed(3)});
tl.set('#g${i}', { visibility: 'hidden' }, ${s.end.toFixed(3)});` : '')).filter(Boolean).join('\n')}
window.__timelines.duda = tl;
</script></body></html>`;
}

function render(reel) {
  const out = join(root, 'marketing', `${reel.date}_reel_${reel.slug}.mp4`);
  const dir = join(HF, 'work', `duda-${reel.slug}`);
  mkdirSync(dir, { recursive: true });
  const pub = join(root, 'app-react', 'public');
  copyFileSync(join(root, 'app-react', 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-wght-normal.woff2'), join(dir, 'inter.woff2'));
  copyFileSync(join(root, 'app-react', 'src', 'assets', 'app-icon.webp'), join(dir, 'logo.webp'));
  copyFileSync(join(HF, 'node_modules', 'gsap', 'dist', 'gsap.min.js'), join(dir, 'gsap.min.js'));

  const scenes = speak(dir, reel);
  const total = Math.ceil(scenes.at(-1).end + 0.6);
  scenes.forEach((s, i) => {
    if (s.print) copyFileSync(join(pub, 'landing', 'img', 'app', `${s.print}.webp`), join(dir, `${s.print}.webp`));
    // O GIF vira vídeo para o HyperFrames conseguir posicionar cada quadro.
    if (s.gif) run('ffmpeg', ['-y', '-v', 'error', '-stream_loop', '-1', '-i', join(pub, 'gifs', `${s.gif}.gif`), '-t', String(Math.ceil(s.end - s.start) + 1),
      '-vf', `fps=${FPS},scale=trunc(iw/2)*2:trunc(ih/2)*2`, '-pix_fmt', 'yuv420p', '-g', String(FPS), join(dir, `gif-${i}.mp4`)]);
  });
  writeFileSync(join(dir, 'index.html'), composition(scenes, mouths(scenes, total * FPS), total, reel.quiet));
  const silent = join(dir, 'video.mp4');
  // AUDIO=1 só refaz o som, aproveitando o vídeo já renderizado.
  if (!process.env.AUDIO) run(process.execPath, [join(HF, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs'), 'render', dir, '--output', silent, '--workers', '1', '--quiet']);

  // Falas nos seus instantes, com a música baixa por trás.
  const graph = [
    ...scenes.map((s, i) => `[${i + 2}:a]aresample=48000,adelay=${Math.round(s.at * 1000)}:all=1[v${i}]`),
    '[1:a]aresample=48000,volume=0.10,afade=t=out:st=' + (total - 1) + ':d=1[m]',
    `[m]${scenes.map((_, i) => `[v${i}]`).join('')}amix=inputs=${scenes.length + 1}:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`,
  ].join(';');
  run('ffmpeg', ['-y', '-v', 'error', '-i', silent, '-stream_loop', '-1', '-t', String(total), '-i', join(root, 'marketing', 'song.mpeg'),
    ...scenes.flatMap(s => ['-i', s.wav]), '-filter_complex', graph, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-t', String(total), '-movflags', '+faststart', out]);
  console.log('ok', out, total, 's');
}

REELS.forEach(reel => {
  // UNTIL=<data> limita aos reels até essa data.
  if ((!process.env.ONLY || process.env.ONLY === reel.slug) && (!process.env.UNTIL || reel.date <= process.env.UNTIL)) render(reel);
});
