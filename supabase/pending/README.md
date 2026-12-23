# supabase/pending

Migrations prontas, mas **fora da fila de aplicação**. O CI (`supabase db push`) só lê
`supabase/migrations/`; esta pasta **não é aplicada** por ele nem por nenhum workflow.

## admin_direct_writes_lockdown.sql

Fecha as escritas diretas do painel (policies, privilégios e `profiles`/`admin_access`).
O painel antigo ainda escreve direto e quebraria se isto fosse aplicado antes da hora.

Ordem segura:

1. Aplicar só a migration `20270420010000_admin_audit_via_rpc.sql` (cria as RPCs; não quebra o painel antigo). A `20270419010000` também precisa estar aplicada.
2. Publicar o painel novo (que chama as RPCs `admin_*`).
3. Confirmar no ar que o painel novo está servindo e funcionando.
4. Devolver o arquivo para `supabase/migrations/` com timestamp **novo e maior** que o da última migration aplicada (ex.: `2027MMDDhhmmss_admin_direct_writes_lockdown.sql`) e aplicar.
