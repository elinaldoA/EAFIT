import { useAdminAccess } from '../context/useAdminAccess';
import { AREA_LABELS } from '../lib/adminAccess';

// Sem a área, a tela abre só para consulta: um aviso no topo e todos os
// botões e campos desabilitados (fieldset disabled). Só interface — quem barra
// a escrita de verdade é o banco.
// `quiet`: para um botão ou bloco pequeno dentro de uma tela que continua útil
// para consulta; só desabilita e explica na dica.
export default function RequireArea({ area, quiet = false, children }) {
  const { can } = useAdminAccess();
  if (can(area)) return children;
  if (quiet) {
    return (
      <fieldset disabled title={`Seu perfil não tem a área “${AREA_LABELS[area] || area}”.`} style={{ display: 'contents' }}>
        {children}
      </fieldset>
    );
  }
  return (
    <>
      <p className="form-msg" role="note">
        Somente leitura: seu perfil não tem a área “{AREA_LABELS[area] || area}”.
      </p>
      <fieldset disabled style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>{children}</fieldset>
    </>
  );
}
