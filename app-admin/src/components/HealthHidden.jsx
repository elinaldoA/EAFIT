// Dados de saúde só aparecem para quem tem a área Usuários; o banco é quem
// barra (supabase/migrations/20270512010000_admin_health_access.sql). O aviso
// evita que a falta deles pareça "sem registros".
export default function HealthHidden() {
  return <p className="form-msg" role="note">Dados de saúde ocultos: seu perfil não tem a área “Usuários”.</p>;
}
