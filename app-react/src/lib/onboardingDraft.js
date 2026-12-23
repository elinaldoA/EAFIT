// Rascunho do cadastro (OnboardingScreen): as respostas já preenchidas ficam no
// aparelho para não se perderem se a pessoa fechar o app no meio. Guarda só o
// que o formulário pede (nada de senha, e-mail ou token), por conta, e some ao
// concluir o cadastro ou ao sair da conta (prefixo em lib/localData.js).
const PREFIX = 'onb_draft_';
const TTL_MS = 14 * 24 * 60 * 60 * 1000;
const FIELDS = ['nome', 'sexo', 'idade', 'peso', 'altura', 'meta', 'nivel', 'local', 'diasSemana', 'picked', 'runGoal', 'diasObj', 'stepGoal'];

const keyOf = userId => `${PREFIX}${userId}`;

export function loadOnboardingDraft(userId, now = Date.now()) {
  if (!userId) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(userId)) || 'null');
    if (!saved || typeof saved !== 'object' || now - Number(saved.at) > TTL_MS) return null;
    const draft = {};
    FIELDS.forEach(f => { if (typeof saved[f] === 'string') draft[f] = saved[f]; });
    if (Array.isArray(saved.limitacoes)) draft.limitacoes = saved.limitacoes.filter(x => typeof x === 'string');
    if (saved.temBarra === true) draft.temBarra = true;
    draft.step = Number.isInteger(saved.step) && saved.step > 0 ? saved.step : 0;
    return draft;
  } catch {
    return null;
  }
}

// Só grava quando há alguma resposta: o formulário recém-aberto não vira rascunho.
export function saveOnboardingDraft(userId, answers, now = Date.now()) {
  if (!userId) return;
  const filled = ['nome', 'sexo', 'idade', 'peso', 'altura', 'nivel', 'diasSemana'].some(f => answers[f])
    || (answers.limitacoes || []).length > 0;
  try {
    if (!filled) { localStorage.removeItem(keyOf(userId)); return; }
    const out = { at: now, step: answers.step || 0, limitacoes: answers.limitacoes || [], ...(answers.temBarra && { temBarra: true }) };
    FIELDS.forEach(f => { if (typeof answers[f] === 'string') out[f] = answers[f]; });
    localStorage.setItem(keyOf(userId), JSON.stringify(out));
  } catch { /* sem armazenamento: só não guarda o rascunho */ }
}

export function clearOnboardingDraft(userId) {
  if (!userId) return;
  try { localStorage.removeItem(keyOf(userId)); } catch { /* sem armazenamento */ }
}
