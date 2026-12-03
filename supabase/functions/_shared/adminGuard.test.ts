import { assertEquals } from 'jsr:@std/assert@1';
import { isLastSuperadmin, refuseUserAction, type UserActionContext } from './adminGuard.ts';

const base: UserActionContext = {
  action: 'ban', callerId: 'eu', targetId: 'aluno', targetIsAdmin: false,
  canUsers: true, canAdmins: false, recentMfa: false, changesEmail: false,
};
const status = (over: Partial<UserActionContext>) => refuseUserAction({ ...base, ...over })?.status ?? 200;

Deno.test('papel sem a área Usuários (ex.: só leitura) não faz nada', () => {
  for (const action of ['ban', 'unban', 'deactivate', 'reactivate', 'confirmUser', 'resetPassword', 'updateProfile', 'deleteUser']) {
    assertEquals(status({ action, canUsers: false, recentMfa: true }), 403, action);
  }
});

Deno.test('com a área, mexe em aluno; excluir ainda pede o código', () => {
  for (const action of ['ban', 'unban', 'deactivate', 'resetPassword', 'updateProfile']) {
    assertEquals(status({ action }), 200, action);
  }
  assertEquals(status({ action: 'deleteUser' }), 403);
  assertEquals(status({ action: 'deleteUser', recentMfa: true }), 200);
});

Deno.test('ninguém bane, desativa ou exclui a própria conta', () => {
  for (const action of ['ban', 'deactivate', 'deleteUser']) {
    assertEquals(status({ action, targetId: 'eu', targetIsAdmin: true, canAdmins: true, recentMfa: true }), 400, action);
  }
  assertEquals(status({ action: 'updateProfile', targetId: 'eu', targetIsAdmin: true, changesEmail: true }), 200);
});

Deno.test('conta de outro admin: só superadmin, com código nas ações que tomam a conta', () => {
  const admin = { targetIsAdmin: true };
  for (const action of ['ban', 'resetPassword', 'updateProfile', 'unban']) {
    assertEquals(status({ ...admin, action, recentMfa: true }), 403, action);
  }
  assertEquals(status({ ...admin, action: 'resetPassword', canAdmins: true }), 403);
  assertEquals(status({ ...admin, action: 'resetPassword', canAdmins: true, recentMfa: true }), 200);
  assertEquals(status({ ...admin, action: 'updateProfile', canAdmins: true }), 200);
  assertEquals(status({ ...admin, action: 'updateProfile', canAdmins: true, changesEmail: true }), 403);
});

Deno.test('último superadmin não sai', () => {
  assertEquals(isLastSuperadmin(['eu'], 'eu'), true);
  assertEquals(isLastSuperadmin(['eu', 'outro'], 'eu'), false);
  assertEquals(isLastSuperadmin(['outro'], 'eu'), false);
});
