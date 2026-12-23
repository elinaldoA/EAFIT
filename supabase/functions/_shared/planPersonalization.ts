// Personalização do treino por objetivo, idade, limitações e dias por semana.
// PORT de app-react/src/data/planPersonalization.js: se mudar lá, replique aqui.
import type { Day, Exercise } from './workoutAdjustments.ts';

// [séries, reps, descanso] por objetivo, para composto e isolado. 'massa' fica
// com a prescrição da própria biblioteca (4×8-10 e 3×12-15).
const PRESCRICAO: Record<string, Record<string, string[]>> = {
    forca:       { composto: ['5', '3-5', '3min'],  isolado: ['3', '6-8', '90s'] },
    emagrecer:   { composto: ['3', '15-20', '30s'], isolado: ['3', '15-20', '30s'] },
    definicao:   { composto: ['4', '10-12', '60s'], isolado: ['3', '12-15', '45s'] },
    saude:       { composto: ['3', '12-15', '60s'], isolado: ['3', '12-15', '45s'] },
    resistencia: { composto: ['3', '12-15', '60s'], isolado: ['3', '15-20', '45s'] },
};
// Sem carga externa ajustável não existe série pesada de 3 a 5 repetições.
const SEM_CARGA_PESADA = ['peso corporal', 'elástico', 'fita de suspensão', 'bola'];
const REPS_NUMERICAS = /^\d+(\s*-\s*\d+)?(\s+cada.*)?$/;

// Os levantamentos que aceitam carga quase máxima. No objetivo força só eles
// recebem 3 a 5 repetições, e o sorteio os coloca na frente.
const PRINCIPAL = /^(supino (reto|inclinado)( com (barra|halteres)| no smith| na máquina)$|agachamento (livre|frontal|no smith)$|leg press 45°$|hack squat na máquina$|levantamento terra($| sumô$| com barra hexagonal$)|(romeno|stiff) com barra$|remada curvada com barra$|remada com barra t$|remada baixa na polia$|remada máquina articulada$|puxada aberta frente$|puxada alta na polia|desenvolvimento (com barra|com halteres|militar em pé|no smith|na máquina)$|elevação pélvica($| na máquina$| no smith$))/i;

export function applyGoalToRow<T extends Exercise & { tipo: string; equipamento?: string; grupo_muscular?: string }>(row: T, meta?: string, nivel?: string): T {
    // Em massa os principais também vêm na frente do sorteio (agachamento, supino,
    // remada, desenvolvimento), mas a prescrição segue a da biblioteca.
    const principal = (meta === 'forca' || meta === 'massa') && PRINCIPAL.test(row.nome);
    const pesado = row.tipo === 'composto' && (meta !== 'forca' || principal);
    const p = PRESCRICAO[meta ?? '']?.[pesado ? 'composto' : 'isolado'];
    if (meta === 'massa') return { ...row, principal };
    if (!p || !REPS_NUMERICAS.test(row.reps)) return row;
    // Na força as costas compostas acompanham as séries dos presses, senão os
    // dias sem puxada ou remada "principal" empurram mais do que puxam.
    const reforco = meta === 'forca' && !principal && row.tipo === 'composto' && row.grupo_muscular === 'costas';
    // `teto`: a linha reforçada não ganha a série a mais do avançado (applyVolumeLimits).
    if (meta === 'forca' && SEM_CARGA_PESADA.includes(row.equipamento ?? '')) return reforco ? { ...row, series: '5', teto: 5 } : row;
    const [series, reps, descanso] = p;
    // Iniciante não começa em carga quase máxima.
    return { ...row, principal, series: reforco ? '5' : series, reps: nivel === 'iniciante' && reps === '3-5' ? '6-8' : reps, descanso, ...(reforco && { teto: 5 }) };
}

// Menores de 18 e a partir de 60: sem séries quase máximas, sem saltos e com
// pelo menos 60s de descanso.
export function needsCare(idade?: unknown) {
    const n = Number(idade);
    return n > 0 && (n < 18 || n >= 60);
}

const SALTO = /salto|pliom|burpee|jump/i;

function careExercise(ex: Exercise): Exercise {
    const teto = REPS_NUMERICAS.test(ex.reps) ? parseInt(ex.reps.split('-').pop()!, 10) : null;
    const reps = teto !== null && teto <= 6 ? '8-10' : ex.reps;
    const descanso = /^(30|45)s$/.test(ex.descanso) ? '60s' : ex.descanso;
    return { ...ex, reps, descanso };
}

export function applyAgeAdjustment(days: Day[], idade?: unknown): Day[] {
    if (!needsCare(idade)) return days;
    return days.map(d => ({ ...d, exercicios: d.exercicios.map(careExercise) }));
}

export const LIMITACOES = ['joelho', 'ombro', 'lombar'];

// Movimentos evitados por limitação, reconhecidos pelo nome do exercício.
const EVITAR: Record<string, RegExp> = {
    joelho: /hiit|cardio — esteira(?! inclinada)|agachamento|afundo|avan[çc]o|passada|extensora|leg press|hack|salto|pistol|step[ -]?up|burpee|sissy|corrida|fartlek|thruster|wall ball|andar de pato|devil press|man maker|extens[ãa]o (terminal )?de joelho|\brecuo\b|patinador|sprint|tiros|pular corda|polichinelo|saltito|escada|stairmaster|tabata|circuito|turco|nordic reverso|clean|snatch|step[ -]?down/i,
    ombro: /desenvolvimento|push press|militar|remada alta|paralelas|mergulho|supino.*(barra|declinado)|eleva[çc][ãa]o frontal|pike|parada de m[ãa]o|jerk|snatch|thruster|devil press|man maker|clean e press|viking press|z press|guilhotina|acima da cabe[çc]a|overhead|muscle-up|skin the cat|wall walk|turco|moinho/i,
    lombar: /\broda\b|ab wheel|rollout|eleva[çc][ãa]o de pernas|tesoura|prancha com peso|toes to bar|dragon flag|hollow|levantamento terra|romeno|stiff|remada curvada|good ?morning|agachamento (livre|com barra)|hiperextens|barra t\b|russian|abdominal supra com halter|swing|push press|militar|rack pull|clean|snatch|jerk|ol[íi]mpica|pendlay|meadows|gorila|renegada|extens[ãa]o lombar|superman|twist russo|moinho|turco|zercher|thruster|agachamento (overhead|anderson|hack com barra|sum[ôo] com barra|no banco|frontal$)/i,
};

// Descida controlada que começa com um salto para subir: intermediário para
// cima, nunca em 60+, menor de 18 ou IMC de obesidade.
const NEGATIVA = /(barra fixa|paralelas) negativas?/i;

// Só dá para fazer com barra fixa, paralelas ou barra baixa. Em casa, o app só
// sorteia se a pessoa disser que tem (`temBarra`, padrão: não tem).
const DEPENDE_DE_BARRA = /barra fixa|pendurad|paralelas|remada invertida|toes to bar|muscle-up|front lever|skin the cat|l-sit\b|mergulho coreano|sustenta[çc][ãa]o (na|com uma m[ãa]o na) barra/i;
export const exerciseNeedsBar = (nome: string) => DEPENDE_DE_BARRA.test(nome);

export function exerciseFitsLimits(nome: string, limitacoes?: string[], idade?: unknown, { nivel, bracket }: { nivel?: string; bracket?: string } = {}) {
    if (needsCare(idade) && (SALTO.test(nome) || NEGATIVA.test(nome))) return false;
    if ((nivel === 'iniciante' || bracket === 'obesidade') && NEGATIVA.test(nome)) return false;
    return !(limitacoes || []).some(l => EVITAR[l]?.test(nome));
}

const isRest = (d: Day) => d.foco.includes('Cardio Leve') || d.foco.includes('Descanso');
const SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
const SLOTS: Record<number, string[]> = {
    2: ['Segunda', 'Quinta'],
    3: ['Segunda', 'Quarta', 'Sexta'],
    4: ['Segunda', 'Terça', 'Quinta', 'Sexta'],
    5: SEMANA,
};
const SUPERIOR = { foco: 'Superiores', match: /Peito|Costas|Ombro|Superiores/ };
const INFERIOR = { foco: 'Força / Estabilidade', match: /Pernas|Posterior|Força \/ Estabilidade/ };

const descanso = (dia: string): Day => ({
    dia, foco: 'Descanso Total',
    exercicios: [{ nome: 'Sem treino', series: '-', reps: '-', descanso: '-', tecnica: 'Recuperação ativa' }],
    pos: [],
});

// Dia de superiores ou inferiores montado com os dias do template: é o que
// vale quando a biblioteca não responde (ela troca os exercícios depois).
function combinedDay(training: Day[], tipo: { foco: string; match: RegExp }, dia: string, vez: number): Day | null {
    const fontes = training.filter(d => tipo.match.test(d.foco));
    if (!fontes.length) return null;
    const fila: Exercise[] = [];
    const maior = Math.max(...fontes.map(d => d.exercicios.length));
    for (let i = 0; i < maior; i++) fontes.forEach(d => d.exercicios[i] && fila.push(d.exercicios[i]));
    const inicio = (vez * 5) % fila.length;
    const exercicios = [...fila.slice(inicio), ...fila.slice(0, inicio)].slice(0, 5);
    return { dia, foco: tipo.foco, exercicios, pos: fontes[vez % fontes.length].pos };
}

// Encaixa o template na quantidade de dias escolhida (2 a 5; o Sábado do template não muda). Sem escolha, o
// template fica como está. Até 4 dias alterna superiores e inferiores, para
// nenhum grupo muscular ficar de fora. O plano de corrida só encurta ou ganha
// os dias que já tem.
export function applyDaysPerWeek(days: Day[], dias?: unknown, meta?: string): Day[] {
    const slots = SLOTS[Number(dias)];
    if (!slots) return days;
    const training = days.filter(d => !isRest(d));
    if (!training.length) return days;
    const vezes: Record<'sup' | 'inf', number> = { sup: 0, inf: 0 };
    const novo = new Map<string, Day>();
    slots.forEach((dia, i) => {
        const atual = days.find(d => d.dia === dia);
        if (meta === 'resistencia') {
            novo.set(dia, { ...training[i % training.length], dia });
            return;
        }
        if (slots.length === 5 && atual && !isRest(atual)) { novo.set(dia, atual); return; }
        const inferior = i % 2 === 1;
        const k: 'sup' | 'inf' = inferior ? 'inf' : 'sup';
        const montado = combinedDay(training, inferior ? INFERIOR : SUPERIOR, dia, vezes[k]++);
        novo.set(dia, montado || { ...training[i % training.length], dia });
    });
    return days.map(d => {
        if (novo.has(d.dia)) return novo.get(d.dia)!;
        return isRest(d) ? d : descanso(d.dia);
    });
}

// Cardio de alta intensidade ou de muito impacto. Iniciante, menores de 18, 60+
// e quem tem IMC de obesidade não começam por tiro, HIIT ou fartlek.
const CARDIO_INTENSO = /hiit|intervalad|fartlek|\btiros?\b|sprint/i;
const CORRIDA_LONGA = /long[ãa]o|corrida (cont[ií]nua|longa)/i;
const ESCADA = /escada|stairmaster/i;

const caminhada = (): Exercise => ({
    nome: 'Caminhada Rápida ou Bicicleta', series: '-', reps: '25min', descanso: '-',
    tecnica: 'Ritmo confortável, dá pra conversar',
});

export function applySafeCardio(days: Day[], { nivel, idade, bracket }: { nivel?: string; idade?: unknown; bracket?: string }): Day[] {
    const fragil = needsCare(idade) || bracket === 'obesidade';
    if (!fragil && nivel !== 'iniciante') return days;
    return days.map(d => {
        const pos = (d.pos || []).map(p => {
            if (!p.nome.startsWith('🏃')) return p;
            if (!CARDIO_INTENSO.test(p.nome) && !(fragil && ESCADA.test(p.nome))) return p;
            return { ...p, nome: '🏃 Cardio — Caminhada ou Bicicleta', series: '-', reps: '20min · Moderado', descanso: '-', tecnica: '' };
        });
        const nomes = d.exercicios.map(e => e.nome).join(' | ');
        const longa = CORRIDA_LONGA.test(nomes);
        if (CARDIO_INTENSO.test(nomes) || (fragil && longa)) {
            return { ...d, foco: 'Cardio Leve / Recuperação', exercicios: [caminhada()], pos };
        }
        if (longa) {
            return { ...d, pos, exercicios: d.exercicios.map(e => (CORRIDA_LONGA.test(e.nome) ? { ...e, reps: '20-30min' } : e)) };
        }
        return { ...d, pos };
    });
}

// Core pesado demais para quem está começando, para menores de 18, 60+, IMC de
// obesidade e limitação lombar.
const CORE_PESADO = /\broda\b|ab wheel|rollout|(pernas|joelhos)( obl[ií]qua)? pendurado|pendurado$|prancha com peso|toes to bar|dragon flag|l-sit\b|hollow|russian|eleva[çc][ãa]o de pernas/i;

const CORE_LEVE: Exercise[] = [
    { nome: '🔷 Prancha Frontal Estática', series: '3', reps: '30s', descanso: '45s', tecnica: 'Isometria leve' },
    { nome: '🔷 Dead Bug (Core Anti-Extensão)', series: '3', reps: '10 cada lado', descanso: '45s', tecnica: 'Lombar sempre no chão' },
    { nome: '🔷 Bird Dog', series: '3', reps: '10 cada lado', descanso: '45s', tecnica: 'Braço e perna opostos, sem girar o quadril' },
];

const bicicleta = (p: Exercise): Exercise => ({
    ...p, nome: '🏃 Cardio — Bicicleta', series: '-', reps: `${/^\d+min/.exec(p.reps)?.[0] || '20min'} · Moderado`, descanso: '-', tecnica: '',
});

// Pós-treino do template (não passa pelo sorteio): cardio que a limitação veta
// vira bicicleta e core pesado ou sem o equipamento vira uma variante leve, em
// vez de só sumir do dia.
export function applySafePos(days: Day[], { nivel, idade, bracket, limitacoes, local, temBarra }: { nivel?: string; idade?: unknown; bracket?: string; limitacoes?: string[]; local?: string; temBarra?: boolean }): Day[] {
    const leve = nivel === 'iniciante' || needsCare(idade) || bracket === 'obesidade' || !!limitacoes?.includes('lombar');
    const semBarra = local === 'casa' && !temBarra;
    return days.map(d => {
        const usados = new Set((d.pos || []).map(p => p.nome));
        const pos = (d.pos || []).flatMap(p => {
            const vetado = !exerciseFitsLimits(p.nome, limitacoes, idade);
            if (p.nome.startsWith('🏃')) return [vetado ? bicicleta(p) : p];
            if (!vetado && !(leve && CORE_PESADO.test(p.nome)) && !(semBarra && exerciseNeedsBar(p.nome))) return [p];
            const alt = CORE_LEVE.find(v => !usados.has(v.nome) && exerciseFitsLimits(v.nome, limitacoes, idade));
            if (!alt) return [];
            usados.add(alt.nome);
            return [{ ...alt }];
        });
        return { ...d, pos };
    });
}

type Comtipo = Exercise & { tipo?: string; teto?: number };

// Teto de séries de força por dia (o pós-treino não conta).
const MAX_SERIES_DIA = 24;
const PUXA = /^(puxada|pulldown|barra fixa|remada(?! alta))/i;
// Dias do template não trazem o `tipo` da biblioteca: vale o nome.
const NOME_COMPOSTO = /^(supino|agachamento|levantamento|remada|puxada|pulldown|barra fixa|desenvolvimento|leg press|hack|afundo|avan[çc]o|passada|romeno|stiff|paralelas|flexão de braço|eleva[çc][ãa]o p[ée]lvica)/i;

// Corta uma série por vez nesta ordem: isolado até 3, composto até 4, isolado
// até 2, composto até 3. Em cada etapa sai do exercício com mais séries, de
// baixo para cima, e puxada e remada são as últimas, para a semana não passar a
// empurrar mais do que puxa.
function limitarDia(exercicios: Comtipo[]): Exercise[] {
    const series = exercicios.map(e => parseInt(e.series, 10) || 0);
    const isolado = exercicios.map(e => (e.tipo ? e.tipo === 'isolado' : !NOME_COMPOSTO.test(e.nome)));
    let sobra = series.reduce((a, b) => a + b, 0) - MAX_SERIES_DIA;
    for (const [soIsolado, piso] of [[true, 3], [false, 4], [true, 2], [false, 3]] as [boolean, number][]) {
        for (const puxa of [false, true]) {
            while (sobra > 0) {
                let alvo = -1;
                exercicios.forEach((e, i) => {
                    if (isolado[i] === soIsolado && PUXA.test(e.nome) === puxa && series[i] > piso
                        && (alvo < 0 || series[i] >= series[alvo])) alvo = i;
                });
                if (alvo < 0) break;
                series[alvo] -= 1;
                sobra -= 1;
            }
        }
    }
    // `tipo` e `teto` são internos: não saem daqui.
    return exercicios.map(({ tipo: _tipo, teto: _teto, ...e }, i) => (
        series[i] && series[i] !== parseInt(e.series, 10) ? { ...e, series: String(series[i]) } : e
    ));
}

// Depois do ajuste por nível: respeita o `teto` das linhas reforçadas (campo
// interno, sai daqui) e o teto de séries do dia.
export function applyVolumeLimits(days: Day[]): Day[] {
    return days.map(d => ({
        ...d,
        exercicios: limitarDia((d.exercicios as Comtipo[]).map(e => (
            e.teto && parseInt(e.series, 10) > e.teto ? { ...e, series: String(e.teto) } : e
        ))),
    }));
}

// Bloco pós-treino: abdômen/core primeiro, cardio (🏃) por último. Mantém a
// ordem relativa dentro de cada grupo.
export function cardioPorUltimo<T extends { nome: string }>(pos: T[]): T[] {
    const cardio = (p: T) => String(p.nome).startsWith('🏃');
    return [...pos.filter(p => !cardio(p)), ...pos.filter(cardio)];
}

export function applyCardioLast(days: Day[]): Day[] {
    return days.map(d => (d.pos && d.pos.length > 1 ? { ...d, pos: cardioPorUltimo(d.pos) } : d));
}
