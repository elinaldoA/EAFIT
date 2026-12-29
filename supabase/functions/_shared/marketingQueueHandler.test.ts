// Fila de publicação do marketing: uma publicação que pode já ter saído não é
// repetida sozinha (as redes não desfazem post duplicado).
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { handlerTest, loadHandler, on, reply, runHandler } from './handlerHarness.ts';

const handler = await loadHandler(() => import('../marketing/index.ts'));

async function publish(target: { status: string; attempts: number; container_id?: string }) {
  let claimed = false;
  const r = await runHandler(handler, { job: 'publish' }, (c) => {
    if (c.path === '/rest/v1/rpc/marketing_claim_targets') {
      const rows = claimed ? [] : [{ id: 't1', post_id: 'p1', account_id: 'c1', container_id: null, ...target }];
      claimed = true;
      return reply(rows);
    }
    // Sem o post, quem passa da trava para aqui, antes de falar com a rede.
    if (c.path === '/rest/v1/marketing_posts') return reply({ message: 'sem post' }, 406);
    return reply([]);
  });
  assertEquals(r.status, 200);
  return {
    error: String(on(r.calls, 'PATCH', '/rest/v1/marketing_post_targets')[0].body?.error),
    triedToPublish: on(r.calls, 'GET', '/rest/v1/marketing_posts').length > 0,
  };
}

handlerTest('marketing: alvo que voltou pendente não é publicado de novo', async () => {
  const r = await publish({ status: 'pending', attempts: 2 });
  assertEquals(r.triedToPublish, false);
  assert(r.error.includes('pode já ter saído'));
});

handlerTest('marketing: primeira tentativa e mídia em processamento seguem normais', async () => {
  for (const target of [{ status: 'pending', attempts: 1 }, { status: 'processing', attempts: 5, container_id: 'x' }]) {
    assertEquals((await publish(target)).triedToPublish, true, target.status);
  }
});
