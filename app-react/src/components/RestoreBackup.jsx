import { useRef, useState } from 'react';
import { parseBackup, summarizeBackup, restoreBackup, MAX_BACKUP_BYTES } from '../lib/backupRestore';
import { t } from '../lib/i18n';

const ERRORS = {
  empty: () => t('O arquivo está vazio.'),
  too_big: () => t('O arquivo é grande demais para restaurar.'),
  invalid: () => t('Esse arquivo não é um JSON válido.'),
  not_backup: () => t('Esse arquivo não parece um backup do app (use o "Backup completo (JSON)").'),
};

// Perfil → Exportar e backup → Restaurar: escolhe o arquivo, mostra o que tem nele e só restaura
// depois de confirmar. Não apaga nem troca o que já existe na conta.
export default function RestoreBackup({ userId, updateProfile, toast }) {
  const input = useRef(null);
  const [pending, setPending] = useState(null); // { backup, summary }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setError(''); setPending(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) { setError(ERRORS.too_big()); return; }
    const parsed = parseBackup(await file.text());
    if (parsed.error) { setError(ERRORS[parsed.error]()); return; }
    setPending({ backup: parsed.backup, summary: summarizeBackup(parsed.backup) });
  }

  async function handleConfirm() {
    setBusy(true);
    try {
      const { restored, failed } = await restoreBackup(userId, pending.backup, { updateProfile });
      const total = Object.values(restored).reduce((s, n) => s + n, 0);
      toast(failed.length ? t('⚠️ Restaurado em parte: {n} itens (falhou: {list})', { n: total, list: failed.join(', ') }) : t('✅ Backup restaurado: {n} itens', { n: total }));
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  const s = pending?.summary;
  return (
    <div className="restore-backup">
      <input ref={input} type="file" accept="application/json,.json" hidden onChange={handleFile} aria-label={t('Arquivo de backup')} />
      <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={() => input.current?.click()}>{t('♻️ Restaurar um backup (JSON)')}</button>
      {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
      {s && (
        <div className="profile-field">
          <p className="profile-field__hint m-0">
            {t('Backup de {date}: {w} treinos, {wt} pesos, {wa} dias de água, {p} dias de proteína, {e} alimentos, {m} medidas e {c} check-ins{prof}.', {
              date: s.exportedAt, w: s.workouts, wt: s.weights, wa: s.water, p: s.protein, e: s.entries, m: s.measurements, c: s.checkins,
              prof: s.profile ? t(' e as preferências do perfil') : '',
            })}
          </p>
          <p className="profile-field__hint m-0">{t('Só entra o que ainda não existe na conta: dias que você já tem são mantidos. Planos de treino, fotos, corridas, caminhadas e amigos não são restaurados.')}</p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleConfirm}>{busy ? t('Restaurando…') : t('Restaurar agora')}</button>
            <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={() => setPending(null)}>{t('Cancelar')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
