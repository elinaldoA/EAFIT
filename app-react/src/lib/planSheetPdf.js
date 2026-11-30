import { pdfText } from './trainerReport';
import { t, tEx } from './i18n';

// Ficha de treino em PDF, para imprimir ou mandar a quem treina sem celular na
// mão: um bloco por dia, com exercício, séries, repetições, descanso, técnica e
// uma coluna em branco para anotar a carga. Serve ao personal (plano do aluno) e
// ao aluno (plano dele). jsPDF só é baixado quando a ficha é pedida.
const ACCENT = [249, 115, 22];
const INK = [24, 24, 27];
const MUTED = [113, 113, 122];
const LINE = [228, 228, 231];
const SOFT = [250, 250, 250];

// Exercício que entra na ficha: tem séries, ou é um item sem série com meta (cardio "20min").
const isItem = ex => !!ex?.nome && (parseInt(ex.series, 10) > 0 || (!!ex.reps && String(ex.reps).trim() !== '-' && String(ex.reps).trim() !== ''));

// days: dias do plano ({ dia, foco, exercicios, pos }). Dias sem nada para fazer ficam de fora.
export function buildSheetModel(days, { name = '', trainerName = '', studentName = '', dateLabel = '' } = {}) {
  const order = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
  const rows = [...(days || [])]
    .sort((a, b) => order.indexOf(a.dia) - order.indexOf(b.dia))
    .map(d => ({
      dia: d.dia,
      foco: d.foco || '',
      items: [...(d.exercicios || []), ...(d.pos || [])].filter(isItem).map(ex => ({
        nome: ex.nome,
        series: parseInt(ex.series, 10) > 0 ? String(ex.series) : '',
        reps: ex.reps && ex.reps !== '-' ? String(ex.reps) : '',
        descanso: ex.descanso && ex.descanso !== '-' ? String(ex.descanso) : '',
        tecnica: ex.tecnica || '',
        carga: parseInt(ex.series, 10) > 0, // cardio não tem carga a anotar
      })),
    }))
    .filter(d => d.items.length);
  return { name: name || t('Meu plano'), trainerName, studentName, dateLabel, days: rows };
}

export const sheetFileName = (name, today) => `ficha-${String(name || 'treino').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'treino'}-${today}.pdf`;

export async function renderSheetPdf(model) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 12;
  const CW = W - 2 * M;
  // colunas: exercício, séries, reps, descanso, carga (em branco), técnica
  const cols = [
    { key: 'nome', label: t('Exercício'), w: 62 },
    { key: 'series', label: t('Séries'), w: 14, center: true },
    { key: 'reps', label: t('Reps'), w: 18, center: true },
    { key: 'descanso', label: t('Descanso'), w: 18, center: true },
    { key: 'carga', label: t('Carga'), w: 26, center: true },
    { key: 'tecnica', label: t('Técnica'), w: CW - 62 - 14 - 18 - 18 - 26 },
  ];
  let y = 0;
  const color = c => doc.setTextColor(c[0], c[1], c[2]);
  const fill = c => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = c => doc.setDrawColor(c[0], c[1], c[2]);
  const text = (s, x, yy, opts) => doc.text(pdfText(s), x, yy, opts);

  function ensure(h) {
    if (y + h <= 284) return;
    doc.addPage();
    y = M + 4;
  }

  function tableHead() {
    fill(SOFT); stroke(LINE); doc.setLineWidth(0.2);
    doc.rect(M, y, CW, 6.5, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); color(MUTED);
    let x = M;
    cols.forEach(c => { text(c.label, c.center ? x + c.w / 2 : x + 2, y + 4.4, c.center ? { align: 'center' } : undefined); x += c.w; });
    y += 6.5;
  }

  // cabeçalho
  fill(ACCENT);
  doc.rect(0, 0, W, 4, 'F');
  y = 16;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); color(INK);
  text(model.name, M, y);
  y += 6.5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); color(MUTED);
  const who = [model.studentName, model.trainerName && t('Personal: {name}', { name: model.trainerName }), model.dateLabel].filter(Boolean).join(' · ');
  if (who) { text(who, M, y); y += 5; }
  y += 3;

  model.days.forEach(day => {
    ensure(26);
    fill(ACCENT);
    doc.rect(M, y, 1.4, 6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); color(INK);
    text(`${t(day.dia)}${day.foco ? ` - ${day.foco}` : ''}`, M + 3.5, y + 4.6, { maxWidth: CW - 4 });
    y += 9;
    tableHead();
    day.items.forEach(it => {
      const nameLines = doc.splitTextToSize(pdfText(tEx(it.nome)), cols[0].w - 3);
      const techLines = doc.splitTextToSize(pdfText(it.tecnica), cols[5].w - 3);
      const rows = Math.max(nameLines.length, techLines.length, 1);
      const h = Math.max(7.5, 3.6 * rows + 3.4);
      ensure(h + 6.5);
      if (y < M + 6) tableHead(); // página nova no meio do dia: repete o cabeçalho da tabela
      stroke(LINE); doc.setLineWidth(0.2);
      doc.line(M, y + h, W - M, y + h);
      let x = M;
      cols.forEach(c => {
        doc.setFont('helvetica', c.key === 'nome' ? 'bold' : 'normal'); doc.setFontSize(c.key === 'tecnica' ? 8 : 9.5); color(c.key === 'tecnica' ? MUTED : INK);
        if (c.key === 'nome') nameLines.forEach((l, i) => doc.text(l, x + 2, y + 5 + i * 3.6));
        else if (c.key === 'tecnica') techLines.forEach((l, i) => doc.text(l, x + 2, y + 5 + i * 3.6));
        else if (c.key === 'carga') {
          if (it.carga) { stroke(INK); doc.setLineWidth(0.15); doc.line(x + 3, y + h - 2.2, x + c.w - 3, y + h - 2.2); }
        } else text(String(it[c.key] || '-'), x + c.w / 2, y + 5, { align: 'center' });
        x += c.w;
      });
      y += h;
    });
    y += 7;
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); color(MUTED);
    text(t('Gerado pelo EAFIT'), M, 291);
    text(`${p}/${pages}`, W - M, 291, { align: 'right' });
  }
  return doc.output('blob');
}
