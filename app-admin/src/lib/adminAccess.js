import { db } from './supabase';
import { NAV_GROUPS } from '../components/Layout/nav';

// Permissões por admin (Sistema → Administradores). SQL em
// supabase/migrations/20261128210000_admin_access.sql: papel + áreas extras
// (escrita, vale no banco) + telas ocultas (só menu; não vale para superadmin).

export const ROLE_LABELS = {
  superadmin: 'Superadmin (tudo)',
  suporte: 'Suporte',
  conteudo: 'Conteúdo',
  leitura: 'Só leitura',
};

export const AREA_LABELS = {
  users: 'Usuários (editar, banir, personais, comissões)',
  notifications: 'Notificações (enviar e agendar)',
  segments: 'Segmentos',
  content: 'Conteúdo (exercícios, desafios, ligas, landing)',
  settings: 'Configurações do app',
  marketing: 'Marketing (redes sociais: publicar e responder)',
  admins: 'Sistema (administradores, termos e limpeza de dados)',
};

export const ROLE_AREAS = {
  superadmin: Object.keys(AREA_LABELS),
  suporte: ['users', 'notifications', 'segments'],
  conteudo: ['content', 'settings'],
  leitura: [],
};

// Telas que podem ser ocultadas: todas as do menu, menos o Dashboard e a de
// administradores (para ninguém ficar sem como desfazer).
export const SCREENS = NAV_GROUPS.flatMap(g => g.sections.map(s => ({
  key: s.key, label: s.label,
  tabs: s.tabs.filter(t => t.to !== '/' && t.to !== '/admins'),
}))).filter(s => s.tabs.length);

function matches(to, pathname) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function isHidden(hidden, pathname) {
  return (hidden || []).some(to => to !== '/' && matches(to, pathname));
}

// Navegação sem as telas ocultas (seção some quando todas as abas somem).
export function visibleNav(groups, hidden) {
  if (!hidden?.length) return groups;
  return groups
    .map(g => ({
      ...g,
      sections: g.sections
        .map(s => ({ ...s, tabs: s.tabs.filter(t => !isHidden(hidden, t.to)) }))
        .filter(s => s.tabs.length),
    }))
    .filter(g => g.sections.length);
}

export function effectiveAreas(role, extra) {
  return [...new Set([...(ROLE_AREAS[role] || []), ...(extra || [])])];
}

export async function fetchMyAccess() {
  const { data, error } = await db.rpc('my_admin_access');
  if (error) throw error;
  return {
    role: data?.role || 'leitura',
    extraAreas: data?.extra_areas || [],
    hiddenScreens: data?.hidden_screens || [],
  };
}

export async function fetchAccessList() {
  const { data, error } = await db.rpc('admin_list_access');
  if (error) throw error;
  return (data || []).map(r => ({
    id: r.aa_user, email: r.aa_email, role: r.aa_role, extraAreas: r.aa_extra || [], hiddenScreens: r.aa_hidden || [], updatedAt: r.aa_updated,
  }));
}

// Áreas extras que a constraint de admin_access aceita (marketing é área extra
// concedível; admins só vem pelo papel superadmin).
export const EXTRA_AREAS = ['users', 'notifications', 'segments', 'content', 'settings', 'marketing'];

const ERROR_MESSAGES = {
  invalid_area: 'Área de permissão inválida.',
  invalid_role: 'Papel inválido.',
  invalid_screen: 'Tela inválida na lista de telas ocultas.',
  too_many_hidden_screens: 'Telas ocultas demais.',
  target_not_admin: 'Essa pessoa não é administradora.',
  last_superadmin: 'Precisa existir ao menos um superadmin. Promova outra pessoa antes de rebaixar esta.',
  reauth_required: 'Confirme o código do autenticador e tente de novo.',
  not_authorized: 'Só um superadmin pode fazer essa alteração.',
};

// Traduz o erro das RPCs (o código vem no começo da mensagem) para português.
export function accessErrorMessage(err) {
  const raw = String(err?.message || '');
  const code = Object.keys(ERROR_MESSAGES).find(c => raw.startsWith(c) || raw.includes(`${c}:`) || raw === c);
  return code ? ERROR_MESSAGES[code] : (raw || 'Não foi possível salvar.');
}

async function call(fn, args) {
  const { error } = await db.rpc(fn, args);
  if (error) throw new Error(accessErrorMessage(error));
}

// As RPCs conferem superadmin e código recente do autenticador, não deixam
// rebaixar o último superadmin e gravam a auditoria na mesma transação
// (supabase/migrations/20270419010000_admin_access_rpcs.sql). O adminId vem do
// token no servidor; o parâmetro fica só por compatibilidade com quem chama.
export function setRole(userId, role, _adminId) {
  return call('admin_set_role', { p_target: userId, p_role: role });
}

export function saveAccess(userId, { extraAreas, hiddenScreens }, _adminId) {
  return call('admin_save_access', {
    p_target: userId, p_extra_areas: extraAreas || [], p_hidden_screens: hiddenScreens || [],
  });
}

// Papel + áreas + telas numa transação só.
export function saveAdmin(userId, { role, extraAreas, hiddenScreens }, _adminId) {
  return call('admin_save_admin', {
    p_target: userId, p_role: role, p_extra_areas: extraAreas || [], p_hidden_screens: hiddenScreens || [],
  });
}
