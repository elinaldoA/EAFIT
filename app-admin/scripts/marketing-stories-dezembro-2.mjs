// Segundo lote de stories de dezembro (5 por faixa), com as mesmas peças do primeiro
// (marketing-stories-dezembro.mjs). Ilustrações com dados inventados; narração completa e música.
//
//   EDGE_TTS=.../edge-tts SAIDA=pasta node scripts/marketing-stories-dezembro-2.mjs   (dentro de app-admin)
//   ONLY=jejum ...
//
// Nunca dizer "grátis" nem falar de preço.
import { fileURLToPath } from 'node:url';
import { W, clamp, easeOut, text } from '../src/lib/reelRender.js';
import { big, button, card, pressed, tap } from './marketing-reels-dezembro.mjs';
import { check, end, hook, renderStories, rows, title } from './marketing-stories-dezembro.mjs';

const ACCENT = '#f97316';
const GREEN = '#4ade80';
const YELLOW = '#facc15';
const MUTED = '#a1a1aa';

// Anel de progresso com um texto no meio.
function ring(ctx, p, label, sub) {
  ctx.save();
  ctx.lineWidth = 46;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2c2c33';
  ctx.beginPath();
  ctx.arc(W / 2, 950, 300, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = ACCENT;
  ctx.beginPath();
  ctx.arc(W / 2, 950, 300, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p));
  ctx.stroke();
  ctx.restore();
  text(ctx, label, { x: W / 2, y: 875, size: 120, align: 'center' });
  text(ctx, sub, { x: W / 2, y: 1030, size: 44, color: MUTED, align: 'center' });
}

// Barra de meta enchendo.
function bar(ctx, y, p, color = ACCENT) {
  card(ctx, 100, y, W - 200, 54, { r: 27 });
  if (p > 0.03) card(ctx, 100, y, (W - 200) * clamp(p), 54, { r: 27, color });
}

// Número grande num cartão, com legenda.
function stat(ctx, y, value, label, lt, delay = 0, color = ACCENT) {
  const p = easeOut((lt - delay) / 0.35);
  if (p <= 0) return;
  const x = 100 + (1 - p) * 700;
  card(ctx, x, y, W - 200, 230);
  text(ctx, value, { x: x + 50, y: y + 40, size: 100, color });
  text(ctx, label, { x: x + 52, y: y + 160, size: 40, color: MUTED });
}

export const STORIES = {
  // ---------- bom dia ----------
  jejum: {
    scenes: [
      hook('Faz jejum intermitente?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Cronômetro com meta', lt);
        const p = easeOut(lt / 2.4);
        ring(ctx, p, `${Math.round(16 * p)} h`, 'meta: 16 h');
        if (lt > 2.4) big(ctx, 'Meta concluída', 1380, lt - 2.4, { size: 70, color: GREEN });
      }],
      end('O app conta o tempo para você'),
    ],
    voice: [['Faz jejum intermitente?'], ['Defina a meta em horas, e o app avisa quando ela chegar.'], ['O app conta o tempo para você. Link na bio.']],
  },
  suplementos: {
    scenes: [
      hook('Esqueceu o suplemento de novo?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Horários e lembretes', lt);
        rows(ctx, ['08:00 · Creatina', '12:30 · Vitamina D', '22:00 · Magnésio'], 640, lt, { step: 210, mark: true });
      }],
      end('Marque o que já tomou'),
    ],
    voice: [['Esqueceu o suplemento de novo?'], ['Cadastre o que você já toma, com horário e lembrete.'], ['Marque o que já tomou. Link na bio.']],
  },
  medidas: {
    scenes: [
      hook('A balança não mudou?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Compare as suas medidas', lt);
        stat(ctx, 560, '-4 cm', 'Cintura', lt, 0.2, GREEN);
        stat(ctx, 830, '+2 cm', 'Braço', lt, 0.6, GREEN);
        stat(ctx, 1100, '+3 cm', 'Coxa', lt, 1, GREEN);
      }],
      end('Nem tudo aparece no peso'),
    ],
    voice: [['A balança não mudou?'], ['Registre cintura, braço e coxa, e compare com a primeira medida.'], ['Nem tudo aparece no peso. Link na bio.']],
  },
  retrospectiva: {
    scenes: [
      hook('Como foi o seu mês?'),
      [3.6, (ctx, lt) => {
        title(ctx, 'Retrospectiva do mês', lt);
        stat(ctx, 560, '18', 'treinos concluídos', lt, 0.2);
        stat(ctx, 830, '6 dias', 'maior sequência', lt, 0.7);
        stat(ctx, 1100, '312', 'séries feitas', lt, 1.2);
      }],
      end('Veja o que você construiu'),
    ],
    voice: [['Como foi o seu mês?'], ['A retrospectiva mostra treinos, séries e a maior sequência de dias.'], ['Veja o que você construiu. Link na bio.']],
  },
  cardio: {
    scenes: [
      hook('Esteira também conta'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Registre o cardio', lt);
        const p = easeOut(lt / 2.2);
        stat(ctx, 660, `${Math.round(20 * p)} min`, 'Duração', lt, 0.1);
        stat(ctx, 940, `${(2.8 * p).toFixed(1).replace('.', ',')} km`, 'Distância', lt, 0.4);
      }],
      end('Tudo no mesmo treino'),
    ],
    voice: [['Esteira também conta.'], ['Anote a duração e a distância junto com o seu treino.'], ['Tudo no mesmo treino. Link na bio.']],
  },

  // ---------- treino ----------
  metas: {
    scenes: [
      hook('Qual é a sua meta de carga?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Meta com prazo', lt);
        card(ctx, 100, 640, W - 200, 520);
        text(ctx, 'Supino reto', { x: 150, y: 700, size: 56 });
        text(ctx, '100 kg até março', { x: 150, y: 800, size: 46, color: MUTED });
        const p = 0.82 * easeOut((lt - 0.3) / 1.6);
        big(ctx, `${Math.round(p * 100)}%`, 890, lt, { size: 130, color: ACCENT, delay: 0.3 });
        bar(ctx, 1060, p);
      }],
      end('Treine com um alvo'),
    ],
    voice: [['Qual é a sua meta de carga?'], ['Defina o peso e o prazo, e acompanhe quanto falta.'], ['Treine com um alvo. Link na bio.']],
  },
  fotos: {
    scenes: [
      hook('Você mudou e nem percebeu'),
      [3.6, (ctx, lt) => {
        title(ctx, 'Compare fotos lado a lado', lt);
        [['Antes', 90, MUTED], ['Agora', 570, ACCENT]].forEach(([label, x, color], i) => {
          const p = easeOut((lt - 0.2 - i * 0.5) / 0.4);
          if (p <= 0) return;
          card(ctx, x, 600 + (1 - p) * 500, 420, 640, { stroke: color });
          // Silhueta neutra: não representa pessoa nem resultado.
          ctx.save();
          ctx.fillStyle = '#3f3f46';
          ctx.beginPath();
          ctx.arc(x + 210, 780 + (1 - p) * 500, 70, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(x + 125, 870 + (1 - p) * 500, 170, 270);
          ctx.restore();
          text(ctx, label, { x: x + 210, y: 1270 + (1 - p) * 500, size: 56, color, align: 'center' });
        });
        if (lt > 1.6) big(ctx, '90 dias depois', 1420, lt - 1.6, { size: 56 });
      }],
      end('Registre a sua evolução'),
    ],
    voice: [['Você mudou e nem percebeu.'], ['Guarde fotos e compare duas datas lado a lado.'], ['Registre a sua evolução. Link na bio.']],
  },
  nota: {
    scenes: [
      hook('Qual era o ajuste do aparelho?'),
      [3.6, (ctx, lt) => {
        title(ctx, 'Nota em cada exercício', lt);
        card(ctx, 100, 640, W - 200, 210);
        text(ctx, 'Leg press 45°', { x: 150, y: 715, size: 56 });
        card(ctx, 100, 890, W - 200, 300, { stroke: YELLOW });
        const note = 'Banco no 3, pés no alto da plataforma';
        text(ctx, note.slice(0, Math.floor(clamp((lt - 0.4) / 1.6) * note.length)), { x: 150, y: 950, size: 52, maxWidth: W - 320 });
      }],
      end('Não precisa decorar'),
    ],
    voice: [['Qual era o ajuste do aparelho?'], ['Escreva uma nota no exercício, e ela aparece na próxima vez.'], ['Não precisa decorar. Link na bio.']],
  },
  descanso: {
    scenes: [
      hook('Quanto descansar?'),
      [3.8, (ctx, lt) => {
        title(ctx, 'Descanso pelo esforço', lt);
        const hard = lt > 1.7;
        ring(ctx, hard ? 1 : 0.6, hard ? '2:00' : '1:30', hard ? 'série até a falha' : 'série no ritmo');
      }],
      end('Descanse na medida'),
    ],
    voice: [['Quanto descansar?'], ['Informe quantas repetições sobraram, e o descanso se ajusta.'], ['Descanse na medida. Link na bio.']],
  },
  aquecimento: {
    scenes: [
      hook('Vai direto na carga pesada?'),
      [3.6, (ctx, lt) => {
        title(ctx, 'Séries de aquecimento', lt);
        rows(ctx, ['Aquecimento 1', 'Aquecimento 2', 'Série 1', 'Série 2'], 600, lt, { mark: true });
      }],
      end('Aqueça antes de carregar'),
    ],
    voice: [['Vai direto na carga pesada?'], ['Marque as séries de aquecimento antes das séries de trabalho.'], ['Aqueça antes de carregar. Link na bio.']],
  },

  // ---------- criar conta ----------
  dieta: {
    scenes: [
      hook('Tem dieta do nutricionista?'),
      [3.6, (ctx, lt) => {
        title(ctx, 'Cole o texto da dieta', lt);
        rows(ctx, ['Café da manhã', 'Almoço', 'Lanche da tarde', 'Jantar'], 600, lt, { mark: true });
      }],
      end('Traga a sua dieta'),
    ],
    voice: [['Tem dieta do nutricionista?'], ['Cole o texto, ou envie o arquivo, e o app monta as refeições.'], ['Traga a sua dieta. Link na bio.']],
  },
  dados: {
    scenes: [
      hook('Seus dados são seus'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Exporte quando quiser', lt);
        rows(ctx, ['Backup completo', 'Resumo em planilha', 'Relatório para imprimir'], 640, lt, { step: 210, mark: true });
      }],
      end('Leve com você'),
    ],
    voice: [['Seus dados são seus.'], ['Exporte o backup, a planilha ou o relatório quando quiser.'], ['Leve com você. Link na bio.']],
  },
  instalar: {
    scenes: [
      hook('Não quer ocupar o celular?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Instale pelo navegador', lt);
        button(ctx, 'Instalar o app', W / 2, 900, { w: 640, h: 140, size: 52, scale: pressed(lt, 1.5) });
        tap(ctx, W / 2, 900, lt, 1.5);
        if (lt > 2.1) {
          big(ctx, 'Na tela de início', 1120, lt - 2.1, { size: 70, color: GREEN });
          check(ctx, W / 2, 1300, 100);
        }
      }],
      end('Abra como um aplicativo'),
    ],
    voice: [['Não quer ocupar muito espaço no celular?'], ['Instale direto pelo navegador, na tela de início.'], ['Abra como um aplicativo. Link na bio.']],
  },
  codigo_personal: {
    scenes: [
      hook('Treina com personal?'),
      [3.4, (ctx, lt) => {
        title(ctx, 'Digite o código dele', lt);
        const code = 'ANA-PERSONAL';
        card(ctx, 100, 740, W - 200, 210, { stroke: ACCENT });
        text(ctx, code.slice(0, Math.floor(clamp(lt / 1.4) * code.length)), { x: W / 2, y: 805, size: 82, align: 'center' });
        if (lt > 1.8) {
          big(ctx, 'Vinculado', 1080, lt - 1.8, { size: 90, color: GREEN });
          check(ctx, W / 2, 1290, 110);
        }
      }],
      end('Treine acompanhado'),
    ],
    voice: [['Treina com personal?'], ['Digite o código dele e autorize o vínculo.'], ['Treine acompanhado. Link na bio.']],
  },
  idioma: {
    scenes: [
      hook('Prefere em inglês?'),
      [3.2, (ctx, lt) => {
        title(ctx, 'Troque o idioma', lt);
        const en = lt > 1.4;
        button(ctx, 'Português', W / 2, 800, { w: 640, h: 140, size: 52, color: en ? '#2c2c33' : ACCENT, ink: en ? '#fff' : '#0e0e12' });
        button(ctx, 'English', W / 2, 1000, { w: 640, h: 140, size: 52, color: en ? ACCENT : '#2c2c33', ink: en ? '#0e0e12' : '#fff', scale: pressed(lt, 1.4) });
        tap(ctx, W / 2, 1000, lt, 1.4);
      }],
      end('Português ou inglês'),
    ],
    voice: [['Prefere em inglês?'], ['Troque o idioma do app com um toque.'], ['Português ou inglês. Link na bio.']],
  },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) renderStories(STORIES);
