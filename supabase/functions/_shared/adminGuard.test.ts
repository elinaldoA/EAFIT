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

Deno.test('com a área, mexe em aluno; o que toma a conta pede o código', () => {
  for (const action of ['ban', 'unban', 'deactivate', 'updateProfile']) {
    assertEquals(status({ action }), 200, action);
  }
  for (const action of ['deleteUser', 'resetPassword', 'confirmUser']) {
    assertEquals(status({ action }), 403, action);
    assertEquals(status({ action, recentMfa: true }), 200, action);
  }
  assertEquals(status({ action: 'updateProfile', changesEmail: true }), 403);
  assertEquals(status({ action: 'updateProfile', changesEmail: true, recentMfa: true }), 200);
});

Deno.test('ninguém bane, desativa ou exclui a própria conta', () => {
  for (const action of ['ban', 'deactivate', 'deleteUser']) {
    assertEquals(status({ action, targetId: 'eu', targetIsAdmin: true, canAdmins: true, recentMfa: true }), 400, action);
  }
  const self = { action: 'updateProfile', targetId: 'eu', targetIsAdmin: true, changesEmail: true };
  assertEquals(status(self), 403);
  assertEquals(status({ ...self, recentMfa: true }), 200);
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
