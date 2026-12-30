// Quem pode fazer o quê com a conta de outra pessoa pelo painel (admin-users).
// is_admin() sozinho não basta: ele vale para qualquer papel, até "Só leitura".

export type Refusal = { status: 400 | 403; error: string } | null;

export type UserActionContext = {
  action: string;
  callerId: string;
  targetId: string;
  targetIsAdmin: boolean;
  /** admin_can('users') de quem chamou */
  canUsers: boolean;
  /** admin_can('admins') de quem chamou (superadmin ou área extra) */
  canAdmins: boolean;
  /** código do autenticador confirmado há pouco */
  recentMfa: boolean;
  /** updateProfile que troca o e-mail de login */
  changesEmail: boolean;
};

// Contra a própria conta: trancaria o painel para quem está usando.
const NEVER_ON_SELF = ['ban', 'deactivate', 'deleteUser'];

// Contra outro admin, estas tiram o acesso ou permitem assumir a conta.
const TAKEOVER = ['ban', 'deactivate', 'deleteUser', 'resetPassword', 'confirmUser'];

// Permitem assumir a conta de qualquer pessoa (ou apagá-la): pedem o código
// recente seja qual for o alvo, assim como a troca do e-mail de login.
const ALWAYS_SENSITIVE = ['deleteUser', 'resetPassword', 'confirmUser'];

export const REAUTH_ERROR = 'reauth_required: confirme o código do autenticador e tente de novo';

export function refuseUserAction(c: UserActionContext): Refusal {
  if (!c.canUsers) return { status: 403, error: 'Seu perfil não tem a área Usuários.' };

  const self = c.targetId === c.callerId;
  if (self && NEVER_ON_SELF.includes(c.action)) {
    return { status: 400, error: 'Essa ação não pode ser feita na própria conta.' };
  }

  const otherAdmin = c.targetIsAdmin && !self;
  if (otherAdmin && !c.canAdmins) {
    return { status: 403, error: 'Só um superadmin pode mexer na conta de outro admin.' };
  }

  const sensitive = ALWAYS_SENSITIVE.includes(c.action)
    || (c.action === 'updateProfile' && c.changesEmail)
    || (otherAdmin && TAKEOVER.includes(c.action));
  if (sensitive && !c.recentMfa) return { status: 403, error: REAUTH_ERROR };

  return null;
}

/** Excluir a própria conta pelo app não pode deixar o painel sem superadmin. */
export function isLastSuperadmin(superadminIds: string[], userId: string): boolean {
  return superadminIds.includes(userId) && superadminIds.every((id) => id === userId);
}
