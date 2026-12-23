// Lógica pura de ajuste de plano por IMC e por nível de experiência — zero
// imports de rede/Supabase de propósito, pra ficar o mais portável possível.
//
// Isso é espelhado (copiado à mão) em
// supabase/functions/_shared/workoutAdjustments.ts (usado por
// admin-generate-plan), porque as Edge Functions rodam em Deno e este repo não
// tem um pacote compartilhado entre app-react e elas (ver comentário no topo
// daquele arquivo). Se mudar qualquer coisa aqui — sobretudo
// LEVEL_EXERCISE_SUBS, SERIES_DELTA, DESCANSO_DELTA_S, computeImcBracket ou
// applyImcAdjustment — replique a mudança lá também. Os testes de
// app-react/src/data/workoutTemplates.test.js cobrem este arquivo e
// _shared/workoutAdjustments.test.ts cobre o port (rodam os dois no CI).
import { exerciseFitsLimits, exerciseNeedsBar, needsCare } from './planPersonalization';
export function computeImcBracket(peso, altura) {
    const p = parseFloat(peso);
    const a = parseFloat(altura);
    if (!(p > 0) || !(a > 0)) return 'normal';
    const imc = p / ((a / 100) ** 2);
    if (imc < 18.5) return 'abaixo';
    if (imc < 25) return 'normal';
    if (imc < 30) return 'sobrepeso';
    return 'obesidade';
}

export function isRestOrCardioDay(day) {
    return day.foco.includes('Cardio Leve') || day.foco.includes('Descanso');
}

// Equipamento que cada exercício exige, deduzido do nome (os exercícios dos
// templates não carregam o campo `equipamento` da biblioteca). Fora da
// academia não existe barra livre, máquina guiada, esteira, escada etc.; em
// casa também não há estação de polia (no condomínio há). Academia (ou local
// desconhecido) não restringe nada.
const FORA_DA_ACADEMIA = /\bbarra\b(?!\s*fixa)|máquina|maquina|smith|leg press|hack|cadeira (flexora|extensora|adutora|abdutora)|mesa flexora|esteira|escada|el[ií]ptico|ergom|peck deck|crossover|^\W*levantamento terra(?!\s+com halter)|^\W*agachamento livre|panturrilha em p[ée]|desenvolvimento militar|assistida|trenó/i;
const SO_COM_POLIA = /polia|puxada|pulley/i;
// Versão com elástico/faixa (ex.: Tríceps Pulley com Elástico) funciona em casa.
const COM_ELASTICO = /el[aá]stico|faixa|band/i;

export function exerciseFitsLocal(nome, local, temBarra) {
    if (local !== 'condominio' && local !== 'casa') return true;
    if (local === 'casa' && !temBarra && exerciseNeedsBar(nome)) return false;
    if (FORA_DA_ACADEMIA.test(nome)) return false;
    if (local === 'casa' && SO_COM_POLIA.test(nome) && !COM_ELASTICO.test(nome)) return false;
    return true;
}

function cloneDay(day) {
    return { dia: day.dia, foco: day.foco, exercicios: day.exercicios.map(e => ({ ...e })), pos: day.pos.map(p => ({ ...p })) };
}

function trimCardio(day) {
    return { ...day, pos: day.pos.filter(p => !p.nome.startsWith('🏃')) };
}

function ensureCardio(day) {
    if (day.pos.some(p => p.nome.startsWith('🏃'))) return day;
    return { ...day, pos: [...day.pos, { nome: '🏃 Cardio — Caminhada ou Bicicleta', series: '-', reps: '20min · Moderado', descanso: '-', tecnica: '' }] };
}

function reduceVolume(day) {
    return {
        ...day,
        exercicios: day.exercicios.map(ex => {
            const n = parseInt(ex.series, 10);
            if (!Number.isFinite(n)) return ex;
            return { ...ex, series: String(Math.max(2, n - 1)) };
        }),
    };
}

function lightCardioDay(dia) {
    return {
        dia,
        foco: 'Cardio Leve / Recuperação',
        exercicios: [{ nome: 'Caminhada Rápida ou Bicicleta', series: '-', reps: '30-40min', descanso: '-', tecnica: '5-6km/h ou 130bpm (baixo impacto)' }],
        pos: [],
    };
}

// Padrões de movimento de um dia, pelo foco.
function padroesDo(foco) {
    return [
        ['empurrar', /Peito|Ombro|Superiores/],
        ['puxar', /Costas|Superiores/],
        ['joelho', /Pernas|Quadríceps|Força \/ Estabilidade/],
        ['quadril', /Posterior|Glúteos|Força \/ Estabilidade/],
    ].filter(([, re]) => (re).test(foco)).map(([nome]) => nome);
}

// Até duas sessões (do fim da semana) viram cardio, e só as que não levam
// nenhum padrão de movimento embora: tudo o que elas treinam aparece em outro
// dia que fica. Corrida e cross-training não têm padrão de força.
function diasRedundantes(days, trainingIdx) {
    const fora = new Set();
    for (const i of [...trainingIdx].reverse()) {
        if (fora.size === 2) break;
        const padroes = padroesDo(days[i].foco);
        const outros = new Set(trainingIdx.filter(j => j !== i && !fora.has(j)).flatMap(j => padroesDo(days[j].foco)));
        const redundante = padroes.length ? padroes.every(p => outros.has(p)) : /Corrida|Cross/.test(days[i].foco);
        if (redundante) fora.add(i);
    }
    return fora;
}

// Ajusta o template base por faixa de IMC, sempre preservando as 7 entradas
// (uma por dia da semana) — várias telas (heatmap, TreinoPage) assumem isso.
export function applyImcAdjustment(templateDays, bracket, nivel) {
    const days = templateDays.map(cloneDay);

    if (bracket === 'abaixo') {
        return days.map(d => (isRestOrCardioDay(d) ? d : trimCardio(d)));
    }
    if (bracket === 'sobrepeso') {
        return days.map(d => (isRestOrCardioDay(d) ? d : ensureCardio(d)));
    }
    // IMC não distingue músculo de gordura: quem já treina mantém os dias de força.
    if (bracket === 'obesidade' && (nivel === 'intermediario' || nivel === 'avancado')) {
        return days.map(d => (isRestOrCardioDay(d) ? d : ensureCardio(d)));
    }
    if (bracket === 'obesidade') {
        const trainingIdx = days.map((d, i) => (isRestOrCardioDay(d) ? -1 : i)).filter(i => i >= 0);
        // Com 2 ou 3 treinos, trocar dois deles deixaria a pessoa sem musculação (ou
        // sem perna): mantém os dias, com menos séries e cardio no fim.
        if (trainingIdx.length < 4) {
            return days.map(d => (isRestOrCardioDay(d) ? d : ensureCardio(reduceVolume(d))));
        }
        const toDowngrade = diasRedundantes(days, trainingIdx); // as duas últimas sessões de treino da semana
        return days.map((d, i) => {
            if (toDowngrade.has(i)) return lightCardioDay(d.dia);
            if (trainingIdx.includes(i)) return ensureCardio(reduceVolume(d));
            return d;
        });
    }
    return days; // normal — sem ajuste
}

// Circuito de viagem e rotina de corrida: versões sem salto nem corrida parada
// para iniciante, menores de 18, 60+, obesidade e limitação de joelho.
export function needsLowImpact(md = {}) {
    return md.nivel === 'iniciante' || needsCare(md.idade) || computeImcBracket(md.peso, md.altura) === 'obesidade'
        || !!md.limitacoes?.includes('joelho');
}

export const NIVEIS = ['iniciante', 'intermediario', 'avancado'];

// Substituições de exercício por nível de experiência. Só cobre os
// levantamentos compostos onde a diferença de nível realmente importa
// (risco técnico/estabilidade) — isolados e máquinas já são acessíveis em
// qualquer nível e não precisam de variação de exercício, só de volume.
export const LEVEL_EXERCISE_SUBS = {
    'Supino Reto com Barra': {
        iniciante: { nome: 'Supino Reto na Máquina', tecnica: 'Trajetória guiada, foco na execução' },
        avancado: { nome: 'Supino Reto com Barra (pausa no peito)', tecnica: 'Pausa 1s no peito, sem quicar' },
    },
    'Supino Inclinado com Halteres': {
        iniciante: { nome: 'Supino Inclinado na Máquina', tecnica: 'Trajetória guiada' },
        avancado: { nome: 'Supino Inclinado com Halteres (unilateral)', tecnica: 'Um braço por vez, core travado' },
    },
    'Desenvolvimento com Barra': {
        iniciante: { nome: 'Desenvolvimento na Máquina', tecnica: 'Trajetória guiada' },
        avancado: { nome: 'Desenvolvimento Militar em Pé', tecnica: 'Sem apoio lombar, core ativo' },
    },
    'Levantamento Terra': {
        iniciante: { nome: 'Levantamento Terra Romeno (barra guiada)', tecnica: 'Amplitude reduzida, foco na técnica' },
        avancado: { nome: 'Levantamento Terra (déficit)', tecnica: 'Pés sobre anteparo, ROM ampliado' },
    },
    'Agachamento Livre': {
        iniciante: { nome: 'Agachamento no Smith', tecnica: 'Trajetória guiada' },
        avancado: { nome: 'Agachamento Livre (pausa no fundo)', tecnica: 'Pausa 2s no fundo' },
    },
    'Remada Curvada com Barra': {
        iniciante: { nome: 'Remada Curvada na Máquina', tecnica: 'Trajetória guiada' },
        avancado: { nome: 'Remada Curvada com Barra (pegada supinada)', tecnica: 'Pegada supinada, foco lombar' },
    },
    'Puxada Aberta Frente': {
        iniciante: { nome: 'Puxada Aberta Assistida', tecnica: 'Contrapeso reduz o peso corporal' },
        avancado: { nome: 'Barra Fixa (peso corporal)', tecnica: 'Amplitude completa, sem impulso' },
    },
    'Leg Press 45°': {
        avancado: { nome: 'Leg Press 45° (unilateral)', tecnica: 'Uma perna por vez' },
    },
    'Afundo Búlgaro': {
        iniciante: { nome: 'Afundo Estático (sem banco)', tecnica: 'Passada fixa, mais estável' },
        avancado: { nome: 'Afundo Búlgaro (com salto)', tecnica: 'Excêntrica controlada + salto' },
    },
    'Romeno com Barra': {
        iniciante: { nome: 'Romeno com Halteres', tecnica: 'Carga menor, mais controle' },
        avancado: { nome: 'Romeno Unilateral com Halter', tecnica: 'Equilíbrio + core' },
    },
};

// Reaproveita a variante "iniciante" de LEVEL_EXERCISE_SUBS (trajetória guiada
// em máquina / carga reduzida) como sugestão de substituição quando o usuário
// relata dor/desconforto forte nesse exercício — mesma variante, motivo
// diferente (reduzir demanda técnica/articular, não nível de experiência).
// Retorna null se o exercício não tiver uma variante mais simples curada.
export function getSaferAlternative(nome, local, limitacoes) {
    const alt = LEVEL_EXERCISE_SUBS[nome]?.iniciante ?? null;
    return alt && exerciseFitsLocal(alt.nome, local) && exerciseFitsLimits(alt.nome, limitacoes) ? alt : null;
}

export const SERIES_DELTA = { iniciante: -1, intermediario: 0, avancado: 1 };
export const DESCANSO_DELTA_S = { iniciante: 15, intermediario: 0, avancado: -15 };

function parseDescansoSeconds(str) {
    const min = str.match(/(\d+(?:\.\d+)?)\s*min/);
    if (min) return Math.round(parseFloat(min[1]) * 60);
    const sec = str.match(/(\d+)\s*s/);
    if (sec) return parseInt(sec[1], 10);
    return null;
}

function formatDescansoSeconds(s) {
    if (s >= 120 && s % 60 === 0) return `${s / 60}min`;
    return `${s}s`;
}

function adjustSeries(series, delta) {
    const n = parseInt(series, 10);
    if (!Number.isFinite(n) || !delta) return series;
    return String(Math.min(6, Math.max(2, n + delta)));
}

function adjustDescanso(descanso, deltaSeconds) {
    const s = parseDescansoSeconds(descanso);
    if (s === null || !deltaSeconds) return descanso;
    return formatDescansoSeconds(Math.max(30, s + deltaSeconds));
}

function applyLevelToExercise(ex, nivel, allowSub, local, limitacoes, idade) {
    const wanted = allowSub ? LEVEL_EXERCISE_SUBS[ex.nome]?.[nivel] : null;
    const sub = wanted && exerciseFitsLocal(wanted.nome, local) && exerciseFitsLimits(wanted.nome, limitacoes, idade) ? wanted : null;
    const seriesDelta = SERIES_DELTA[nivel] ?? 0;
    const descansoDelta = DESCANSO_DELTA_S[nivel] ?? 0;
    return {
        ...ex,
        nome: sub?.nome ?? ex.nome,
        tecnica: sub?.tecnica ?? ex.tecnica,
        series: ex.series === '-' ? ex.series : adjustSeries(ex.series, seriesDelta),
        descanso: ex.descanso === '-' ? ex.descanso : adjustDescanso(ex.descanso, descansoDelta),
    };
}

// Ajusta exercícios principais e acessórios de força por nível de
// experiência: iniciante troca lifts complexos por variações guiadas e
// reduz volume; avançado troca por variações mais exigentes e aumenta
// volume. Dias de descanso/cardio leve e itens de cardio (🏃) não mudam.
export function applyLevelAdjustment(templateDays, nivel, local, limitacoes, idade) {
    if (!nivel || nivel === 'intermediario') return templateDays.map(cloneDay);
    return templateDays.map(day => {
        if (isRestOrCardioDay(day)) return cloneDay(day);
        return {
            dia: day.dia,
            foco: day.foco,
            exercicios: day.exercicios.map(ex => applyLevelToExercise(ex, nivel, true, local, limitacoes, idade)),
            pos: day.pos.map(ex => (ex.nome.startsWith('🏃') ? { ...ex } : applyLevelToExercise(ex, nivel, false, local))),
        };
    });
}
