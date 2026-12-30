# EAFIT — App de Treino

PWA (Progressive Web App) para acompanhamento de treino, hidratação e evolução física, com sincronização em nuvem e uso offline.

🔗 **App em produção:** https://eafit.com.br/app/
📣 **Site:** https://eafit.com.br/ (home, Recursos, Como funciona, Para personais, Influenciadores, Biblioteca de exercícios, Ajuda, Sobre, Segurança e privacidade e Novidades)

<img src="app-react/public/landing/img/app-treino.webp" alt="Tela de Treino do EAFIT" width="240" /> <img src="app-react/public/landing/img/app-agua.webp" alt="Tela de Água do EAFIT" width="240" />

## Funcionalidades

- **Treino semanal** — plano de treino dividido por dia da semana, com séries, repetições, técnica e tempo de descanso por exercício. Marque séries concluídas e registre a carga usada em cada uma. **Assistente do dia** (`lib/trainingCoach.js`, `components/TrainingCoach.jsx`), no cartão "Treino de hoje", a partir das séries das últimas 8 semanas numa consulta só: exercícios prontos para subir carga (bateram o topo das reps) e travados há 3 treinos (com carga para recomeçar), versão de 30 min quando o check-in vem com energia e sono baixos (e nada de subir carga com sono ruim), aviso de músculo que levou 4+ séries ontem, recuperar o treino perdido da semana em dia livre (dias perdidos tracejados na faixa da semana), músculos com pouco volume e semana leve depois de 5 semanas puxadas seguidas (semana vazia ou abaixo de 70% do volume típico zera a conta). O cartão da semana mostra o volume até hoje contra o mesmo ponto da semana passada.
- **Bi-set, tri-set e circuito** — no editor do plano (do aluno e do personal), exercícios seguidos com a mesma letra de grupo (A a F) viram bi-set (2), tri-set (3) ou circuito (4+): faz-se uma série de cada em sequência, e o descanso (o do último exercício do grupo) só entra ao fechar a volta. No modo ao vivo o app troca sozinho para o próximo da volta e volta ao primeiro depois do descanso. Lógica em `app-react/src/lib/supersets.js`; coluna `plan_exercises.grupo`.
- **Séries de aquecimento** — de 0 a 3 por exercício (`plan_exercises.aquecimento`; vazio = automático, 2 no primeiro exercício do dia), com carga em % da de trabalho (a da Série 1 ou a sugerida), arredondada em 2,5 kg. O check fica só no aparelho e não entra em `exercise_sets`, no volume nem nos recordes (`lib/warmup.js`).
- **Mais controle no treino** — **Trocar só hoje** (`lib/daySwap.js`: no "Trocar exercício", "Só hoje" não muda o plano e amanhã o original volta; "No plano" é a troca de sempre; flag `trocar_hoje`). **Carga automática** (Perfil → Ajustes do treino): a Série 1 já vem com a sugestão do app, uma vez por exercício por dia, nunca em semana leve (`lib/autoSuggest.js`). **Unidade kg/lb** (`lib/units.js`, `user_metadata.weightUnit`): vale nas séries, sugestões e no resumo; o banco guarda sempre kg e o histórico e os gráficos seguem em kg. **Peso corporal e assistido** (`lib/bodyweight.js`): em barra fixa, paralelas, flexão etc. o campo é a carga extra (`+10`) ou a ajuda da máquina (`-20`), e pode ficar vazio. **Carga de treino** (`lib/trainingLoad.js`): séries da semana ponderadas pelo RIR contra a média das 4 semanas anteriores, no cartão da semana, com aviso no assistente quando há salto brusco. **Semana leve pelo check-in** (`lib/readiness.js`): energia e sono baixos em 3+ dos últimos 5 dias sugerem reduzir as séries a ~60% até o fim da semana (a pessoa aceita ou desfaz). **"🔊 Ouvir"** no assistente do dia lê a frase com a voz do treinador, mesmo fora do modo ao vivo. **Plano no calendário** (`lib/planCalendar.js`): `.ics` com um evento semanal por dia de treino. **Compartilhar plano** (`lib/planShare.js`): texto de ficha com séries, reps, descanso e técnica; quem recebe cola em "Importar treinos → Colar texto". **Corrigir treino passado** (`lib/sessionEdit.js`): Histórico → detalhe → "✏️ Corrigir este treino" ajusta carga, reps e conclusão de dias anteriores a hoje (cardio e séries por tempo ficam como estão). **Frequência cardíaca** no resumo do treino (app Android com Health Connect; lida no aparelho, não é guardada nem enviada).
- **Nutrição, mais controle** — **Registrar um dia anterior** (`lib/pastDay.js`, `components/PastDayLog.jsx`): diário por refeição de ontem até 30 dias atrás, com busca e texto livre; os totais do dia sobem e descem junto (sem rede, vão para a fila). **Minhas refeições** (`lib/savedMeals.js`): combos nomeados salvos na conta (até 12) que entram no diário com um toque. **Metas próprias** (`nutritionGoalOverride` na conta, `lib/nutritionGoals.js`): calorias, proteína, carboidratos e gorduras no lugar da fórmula, campo a campo; o lembrete de proteína do servidor (`nutritionReminders.ts`) usa a mesma meta. **Treino na meta do dia**: ao finalizar o treino, metade das calorias queimadas (até 600) soma à meta de calorias e carboidratos de hoje (só no dia; a semana e o gasto real comparam com a meta de base). **Restrições alimentares** (`lib/dietRestrictions.js`: vegetariano, vegano, sem lactose, sem glúten): filtram as refeições sugeridas e os alimentos que fecham a proteína, por palavras do nome (não substitui ler o rótulo). **Lista de compras** da dieta importada, para 1 a 14 dias, copiada ou compartilhada como texto. **Diário alimentar em CSV** (Perfil → Exportar). Bebidas alcoólicas (vinho, caipirinha, destilados) e medidas em taça, dose e garrafa. Nada disso usa tabela ou RPC nova.
- **Personal vê a alimentação do aluno** (`supabase/migrations/20270312010000_trainer_client_nutrition.sql`, `lib/trainerNutrition.js`, `trainer/ClientNutrition.jsx`): autorização à parte, desligada por padrão, que só o aluno liga em Perfil → Meu personal (como as fotos) e que volta a desligar ao encerrar ou refazer o vínculo. A ficha mostra metas, restrições, totais e % da meta dos últimos 14 dias e os alimentos dos últimos 3 dias, via RPC `trainer_client_nutrition` (security definer, confere vínculo ativo e autorização).
- **Minerais e vitaminas (TACO)** (`data/tacoMicros.js`, `lib/micronutrients.js`, `components/MicroCard.jsx`, migration `20270312020000_nutrition_entries_micros.sql`): cálcio, ferro, magnésio, potássio, zinco, fósforo, vitamina C e vitamina A dos alimentos da tabela TACO (4ª ed., NEPA/UNICAMP; conferidos contra as calorias e macros já do app), guardados em `nutrition_entries.micros` na quantidade registrada. Card "Minerais e vitaminas de hoje" com % da referência diária (RDA) por sexo e idade e aviso do que ficou sem dado; colunas novas no CSV do diário.
- **Hidratação, Histórico e Início, mais controle** — **Água**: meta do dia sobe 500 ml depois de um treino finalizado (`lib/waterPlus.js`; ligado por padrão, desliga em Ajustes), volume livre de 50 a 3000 ml, garrafa própria (`waterBottleMl` na conta), bebidas (água, coco, isotônico, chá, café; chá e café somam cafeína, aviso acima de 400 mg, contador só neste aparelho), registrar o total de um dos 13 dias anteriores (sem rede vai para a fila) e lembretes com janela de horário e "só se estiver atrás do ritmo" (`_shared/waterReminders.ts` no servidor, `waterPlus.js` no app e no navegador; no app Android vale só a janela; um teste confere que os dois decidem igual). **Histórico**: busca por exercício (melhor série de cada dia, abre o treino no calendário), visão do ano (treinos por mês) e variação % contra o mês anterior nos totais. **Início**: cartão "Hoje" com água, proteína e treino (`components/DayGlance.jsx`, valores deste aparelho). Nada disso usa migration.
- **Conta e Amigos, mais controle** — **Não perturbe** (`quietFrom`/`quietTo` na conta; `lib/quietHours.js` e `_shared/quietHours.ts`, com teste de paridade): lembretes e incentivos automáticos não saem na faixa escolhida, no servidor (`send-reminders`, `send-engagement`), no navegador e na água do Android; mensagens do personal continuam. **Restaurar backup** (`lib/backupRestore.js`, `components/RestoreBackup.jsx`): traz de volta preferências, treinos e séries, peso, água, proteína, diário alimentar, medidas e check-ins sem apagar nem sobrescrever o que a conta já tem. **Sair de todos os aparelhos** (logout global). **Amigos**: ranking por período (semana ou mês) e métrica (dias, volume, sequência) e escolha do que aparece no feed (treinos e sequência, recordes; `friendShare`). **Desafios** com métrica (dias, volume ou maior sequência) e meta do grupo opcional. Os rankings novos, as métricas e a meta do grupo dependem da migration `20270313010000_social_challenge_metrics.sql`; sem ela o app segue com o que já havia.
- **Acompanhar ao vivo** (EAFIT Run, `modules/corrida/liveShare.js`): durante a corrida com GPS, a pessoa gera um link (`/app/vivo.html#código`, página sem login em `src/vivo/`) que mostra posição real, distância e tempo, com avisos de parado (5 min) e sem sinal (3 min). A posição e o trajeto são apagados quando a corrida termina. Migration `20270322010000_run_live_share.sql` (aplicada em produção em 02/12/2026).
- **Nível de força** (Evolução → Recordes, `lib/strengthLevel.js`): 1RM estimado ÷ peso corporal em agachamento livre, supino reto com barra e terra, por sexo, com séries de até 10 reps dos últimos 6 meses. Faixas calculadas da base de domínio público do OpenPowerlifting (testados, sem equipamento, 18–39 anos): Intermediário = percentil 5 dos atletas, Avançado = 50, Elite = 95, Básico = 75% do percentil 5. Sem migration.
- **Corrida, mais leitura** — **Seus ritmos de treino** (`trainingPaces` em `runReadings.js`): todas as faixas (leve, longão, ritmo, intervalado) a partir do 5K previsto, na aba Você, e como atalhos no treino guiado. **Comparar duas corridas** (`RunCompare.jsx`, `runComparison.js`): distância, tempo, ritmo, FC e subida lado a lado e, com GPS nas duas, km a km. **Metas da semana em minutos e em número de corridas** (`runWeeklyMin`, `runWeeklyRuns` na conta). O cache de mapa offline já existia (`sw.js`, `run-map-tiles`). Sem migration.
- **Cutucar amigo e pausar em vez de excluir** — **Cutucar** na lista de amigos (`nudge_friend`, tabela `friend_nudges`; push pela edge function `friend-nudge-push`, respeitando o horário silencioso): 1 por amigo e 5 por dia, e não cutuca quem já treinou, está em pausa ou desligou (`friendNudges`). Ao excluir a conta, o app oferece **pausar 30 ou 60 dias** (o modo pausa de `lib/pause.js`). Migration `20270314010000_friend_nudges.sql` (aplicada em produção; função `friend-nudge-push` ativa).
- **Modo Personal** (`app-react/src/trainer/`, abas Painel, Alunos, Modelos, Turma e Conta) — fila "Precisam de você" (dor, resposta sem ler, aluno sumido, plano vencendo, cobrança em atraso, **mensalidade acabando**), ficha do aluno em abas, montagem e renovação de planos, recados e agenda, cobranças manuais e desafios da turma. Ferramentas em `lib/trainerTools.js`: **aula toda semana** (marca N aulas de uma vez, 1 aviso só), **renovar vários planos de uma vez** (com desfazer de 6 s), **renovar mensalidade** (preenche a próxima cobrança), **receita por mês** (recebido, previsto e atraso), **CSV** da carteira e das cobranças (`;` + BOM, para o Excel em português) e **agenda em .ics**. **Cartaz com QR** do link de convite (`lib/trainerPoster.js`, PNG). **Ficha de treino em PDF** (`lib/planSheetPdf.js`), para o personal (aba Plano do aluno) e para o próprio aluno (editor de plano). **Comentar um exercício** do aluno na aba Treinos da ficha, como recado com o contexto. Nada disso usa tabela ou RPC nova.
- **Modo treino ao vivo** — tela cheia com um exercício por vez: séries com campos grandes, descanso embutido (com +15s/pular e alarme), progresso do treino, tela sempre acesa (Wake Lock) e navegação entre exercícios. Abre pelo "⚡ Começar treino", o mesmo botão no card "Treino de hoje" e no de cada dia (que já liga o cronômetro); quem prefere marcar as séries na lista começa pelo link "Começar sem o modo treino" do card do dia.
- **Histórico** — calendário mensal dos treinos (concluídos e incompletos), resumo do mês (treinos, tempo, séries, volume) e o detalhe de cada sessão com a comparação de cada exercício contra a última vez que ele foi feito.
- **Demonstração de execução** — botão "▶ Ver execução" na lista de exercícios e no modo ao vivo. 152 exercícios têm vídeo curto real (≈7s, sem áudio, com opção de câmera lenta) do [wger](https://wger.de) (CC BY-SA 4.0, autor Goulart), do Wikimedia Commons (CC BY/CC BY-SA ou domínio público) e do Pixabay (Pixabay Content License), com o crédito de cada um em `exerciseVideos.js`, em `app-react/public/videos/` (mapeamento em `app-react/src/data/exerciseVideos.js`); os demais alternam dois quadros do movimento. Os exercícios sem equivalente seguro não mostram o botão. Imagens do [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) (domínio público), em `app-react/public/exercicios/`, fora do precache e guardadas em cache após a primeira visualização. Mapeamento em `app-react/src/data/exerciseMedia.js`. O admin pode enviar GIF, imagem ou vídeo próprio (até 15MB) por exercício em **Painel admin → Demonstrações**; a mídia própria substitui a padrão no app, e o filtro "Sem vídeo" lista o que ainda falta gravar (tabela `exercise_media` + bucket público `exercise-media`).
- **Hidratação** — meta diária de água calculada a partir do peso, anel de progresso do dia, adições rápidas (copo, caneca, garrafa, squeeze) com desfazer, média dos últimos 7 dias, sequência de dias na meta, barras dos últimos 14 dias e lembretes.
- **Nutrição** — aba com metas diárias de proteína, calorias e macros (calculadas do Perfil, `lib/nutritionGoals.js`). Atalhos de alimentos de um toque somam o dia (`data/proteinSources.js`); o usuário cria, edita e apaga os seus (até 20, tabela `nutrition_foods`, `lib/nutritionFoods.js`), ordenados por uso. Os atalhos próprios e o registro do dia funcionam offline pela fila de sincronização (`food_save`, `food_delete`, `nutrition_log`); o id do atalho nasce no aparelho, então reenviar não duplica. "Desfazer" sobrevive a fechar o app (guardado por dia no aparelho) e "Corrigir os totais de um dia" ajusta hoje ou os últimos 13 dias. Totais por dia em `protein_logs`; há resumo semanal com leitura pela meta e pela variação de peso, lembretes automáticos, resumo por e-mail e relatórios no admin (Bem-estar). **Diário por refeição**: cada alimento vira um registro (café, almoço, lanche, jantar ou outros; tabela `nutrition_entries`, `lib/nutritionEntries.js`) que se edita e remove, e os totais do dia acompanham. Os totais seguem em `protein_logs` (metas, e-mails e admin leem deles); o que está nos totais sem detalhe aparece como "Sem detalhe". **Busca de alimentos**: base local por 100 g com quantidade em gramas — ~65 itens de nome simples (`data/foodDatabase.js`, valores aproximados, nomes traduzidos em `i18n/en/nutrition.js`), que aparecem primeiro, mais a Tabela TACO 4ª ed. (NEPA/UNICAMP) completa, 591 alimentos em `data/tacoFoods.js` (nomes como na tabela, também no inglês; itens crus vão depois dos preparados), e **código de barras** pelo Open Food Facts (`lib/openFoodFacts.js`; só o número do código sai do aparelho, liberado em `connect-src` do CSP; a câmera lê pelo BarcodeDetector do navegador e, onde ele não existe (Safari/iPhone, Firefox, Chrome no Windows), pela `@zxing/library` em JavaScript puro — só os leitores EAN/UPC, ~16 kB gzip carregados ao abrir a câmera (`lib/barcodeScan.js`, `lib/barcodeZxing.js`); sem câmera, digita-se o código). **Próximo passo** (`lib/nutritionCoach.js`, `components/NutritionCoach.jsx`): ritmo de proteína contra a hora (curva por refeição) e uma recomendação por vez, com "Outra opção" — primeiro "o de sempre" da refeição escolhida a partir do diário dos últimos 14 dias (ou a mesma refeição de até 3 dias atrás), depois atalhos em porções que fecham a proteína sem estourar as calorias —, aviso de proteína concentrada numa refeição (a partir das 19h) e, no resumo da semana, sugestão de ±7% nas calorias quando o peso empaca. A tela fica enxuta: um card do dia (`components/NutritionDayCard.jsx`) com pizza das calorias por macro (proteína, carbo e gordura, em cores validadas para daltonismo nos dois temas) e uma linha com barra para proteína, carboidratos, gorduras, fibras e sódio (este como teto) contra a meta, 8 atalhos visíveis, "Sua semana" com um gráfico só (Calorias/Proteína) e a tabela de fontes de proteína recolhida.
- **Evolução** — resumo no topo (treinos em 30 dias, sequência, recordes, conquistas) e abas Treinos, Recordes e Corpo, com:
  - avatar corporal indicando os grupos musculares trabalhados no dia
  - gráfico de volume total por treino
  - heatmap dos últimos 35 dias
  - treinos concluídos por semana
  - evolução de carga por exercício
  - recordes pessoais (PRs)
- **Perfil** — dados corporais (peso, altura), cálculo de IMC, meta principal, estatísticas de frequência e sequência de treinos.
- **Conta e sincronização** — login/cadastro por e-mail, dados salvos na nuvem e sincronizados entre dispositivos.
- **Offline-first** — funciona como PWA instalável, com cache local e atualização automática de versão.
- **Tema claro/escuro** com detecção automática da preferência do sistema.

## Stack

- [React](https://react.dev/) + [Vite](https://vite.dev/)
- Backend como serviço para autenticação e persistência de dados (configurado via variáveis de ambiente, não versionadas)
- `vite-plugin-pwa` para o service worker e manifest do PWA
- Deploy automático no GitHub Pages via GitHub Actions

## Estrutura do repositório

```
.
├── app-react/          # código-fonte do app (React + Vite)
│   ├── public/
│   │   └── landing/      # site estático de divulgação (raiz do domínio)
│   ├── scripts/         # build-site.mjs: gera a página da biblioteca (em números) e o sitemap
│   ├── src/
│   │   ├── components/  # componentes de UI reutilizáveis
│   │   ├── context/      # estado global (auth, tema, toast, treino)
│   │   ├── data/         # dados estáticos do plano de treino
│   │   ├── lib/           # cliente de dados e utilitários
│   │   ├── pages/        # telas do app (Treino, Histórico, Água, Evolução, Perfil)
│   │   └── styles/       # CSS por área, importado em ordem por index.css
│   └── vite.config.js
├── app-admin/          # backoffice (React + Vite), publicado em /admin
├── legacy-site/        # ponte do endereço antigo (elinaldoa.github.io/EAFIT); ver legacy-site/README.md
├── site-root/          # arquivos da raiz do domínio (robots.txt)
├── supabase/
│   ├── functions/       # Edge Functions (Deno); _shared/ tem código + testes
│   └── migrations/      # schema, RLS e RPCs
└── .github/workflows/   # deploy.yml (Pages) e supabase.yml (testes/deploy do backend)
```

## Convenções

- **Nomenclatura**: termos de domínio (treino, carga, dia, foco, água) ficam em
  português; infraestrutura e nomes de código genéricos (`WorkoutContext`,
  `fetchDashboardData`, `useReminders`) ficam em inglês. A mistura é
  intencional, não inconsistência — ao criar algo novo, siga o que já existe
  ao redor do arquivo que você está mexendo.
- **Context**: cada `context/XContext.jsx` exporta só o `XProvider`; o objeto
  de context e o hook (`useX`) ficam em `context/useX.js`. Arquivo `.jsx` que
  exporta componente e não-componente juntos perde o Fast Refresh (o lint
  avisa).
- **Idiomas (pt/en)**: a interface usa o próprio texto em português como chave de tradução: `t('Iniciar treino')` (de `lib/i18n.js`). O inglês fica em `app-react/src/i18n/en/`; texto sem tradução cai no português. Ao criar texto novo na interface, envolva em `t()` e adicione a entrada em `i18n/en/` — o teste `lib/i18n.test.js` falha se faltar. Datas e números usam `locale`. O idioma é escolhido em Perfil → Idioma (ou na tela de acesso) e recarrega o app. **Exercícios e planos**: o dado fica em português (o nome é a chave do histórico e dos recordes); só a exibição passa por `tEx`/`tTec`/`tFoco`/`tReps` (`lib/i18n.js`), com o dicionário em `i18n/en/exercises.js` — exercício criado pelo usuário ou pelo personal aparece como foi digitado. `data/exerciseI18n.test.js` falha se um nome/técnica/foco dos planos prontos ou da biblioteca (migrations) ficar sem tradução. **Notificações do servidor**: o app grava o idioma em `user_metadata.lang` (hook `useSyncLang`) e as Edge Functions (`send-reminders`, `send-engagement`, alertas e lembretes de aula do personal) mandam push em pt ou en (`_shared/lang.ts`, `reminderTexts.ts`). As regras de `engagement_rules` têm `title_en`/`body_en` (o painel edita os dois idiomas em Automáticas → "Versão em inglês"; sem título e mensagem em inglês, cai no português), e `_shared/exerciseI18n.ts` é cópia gerada de `exercises.js` (teste de divergência). Avisos do admin e recados do personal vão como foram escritos. **Site e termos**: seletor PT/EN no site (`landing/i18n-en.js`, mesmo `app_lang` do app; a página da biblioteca soma um dicionário gerado no build) e nos Termos/Privacidade (versão em inglês de cortesia, a em português prevalece e continua precisando de revisão jurídica); texto da landing editado no admin que ainda não tem tradução fica em português. **Fora do escopo**: o painel admin (backoffice interno).
- **Duplicação entre app-react e as Edge Functions (Deno)**: como os dois
  ambientes não compartilham build, algumas lógicas (geração de plano por
  IMC/nível, exclusão de dados do usuário) são portadas manualmente em vez de
  importadas de um pacote comum. Cada arquivo com esse tipo de duplicação
  documenta no topo qual é o "original" e onde fica a cópia — ver
  `app-react/src/data/workoutAdjustments.js` e
  `supabase/functions/_shared/workoutAdjustments.ts` como exemplo (o mesmo vale
  pra `exerciseLibrary.js` ↔ `_shared/exerciseLibrary.ts`). Ao mudar um lado,
  replique no outro — os testes dos dois lados rodam no CI.

- **Site (`app-react/public/landing/`)**: HTML estático, sem framework. Cada
  página é uma pasta com `index.html` (`recursos/`, `como-funciona/`, `personal/`, `ajuda/`, `seguranca/`, `novidades/`,
  `sobre/`) e todas usam `assets/site.css` e `assets/site.js`. Os blocos
  `site-head`, `site-header` e `site-footer` são repetidos em cada página e
  precisam ser idênticos (o teste `scripts/build-site.test.js` falha se
  divergirem). Links e assets usam caminho absoluto (`/recursos/`,
  `/assets/site.css`), porque o deploy publica a pasta na raiz do domínio.
  As seções com `data-section` continuam editáveis no painel admin; a mesma
  seção pode aparecer resumida na home (`data-limit`) e completa na página
  interna. A **biblioteca de exercícios** (`/exercicios/`) mostra só números:
  quantos exercícios há por grupo muscular, equipamento, tipo e nível, sem listar nomes nem demonstrações (isso fica dentro do app). Ela e o `sitemap.xml` não são versionados: `npm run site` (ou
  `npm run build`) gera os dois a partir do seed de `exercise_library` nas
  migrations e das demonstrações de `exerciseMedia.js`/`exerciseVideos.js`.
  Página nova escrita à mão: crie a pasta, copie os três blocos da home,
  adicione o inglês em `landing/i18n-en.js` e, se for o caso, o link no menu.

  O tema claro/escuro segue o sistema até o visitante escolher no botão do
  menu (chave `theme` do localStorage, a mesma do app). `novidades/` é escrita
  à mão: ao lançar algo que o usuário percebe, acrescente no topo. O
  **formulário de contato** (`/sobre/#contato`) grava em
  `public.contact_messages` com a chave anon (só insere; migration
  `20261101010000_contact_messages.sql`, que precisa estar aplicada pro envio
  funcionar) e as mensagens aparecem em Painel admin → Acompanhamento →
  Contato do site, de onde a resposta sai por e-mail.

## Rodando localmente

```bash
cd app-react
npm install
```

Crie um arquivo `.env` dentro de `app-react/` (não é versionado) com as credenciais do seu próprio projeto de backend — use `app-react/.env.example` como modelo:

```
VITE_SUPABASE_URL=<url do seu projeto>
VITE_SUPABASE_ANON_KEY=<chave publica/anon do seu projeto>
VITE_VAPID_PUBLIC_KEY=<chave publica VAPID, gerada com `npx web-push generate-vapid-keys`>
```

`VITE_VAPID_PUBLIC_KEY` é usada para inscrever o navegador em notificações push (funcionam com o app fechado). Sem ela, o app funciona normalmente, só a inscrição de push falha com "Push não configurado". A chave privada correspondente fica só no backend, como secret `VAPID_PRIVATE_KEY` das Edge Functions `send-reminders` e `send-push` (nunca no frontend).

Edge Functions de push (implantadas pelo workflow `supabase.yml`, ver [Deploy](#deploy)):
- `send-reminders` e `send-scheduled-broadcast` — chamadas só pelo cron (`pg_cron`, a cada minuto); **Verify JWT desativado**, pois não há usuário logado numa chamada interna do cron. Em vez de JWT, só aceitam requisição com o header `x-cron-secret` (valor guardado no Supabase Vault e no secret `CRON_SECRET` das funções — ver `supabase/migrations/20260925010000_cron_secret.sql`). `send-reminders` cobre refeição/água (horário fixo) e as notificações inteligentes: sequência em risco, inatividade, resumo semanal e lembrete de atualizar o peso (segunda de manhã).
- `send-push` — chamada pelo próprio app logo após um evento (novo recorde, conquista desbloqueada); **Verify JWT ativado**, já que o usuário só pode mandar push pra si mesmo (o `user_id` vem do token da sessão, nunca do corpo da requisição).

Localização (Dashboard → Localização no painel admin): o banco grava o IP de cada visita e o último IP de cada conta a partir dos cabeçalhos da requisição (`request_ip()`), e a função `resolve-geo` (cron a cada 15 min, mesmo `x-cron-secret`) converte em país/estado/cidade pelo ipinfo.io. Secret opcional `IPINFO_TOKEN`: o plano gratuito (Lite) só informa o país; estado e cidade exigem plano pago ou, sem token, a API pública com limite baixo. O IP bruto é apagado em 90 dias pelo cron `purge-old-ips-daily`. Ver `supabase/migrations/20261105010000_visit_geo.sql`.

Depois:

```bash
npm run dev      # ambiente de desenvolvimento
npm run build    # build de produção em app-react/dist
```

## Deploy

O deploy é automático: qualquer push em `main` que altere `app-react/`, `app-admin/`, `site-root/`, as migrations da biblioteca de exercícios (`*exercise_library*`) ou o próprio workflow dispara o workflow `.github/workflows/deploy.yml`, que builda o projeto e publica no GitHub Pages, no domínio próprio `eafit.com.br`: o site na raiz, o app em `/app/` e o painel em `/admin/`.

Backend (Supabase): o workflow `.github/workflows/supabase.yml` roda os testes e a checagem de tipos das Edge Functions em todo push/PR que mexe em `supabase/`. Aplicar migrations e implantar funções em produção é **manual**, em Actions → Supabase → Run workflow (marque "Aplicar migrations" e/ou "Implantar todas as Edge Functions"; migrations rodam antes das funções). Precisa dos secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID` e `SUPABASE_DB_PASSWORD` no repositório. Localmente, `supabase db push --remote` (com o CLI linkado) continua funcionando. Pelo CLI também dá para implantar só algumas funções (`supabase functions deploy <nome...> --remote=<ref> --use-api`, com `SUPABASE_ACCESS_TOKEN` na sessão). **Sem `supabase/config.toml` o deploy liga o `verify_jwt`**, então as funções chamadas por cron ou sem usuário (`marketing`, `marketing-oauth`, `send-admin-digest`, `send-reminders` etc.) precisam de `--no-verify-jwt`; `supabase functions list -o json` mostra o valor atual de cada uma. Mudou algo em `_shared/`? Reimplante todas as funções que importam o arquivo, não só as que mudaram de pasta.

## Antes de abrir pra outras pessoas

O app já suporta múltiplas contas (cadastro por e-mail, RLS isolando os dados de cada
usuário) e tem Termos de Uso + Política de Privacidade em `app-react/public/legal/`
(com checkbox obrigatório no cadastro). Antes de divulgar amplamente, faltam alguns
passos manuais:

- **Revisão jurídica dos textos legais**: `legal/termos.html` e `legal/privacidade.html`
  já têm e-mail de contato e foro preenchidos; falta só `[nome/razão social, CNPJ ou
  CPF]` — preencher e pedir revisão antes de tratar como documento válido.
- **Leaked password protection**: ativar em Authentication → Policies no dashboard do
  Supabase (não dá pra fazer via CLI sem risco de sobrescrever outras configs de Auth).
- **E-mail transacional**: o SMTP embutido do Supabase tem limite baixo de e-mails/hora.
  O envio passa a ser pela conta Gmail do projeto (`contato.eafit@gmail.com`, limite de
  ~500 destinatários/dia), o que exige três passos manuais:
  1. Na conta Google: ligar a verificação em duas etapas e criar uma **senha de app**
     (Segurança → Senhas de app).
  2. No dashboard do Supabase, Authentication → SMTP Settings: host `smtp.gmail.com`,
     porta `465`, usuário e remetente = o endereço do Gmail, senha = a senha de app,
     nome do remetente `EAFIT`. Depois, em Authentication → Email Templates, colar os
     arquivos de `supabase/templates/` (`recovery.html` em Reset Password,
     `confirmation.html` em Confirm signup, `email_change.html` em Change Email
     Address; e, na parte de avisos de segurança, `password_changed_notification.html`
     e `email_changed_notification.html`, ligando cada aviso). O botão deles aponta pro próprio app (`?token_hash=...`, lido por
     `lib/emailLink.js`), então só cole uma versão nova depois que o app correspondente
     estiver publicado. Eles escolhem português ou inglês pelo `lang` da conta; o
     campo Subject de cada um está em `supabase/templates/subjects.txt`. Os arquivos
     são gerados do layout compartilhado (`_shared/emailLayout.ts`): para mudar texto
     ou visual, edite `supabase/templates/build.ts` e rode
     `deno run --allow-write=supabase/templates supabase/templates/build.ts`.
  3. Nos secrets das Edge Functions: `GMAIL_USER` e `GMAIL_APP_PASSWORD`, usados por
     `supabase/functions/_shared/email.ts` (sem eles, as funções só não enviam e-mail).
     Hoje enviam e-mail: `send-welcome` (boas-vindas, chamada pelo app no cadastro),
     `delete-account` (confirmação de conta excluída), `send-weekly-emails` (resumo da
     semana, convite pra voltar ou pesquisa de inatividade, toda segunda pelo cron) e
     `admin-broadcast` (comunicado com "enviar também por e-mail" e resposta a feedback).
     Resumo, convite, pesquisa e comunicado respeitam o descadastro
     (`user_metadata.notifyEmail`, chave no Perfil e link no rodapé, atendido por
     `email-unsubscribe`) e o teto de 300 destinatários por envio.
     A pesquisa de inatividade ("por que você parou?") sai uma vez para quem passa de 4
     semanas sem treinar, com texto diferente para quem sumiu do app (30 dias ou mais sem
     abrir) e para quem entra mas não treina. Cada motivo do e-mail é um link que abre o
     app e grava a resposta por `inactivity-reason`; o resultado aparece no painel em
     Acompanhamento → Por que pararam.
- **Custo/escala**: checar os limites do plano atual do Supabase (linhas de banco,
  storage de fotos, invocações de Edge Function) antes de divulgar amplamente.
