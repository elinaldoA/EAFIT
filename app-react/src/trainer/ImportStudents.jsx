import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../context/useToast';
import { useConnection } from '../hooks/useConnection';
import { t, lang } from '../lib/i18n';
import {
  readImportFile, downloadTemplate, downloadProblems, previewImport, confirmImport, cancelInvites,
  fetchImportLimits, fetchImportInvites, friendlyImportError, importFileError, statusLabel,
  inviteStatusLabel, OPEN_STATUSES, MAX_ROWS,
} from '../lib/trainerImport';

const nConvites = n => (n === 1 ? t('1 convite') : t('{n} convites', { n }));
const dateLabel = iso => (iso ? new Date(iso).toLocaleDateString(lang === 'en' ? 'en-US' : 'pt-BR', { day: '2-digit', month: '2-digit' }) : '');

// Importação de alunos por planilha CSV: arquivo -> pré-visualização -> aviso e
// aceite do personal -> confirmação -> lista de convites. Gera convites por
// e-mail; ninguém vira aluno sem autorizar o vínculo no app.
export default function ImportStudents({ onBack }) {
  const toast = useToast();
  const { online } = useConnection();
  const fileRef = useRef(null);
  const [limits, setLimits] = useState(null);
  const [parsed, setParsed] = useState(null); // { rows, ignoredColumns }
  const [preview, setPreview] = useState(null);
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [emailLang, setEmailLang] = useState(lang === 'en' ? 'en' : 'pt');
  const [result, setResult] = useState(null);
  const [invites, setInvites] = useState(null);
  const [cancelling, setCancelling] = useState('');

  const loadInvites = useCallback(async () => {
    try {
      setInvites(await fetchImportInvites());
    } catch (err) {
      setInvites([]);
      setError(friendlyImportError(err));
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchImportLimits().then(l => { if (active) setLimits(l); }).catch(err => { if (active) setError(friendlyImportError(err)); });
    loadInvites();
    return () => { active = false; };
  }, [loadInvites]);

  function reset() {
    setParsed(null); setPreview(null); setFileError(''); setError(''); setAccepted(false); setResult(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(''); setError(''); setPreview(null); setParsed(null); setResult(null);
    const out = await readImportFile(file);
    if (out.error) { setFileError(importFileError(out.error, out.count)); return; }
    setParsed(out);
    if (!online) { setError(friendlyImportError()); return; }
    setBusy(true);
    try {
      const pv = await previewImport(out.rows);
      setPreview(pv);
      if (pv?.limits) setLimits(pv.limits);
    } catch (err) {
      setError(friendlyImportError(err));
    }
    setBusy(false);
  }

  async function handleConfirm() {
    if (!online) { setError(friendlyImportError()); return; }
    setBusy(true); setError('');
    try {
      const out = await confirmImport(parsed.rows, limits?.consent_version || preview?.limits?.consent_version, emailLang);
      setResult(out);
      setPreview(null); setParsed(null); setAccepted(false);
      if (fileRef.current) fileRef.current.value = '';
      fetchImportLimits().then(setLimits).catch(() => { /* a tela segue sem o saldo novo */ });
      loadInvites();
    } catch (err) {
      setError(friendlyImportError(err));
    }
    setBusy(false);
  }

  async function handleCancel(id) {
    if (!online) { setError(friendlyImportError()); return; }
    setCancelling(id); setError('');
    try {
      await cancelInvites([id]);
      toast(t('Convite cancelado'));
      await loadInvites();
    } catch (err) {
      setError(friendlyImportError(err));
    }
    setCancelling('');
  }

  const summary = preview?.summary || {};
  const okCount = summary.ok || 0;
  const overLimit = summary.over_limit || 0;
  const remaining = preview?.limits?.remaining ?? limits?.remaining;
  const byLine = new Map((parsed?.rows || []).map(r => [r.line, r]));
  const previewRows = [...(preview?.rows || [])].sort((a, b) => (a.status === 'ok') - (b.status === 'ok'));
  const problems = (preview?.rows || []).filter(r => r.status !== 'ok');
  const canConfirm = online && !busy && accepted && okCount > 0 && overLimit === 0;

  return (
    <section className="page active trainer-page import">
      <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={onBack}>{t('‹ Voltar aos alunos')}</button>

      <div className="dash-card import__card">
        <h2 className="import__title">{t('Importar alunos por planilha')}</h2>
        <p className="profile-field__hint">
          {t('Envie um arquivo CSV com nome e e-mail. O EAFIT manda um convite por e-mail, e a pessoa só vira sua aluna se aceitar o vínculo no app. Até {n} linhas por arquivo.', { n: limits?.max_rows || MAX_ROWS })}
        </p>
        {remaining !== undefined && remaining !== null && (
          <p className="profile-field__hint">{t('Você ainda pode convidar {n} hoje.', { n: remaining })}</p>
        )}
        {!online && <p className="profile-field__hint text-error" role="status">{t('Sem internet. A importação precisa de conexão.')}</p>}

        {!result && (
          <>
            <div className="import__actions">
              <label className="btn btn--primary btn--sm import__file">
                {parsed ? t('Escolher outro arquivo') : t('Escolher arquivo CSV')}
                <input
                  ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="import__input"
                  aria-label={t('Arquivo CSV de alunos')} onChange={handleFile} disabled={busy}
                />
              </label>
              <button type="button" className="btn btn--ghost btn--sm" onClick={downloadTemplate}>{t('Baixar modelo')}</button>
            </div>
            <p className="profile-field__hint">{t('A primeira linha deve ter os títulos Nome e E-mail, separados por ponto e vírgula ou vírgula. Outras colunas são ignoradas.')}</p>
          </>
        )}

        {fileError && <p className="profile-field__hint text-error" role="alert">{fileError}</p>}
        {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
        {parsed?.ignoredColumns?.length > 0 && (
          <p className="profile-field__hint" role="status">
            {t('Colunas ignoradas: {cols}. Só nome e e-mail são usados.', { cols: parsed.ignoredColumns.join(', ') })}
          </p>
        )}
        {busy && !result && <p className="profile-field__hint" role="status">{t('Verificando…')}</p>}
      </div>

      {preview && (
        <div className="dash-card import__card">
          <h3 className="import__title">{t('Pré-visualização')}</h3>
          <p className="import__summary" role="status">
            {t('{ok} de {total} prontos para convidar', { ok: okCount, total: preview.rows.length })}
          </p>
          {problems.length > 0 && (
            <>
              <p className="profile-field__hint">{t('As linhas com problema não serão enviadas. Corrija a planilha e escolha o arquivo de novo, se quiser incluí-las.')}</p>
              <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => downloadProblems(preview.rows.map(r => ({ ...r, name: r.name || byLine.get(r.line)?.name || '', email: r.email || byLine.get(r.line)?.email || '' })))}>
                {t('Baixar linhas com problema')}
              </button>
            </>
          )}
          {overLimit > 0 && (
            <p className="profile-field__hint text-error" role="alert">
              {t('São mais convites do que o limite de hoje. Tire {n} linhas do arquivo ou envie o restante outro dia.', { n: overLimit })}
            </p>
          )}
          <ul className="import__rows" aria-label={t('Linhas do arquivo')}>
            {previewRows.map(r => {
              const local = byLine.get(r.line);
              return (
                <li key={r.line} className="import__row">
                  <span className="import__who">
                    <strong>{r.name || local?.name || t('Sem nome')}</strong>
                    <span className="import__email">{t('Linha {n}', { n: r.line })} · {r.email || local?.email || t('sem e-mail')}</span>
                  </span>
                  <span className={`client-badge ${r.status === 'ok' ? 'client-badge--ok' : 'client-badge--atencao'}`}>{statusLabel(r.status)}</span>
                </li>
              );
            })}
          </ul>

          <div className="import__consent">
            <h3 className="import__title">{t('Antes de enviar')}</h3>
            <ul className="import__terms">
              <li>{t('Você é o responsável pelos dados das pessoas desta lista.')}</li>
              <li>{t('Importe só quem você conhece e que espera ouvir de você.')}</li>
              <li>{t('Ninguém vira seu aluno sem aceitar o vínculo no app. Quem não aceitar não recebe mais nada, e o convite vence em {n} dias.', { n: limits?.expires_days || 30 })}</li>
              <li>{t('Qualquer pessoa pode pedir para não receber. Se várias disserem que não conhecem você, as suas importações são bloqueadas.')}</li>
              <li>{t('Os e-mails saem aos poucos, em horário comercial, então podem levar até alguns dias.')}</li>
            </ul>
            <label className="health-form__consent import__check">
              <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
              <span>{t('Li e aceito: conheço as pessoas desta lista e sou responsável por convidá-las.')}</span>
            </label>
            <fieldset className="import__lang">
              <legend className="profile-field__label">{t('Idioma do e-mail')}</legend>
              {[['pt', t('Português')], ['en', t('Inglês')]].map(([code, label]) => (
                <label key={code} className="import__lang-opt">
                  <input type="radio" name="import-lang" value={code} checked={emailLang === code} onChange={() => setEmailLang(code)} />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <button type="button" className="btn btn--primary btn--full" disabled={!canConfirm} onClick={handleConfirm}>
              {busy ? t('Enviando…') : t('Confirmar e enviar {n}', { n: nConvites(okCount) })}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={reset} disabled={busy}>{t('Cancelar importação')}</button>
          </div>
        </div>
      )}

      {result && (
        <div className="dash-card import__card" role="status">
          <h3 className="import__title">{t('Importação confirmada')}</h3>
          <p className="import__summary">{result.queued === 1 ? t('1 convite entrou na fila de envio.') : t('{n} convites entraram na fila de envio.', { n: result.queued })}</p>
          {result.not_sent > 0 && (
            <p className="profile-field__hint">
              {result.not_sent === 1 ? t('1 pessoa não recebeu convite por regras de privacidade ou por já ter vínculo.') : t('{n} pessoas não receberam convite por regras de privacidade ou por já terem vínculo.', { n: result.not_sent })}
            </p>
          )}
          <p className="profile-field__hint">{t('Acompanhe o andamento na lista abaixo.')}</p>
          <button type="button" className="btn btn--outline btn--sm" style={{ alignSelf: 'flex-start' }} onClick={reset}>{t('Importar outro arquivo')}</button>
        </div>
      )}

      <div className="dash-card import__card">
        <h3 className="import__title">{t('Convites enviados')}</h3>
        {!invites && <p className="profile-field__hint">{t('Carregando…')}</p>}
        {invites && invites.length === 0 && <p className="dash-empty">{t('Nenhum convite por planilha ainda.')}</p>}
        {invites && invites.length > 0 && (
          <ul className="import__rows" aria-label={t('Convites enviados')}>
            {invites.map(iv => (
              <li key={iv.id} className="import__row">
                <span className="import__who">
                  <strong>{iv.name || iv.hint}</strong>
                  <span className="import__email">
                    {iv.name ? `${iv.hint} · ` : ''}{iv.sent ? t('enviado em {d}', { d: dateLabel(iv.sent) }) : t('criado em {d}', { d: dateLabel(iv.created) })}
                  </span>
                </span>
                <span className="import__side">
                  <span className={`client-badge ${iv.status === 'accepted' ? 'client-badge--ok' : 'client-badge--novo'}`}>{inviteStatusLabel(iv.status)}</span>
                  {OPEN_STATUSES.includes(iv.status) && (
                    <button
                      type="button" className="btn btn--ghost btn--sm" disabled={!!cancelling || !online}
                      aria-label={t('Cancelar convite de {nome}', { nome: iv.name || iv.hint })}
                      onClick={() => handleCancel(iv.id)}
                    >{cancelling === iv.id ? t('Cancelando…') : t('Cancelar')}</button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
