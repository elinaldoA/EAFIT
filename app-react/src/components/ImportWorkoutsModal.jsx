import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/useAuth';
import { getModalRoot } from '../lib/modalRoot';
import { useBackToClose } from '../hooks/useBackToClose';
import { fmtDate } from '../lib/utils';
import { todayDate } from '../data/treinoData';
import { parseImportSource, saveImportedSessions, summarizeImport } from '../lib/workoutImport';
import { readWorkoutFile } from '../lib/workoutImportFiles';
import { parseWorkoutPlanText, planDaysFromTreinos } from '../lib/workoutPlanImport';
import { createImportedPlan } from '../lib/workoutPlans';
import { getExerciseMedia } from '../data/exerciseMedia';
import { useCustomExerciseMedia } from '../hooks/useCustomExerciseMedia';

import { t, nSeries, nExercicios, decimal } from '../lib/i18n';

const PARSE_ERRORS = {
  empty: 'O arquivo está vazio.',
  none: 'Não encontrei treinos no arquivo. Ele precisa ter o nome do exercício e as séries (ex.: “Supino 4x10 40kg”) ou as colunas de data e exercício, como no CSV do Strong e do Hevy.',
};

const FILE_ERRORS = {
  size: 'Arquivo grande demais (máximo 5 MB).',
  'size-scan': 'Arquivo grande demais (máximo 20 MB).',
  xls: 'Esse formato de planilha não é lido. Salve como .xlsx ou CSV e tente de novo.',
  xlsx: 'Não consegui abrir a planilha. Salve de novo como .xlsx ou CSV.',
  json: 'O JSON não está num formato válido.',
  image: 'Não consegui abrir a imagem. Tente uma foto em JPG ou PNG.',
  ocr: 'Não consegui carregar a leitura de fotos. Verifique a internet e tente de novo.',
};

const ACCEPT = '.csv,.tsv,.txt,.xlsx,.json,.pdf,image/*,text/csv,text/plain,application/pdf,application/json';

// Importa treinos feitos fora do app para o histórico: CSV/TSV/TXT, planilha
// .xlsx, JSON, PDF ou foto da ficha (lida por OCR no próprio aparelho).
// Arquivo sem datas com séries x repetições (uma ficha: Dia A/B/C) vira um
// plano de treino novo em vez de histórico — dá pra trocar se for o caso.
// onImported é chamado depois de gravar, pra tela recarregar o mês e o plano.
export default function ImportWorkoutsModal({ onImported, onClose }) {
  useBackToClose(onClose);
  const { user } = useAuth();
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const [source, setSource] = useState(null);
  const [fallbackDate, setFallbackDate] = useState(todayDate);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(null); // { step, progress } enquanto lê
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [asHistory, setAsHistory] = useState(false);
  const [planName, setPlanName] = useState('');
  const [activate, setActivate] = useState(true);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  const history = useMemo(() => (source ? parseImportSource(source, fallbackDate) : null), [source, fallbackDate]);
  const plan = useMemo(() => {
    if (!source) return null;
    const p = parseWorkoutPlanText(source.text ?? source.rows.map(r => r.join('  ')).join('\n'));
    return p && { ...p, days: planDaysFromTreinos(p.treinos, t('Descanso')) };
  }, [source]);
  // Quantos exercícios da ficha vão ter "Ver execução" no treino (o nome
  // digitado é casado com o catálogo de demonstrações em getExerciseMedia).
  const customMedia = useCustomExerciseMedia();
  const demos = useMemo(() => {
    const nomes = [...new Set((plan?.days || []).flatMap(d => d.exercicios.map(e => e.nome)))];
    return { n: nomes.filter(nome => getExerciseMedia(nome, undefined, customMedia)).length, total: nomes.length };
  }, [plan, customMedia]);
  // Ficha: sem datas (ou sem nada que sirva de histórico) e com exercícios de plano.
  const isPlanFile = !!plan && (!!history?.error || !!history?.undated);
  const planMode = isPlanFile && !asHistory;
  const parsed = planMode ? null : history;
  const parseError = !planMode && parsed?.error ? t(PARSE_ERRORS[parsed.error] || PARSE_ERRORS.none) : '';
  const ready = parsed && !parsed.error ? parsed : null;
  const busy = saving || !!reading;

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(''); setSource(null); setResult(null); setAsHistory(false); setActivate(true);
    setFileName(file.name || t('Foto'));
    setPlanName(file.name ? file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) : t('Plano importado'));
    setReading({ step: 'file', progress: 0 });
    try {
      setSource(await readWorkoutFile(file, setReading));
    } catch (err) {
      console.error('ImportWorkoutsModal:', err);
      setError(t(FILE_ERRORS[err?.code] || 'Não consegui ler o arquivo.'));
    } finally {
      setReading(null);
    }
  }

  // Texto colado (plano compartilhado por outra pessoa, ou uma ficha digitada): mesmo caminho do arquivo de texto.
  function handleUsePasted() {
    const text = pasted.trim();
    if (!text) return;
    setError(''); setResult(null); setAsHistory(false); setActivate(true);
    setFileName(t('Texto colado'));
    const firstLine = text.split(/\r?\n/)[0].replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*[—-]\s*EAFIT\s*$/i, '').trim();
    setPlanName((firstLine && firstLine.length <= 60 ? firstLine : t('Plano importado')));
    setSource({ text });
    setPasting(false);
  }

  async function handleImport() {
    if (!user || !ready || saving) return;
    setSaving(true); setError('');
    try {
      const res = await saveImportedSessions(user.id, ready.sessions);
      setResult(res);
      setSource(null);
      if (res.imported > 0) onImported?.();
    } catch (err) {
      console.error('saveImportedSessions:', err);
      setError(t('⚠️ Erro ao importar. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatePlan() {
    if (!user || !plan || saving) return;
    setSaving(true); setError('');
    try {
      const name = planName.trim() || t('Plano importado');
      await createImportedPlan(user.id, name, plan.days, activate);
      setResult({ plan: name, activated: activate });
      setSource(null);
      onImported?.();
    } catch (err) {
      console.error('createImportedPlan:', err);
      setError(t('⚠️ Erro ao criar o plano. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  }

  const totals = ready ? summarizeImport(ready.sessions) : null;
  const first = ready?.sessions[ready.sessions.length - 1]?.date;
  const last = ready?.sessions[0]?.date;
  const pct = reading ? Math.round((reading.progress || 0) * 100) : 0;
  const readingLabel = !reading ? ''
    : reading.step === 'ocr-load' ? t('Preparando a leitura da foto… (só na primeira vez demora mais)')
    : reading.step === 'ocr' ? t('Lendo o texto… {pct}%', { pct })
    : reading.step === 'pdf' ? t('Lendo o PDF…')
    : t('Lendo o arquivo…');

  return createPortal(
    <div className="rating-modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
      <div className="rating-modal__backdrop" onClick={onClose} />
      <div className="rating-modal__panel">
        <div className="rating-modal__header">
          <h3 className="rating-modal__title" id="import-title">{t('📥 Importar treinos')}</h3>
          <button type="button" className="rating-modal__close" aria-label={t('Fechar')} onClick={onClose}>✕</button>
        </div>

        <p className="app-rating__text">
          {t('Treinou em outro app ou tem uma ficha de treino? Escolha o CSV do Strong ou do Hevy, uma planilha (.xlsx), um PDF, um JSON, um texto ou tire uma foto. Treinos com data entram no seu histórico, recordes e evolução (dias que já têm treino no app não são alterados); uma ficha sem datas vira um plano de treino.')}
        </p>

        <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={handleFile} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={handleFile} />
        <div className="quick__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => cameraRef.current?.click()} disabled={busy}>
            {t('📷 Tirar foto')}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => fileRef.current?.click()} disabled={busy}>
            {fileName && !result ? t('Trocar arquivo') : t('Escolher arquivo')}
          </button>
        </div>

        <button type="button" className="btn btn--ghost btn--sm import__switch" onClick={() => setPasting(v => !v)} disabled={busy} aria-expanded={pasting}>
          {t('📋 Colar texto (plano compartilhado)')}
        </button>
        {pasting && (
          <div className="import__paste">
            <textarea
              className="input" rows={7} value={pasted} onChange={e => setPasted(e.target.value)}
              aria-label={t('Texto do plano')} placeholder={t('Cole aqui o plano que você recebeu. Ex.:\nSegunda — Peito\nSupino Reto 4x8-10 · desc 90s')}
            />
            <button type="button" className="btn btn--primary btn--sm" disabled={!pasted.trim()} onClick={handleUsePasted}>{t('Ler texto')}</button>
          </div>
        )}

        {reading && <p className="app-rating__text" role="status">{readingLabel}</p>}
        {(error || parseError) && <p className="app-rating__text import__error" role="alert">{error || parseError}</p>}

        {planMode && (
          <div className="quick__preview">
            <div className="quick__preview-title">{t('📋 Ficha com {n} treinos', { n: plan.treinos.length })}</div>
            <ul className="quick__changes">
              {plan.days.filter(d => d.exercicios.length).map(d => (
                <li key={d.dia}>
                  <b>{t(d.dia)}</b> · {d.foco} — {t('{n} exercícios', { n: d.exercicios.length })}
                  <div className="import__plan-ex">{d.exercicios.map(e => `${e.nome} ${e.series}x${e.reps}`).join(' · ')}</div>
                </li>
              ))}
            </ul>
            {demos.total > 0 && (
              <p className="app-rating__text">
                {demos.n > 0
                  ? t('▶ {n} de {total} exercícios com demonstração de execução no treino.', demos)
                  : t('Nenhum exercício da ficha tem demonstração de execução por enquanto.')}
              </p>
            )}
            <label className="app-rating__text import__date">
              {t('Nome do plano')}
              <input className="input input--sm" value={planName} maxLength={60} onChange={e => setPlanName(e.target.value)} />
            </label>
            <label className="app-rating__text import__check">
              <input type="checkbox" checked={activate} onChange={e => setActivate(e.target.checked)} />
              {t('Começar a usar este plano agora')}
            </label>
            <p className="app-rating__text">{t('Os dias da semana, nomes e séries podem ser ajustados depois em ⚙️ Editar treino.')}</p>
          </div>
        )}
        {isPlanFile && history?.sessions?.length > 0 && (
          <button type="button" className="btn btn--ghost btn--sm import__switch" onClick={() => setAsHistory(v => !v)} disabled={busy}>
            {asHistory ? t('É uma ficha: criar um plano de treino') : t('Na verdade é um treino que já fiz: registrar no histórico')}
          </button>
        )}

        {parsed?.undated && (
          <label className="app-rating__text import__date">
            {t('Não achei a data no arquivo. Em que dia foi esse treino?')}
            <input className="input input--sm" type="date" value={fallbackDate} max={todayDate()}
              onChange={e => e.target.value && setFallbackDate(e.target.value)} />
          </label>
        )}

        {totals && (
          <div className="quick__preview">
            <div className="quick__preview-title">{fileName}</div>
            <ul className="quick__changes">
              <li>{totals.treinos === 1
                ? t('1 treino, em {de}', { de: fmtDate(last) })
                : t('{n} treinos, de {de} a {ate}', { n: totals.treinos, de: fmtDate(first), ate: fmtDate(last) })}</li>
              <li>{nExercicios(totals.exercicios)} · {nSeries(totals.series)}</li>
              {ready.sessions.length <= 3 && ready.sessions.flatMap(s => s.exercises).slice(0, 12).map((ex, i) => (
                <li key={i}>{ex.nome} — {describeSets(ex.sets)}</li>
              ))}
            </ul>
          </div>
        )}

        {result && (
          <div className="quick__preview" role="status">
            <div className="quick__preview-title">
              {result.plan
                ? (result.activated ? t('✅ Plano “{nome}” criado e ativado', { nome: result.plan }) : t('✅ Plano “{nome}” criado. Ative quando quiser em ⚙️ Editar treino.', { nome: result.plan }))
                : result.imported > 0 ? result.imported === 1 ? t('✅ 1 treino importado') : t('✅ {n} treinos importados', { n: result.imported }) : t('Nenhum treino novo importado')}
            </div>
            {result.plan ? null : <ul className="quick__changes">
              {result.skippedExisting > 0 && <li>{result.skippedExisting === 1 ? t('1 dia já tinha treino no app e foi mantido') : t('{n} dias já tinham treino no app e foram mantidos', { n: result.skippedExisting })}</li>}
              {result.skippedFuture > 0 && <li>{result.skippedFuture === 1 ? t('1 treino com data futura foi ignorado') : t('{n} treinos com data futura foram ignorados', { n: result.skippedFuture })}</li>}
            </ul>}
          </div>
        )}

        <div className="quick__actions">
          {result ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={onClose}>{t('Fechar')}</button>
          ) : planMode ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={handleCreatePlan} disabled={busy}>
              {saving ? t('Criando…') : t('Criar plano')}
            </button>
          ) : ready && (
            <button type="button" className="btn btn--primary btn--sm" onClick={handleImport} disabled={busy}>
              {saving ? t('Importando…') : t('Importar {n} treinos', { n: totals.treinos })}
            </button>
          )}
        </div>
      </div>
    </div>,
    getModalRoot()
  );
}

// "3 séries · 40 kg × 10" pra conferir o que a foto/PDF virou antes de gravar.
function describeSets(sets) {
  const s = sets[0];
  const what = s.reps ? `${s.carga ? `${decimal(s.carga)} kg × ` : ''}${s.reps}`
    : s.distanciaKm ? `${s.distanciaKm} km` : s.duracaoS ? `${s.duracaoS} s` : '';
  return `${nSeries(sets.length)}${what ? ` · ${what}` : ''}`;
}
