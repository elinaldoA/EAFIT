import { useAdminAccess } from '../context/useAdminAccess';
import { AREA_LABELS } from '../lib/adminAccess';

// Sem a área, a tela abre só para consulta: um aviso no topo e todos os
// botões e campos desabilitados (fieldset disabled). Só interface — quem barra
// a escrita de verdade é o banco.
// `quiet`: para um botão ou bloco pequeno dentro de uma tela que continua útil
// para consulta; só desabilita e explica na dica.
export default function RequireArea({ area, quiet = false, children }) {
  const { can } = useAdminAccess();
  const areas = [].concat(area); // lista = basta ter uma delas
  if (areas.some(a => can(a))) return children;
  const needed = areas.map(a => `“${AREA_LABELS[a] || a}”`).join(' ou ');
  if (quiet) {
    return (
      <fieldset disabled title={`Seu perfil não tem a área ${needed}.`} style={{ display: 'contents' }}>
        {children}
      </fieldset>
    );
  }
  return (
    <>
      <p className="form-msg" role="note">
        Somente leitura: seu perfil não tem a área {needed}.
      </p>
      <fieldset disabled style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>{children}</fieldset>
    </>
  );
}
