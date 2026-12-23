import { useState } from 'react';
import { useConfirm } from '../context/confirmContext';
import { AREA_LABELS, EXTRA_AREAS, ROLE_AREAS, ROLE_LABELS, SCREENS, accessErrorMessage, saveAdmin } from '../lib/adminAccess';

// Sistema → Administradores → Permissões de uma pessoa (só superadmin edita).
export default function AdminAccessEditor({ admin, adminId, canEdit, onSaved }) {
  const [role, setRoleDraft] = useState(admin.role);
  const [extra, setExtra] = useState(admin.extraAreas);
  const [hidden, setHidden] = useState(admin.hiddenScreens);
  const confirm = useConfirm();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const fromRole = ROLE_AREAS[role] || [];
  const isSuper = role === 'superadmin';

  function toggle(list, setList, value) {
    setList(list.includes(value) ? list.filter(x => x !== value) : [...list, value]);
  }

  async function save() {
    if (!await confirm({
      title: 'Salvar permissões',
      message: `Mudar o acesso de ${admin.email} ao painel. Vale na próxima vez que a pessoa abrir ou recarregar o painel.`,
      confirmLabel: 'Salvar permissões', reauth: true,
    })) return;
    setBusy(true); setMsg('');
    try {
      await saveAdmin(admin.id, {
        role,
        extraAreas: extra.filter(a => EXTRA_AREAS.includes(a) && !fromRole.includes(a)),
        hiddenScreens: isSuper ? [] : hidden,
      }, adminId);
      setMsg('Permissões salvas.');
      onSaved();
    } catch (err) {
      setMsg(`Erro: ${accessErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <label className="field" style={{ maxWidth: 260 }}>
        <span className="field__label">Papel</span>
        <select className="input" value={role} disabled={!canEdit} onChange={e => setRoleDraft(e.target.value)} aria-label={`Papel de ${admin.email}`}>
          {Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>

      <fieldset className="field" disabled={!canEdit || isSuper}>
        <legend className="field__label">Pode alterar (escrita no banco)</legend>
        {EXTRA_AREAS.map(k => [k, AREA_LABELS[k]]).map(([k, l]) => (
          <label key={k} style={{ display: 'flex', gap: 8 }}>
            <input type="checkbox" aria-label={`Pode alterar: ${l}`} checked={fromRole.includes(k) || extra.includes(k)} disabled={fromRole.includes(k)} onChange={() => toggle(extra, setExtra, k)} />
            {l}{fromRole.includes(k) ? ' (pelo papel)' : ''}
          </label>
        ))}
        <span className="user-detail__meta">Ver dados vale para qualquer admin. Promover admins e mudar papéis é só do superadmin.</span>
      </fieldset>

      {!isSuper && (
        <fieldset className="field" disabled={!canEdit}>
          <legend className="field__label">Telas ocultas no menu ({hidden.length})</legend>
          <div className="access-grid">
            {SCREENS.map(s => (
              <div key={s.key}>
                <strong>{s.label}</strong>
                {s.tabs.map(t => (
                  <label key={t.to} style={{ display: 'flex', gap: 8 }}>
                    <input type="checkbox" checked={hidden.includes(t.to)} onChange={() => toggle(hidden, setHidden, t.to)} aria-label={`Ocultar ${s.label} / ${t.label}`} />
                    {t.label}
                  </label>
                ))}
              </div>
            ))}
          </div>
          <span className="user-detail__meta">Ocultar tira do menu e bloqueia a tela no painel; é organização da equipe, não proteção dos dados.</span>
        </fieldset>
      )}

      {canEdit && (
        <div className="actions-row">
          <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={save}>Salvar permissões</button>
          {msg && <span className={msg.startsWith('Erro') ? 'form-msg form-msg--error' : 'form-msg form-msg--ok'} role={msg.startsWith('Erro') ? 'alert' : 'status'}>{msg}</span>}
        </div>
      )}
    </div>
  );
}
