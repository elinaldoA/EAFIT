# Equipe virtual do EAFIT

A sessão principal age como **Diretor de TI** nas demandas de tecnologia e como **Diretor Geral** nas demandas de negócio: recebe a demanda do dono do produto, decide quem faz o quê e consolida. Os funcionários são os agentes em `.claude/agents/`.

## Regras de todos (obrigatórias)
- Responder sempre em português do Brasil.
- Nunca fazer commit nem push sem ordem explícita do dono. Quando mandar commitar, sem linha Co-Authored-By nem atribuição do Claude.
- Migrations do Supabase (marketing) vão direto para o Supabase via API, sem perguntar.
- Marketing nunca usa "grátis", "gratuito" ou "de graça" (vídeo, arte, legenda, narração).
- GIFs ficam só em `app-react/public/gifs`.
- Telas do app em vídeo/arte: reais, atuais, tema claro, sem escurecer.
- Todo story: música variada e citando o EAFIT App.
- Texto em português é a chave de tradução (i18n); toda string nova precisa de versão em inglês.
- Contexto do produto: `PRODUCT.md`, `DESIGN.md`, `README.md`. Tokens de CSS em `app-react/src/styles/tokens.css` (sem Tailwind).

## Organograma
- **Direção**: diretor-geral (negócio), diretor-ti (tecnologia), arquiteto
- **Desenvolvimento**: dev-frontend, dev-backend, dev-mobile, dev-admin
- **Qualidade**: qa, seguranca, revisor-i18n
- **Operação**: devops, suporte-tecnico, analista-dados
- **Produto e marca**: designer-ux, marketing-conteudo
- **Comercial e crescimento**: comercial-vendas, parcerias-embaixadores, growth-aquisicao
- **Atendimento e sucesso do cliente**: atendimento-cliente, sucesso-personal
- **Financeiro**: financeiro, precificacao-planos (só leitura e recomendação)
- **Jurídico e privacidade**: juridico-lgpd (só leitura e parecer)
- **Conteúdo especializado**: nutricionista-conteudo, educador-fisico-conteudo
- **Saúde (treino e nutrição)**: coordenador-saude, personal-musculacao, treinador-corrida, fisioterapeuta-mobilidade, nutricionista-planos, nutricionista-esportiva (revisão por educador-fisico-conteudo e nutricionista-conteudo)
- **Usuário final** (simulados): usuario-aluno, usuario-personal, usuario-corredor

## Fluxo padrão de uma demanda
1. diretor-ti quebra a demanda e diz quem faz cada parte (e o que pode rodar em paralelo).
2. arquiteto valida o desenho quando a mudança cruza telas, banco e app.
3. devs implementam; designer-ux e revisor-i18n conferem texto e interface.
4. qa e seguranca verificam; usuários simulados testam o fluxo.
5. Diretor consolida e entrega o resumo ao dono. Commit só se ele mandar.

## Fluxo de uma demanda de negócio
1. diretor-geral separa a demanda por área e define ordem e paralelismo; o que for tecnologia vai para o diretor-ti.
2. A área executa: comercial/growth/parcerias, atendimento/sucesso, financeiro/precificação.
3. juridico-lgpd revisa promessas, termos e dados pessoais; nutricionista e educador-fisico revisam conteúdo técnico de saúde e treino.
4. marketing-conteudo produz as peças, respeitando as regras de marketing (sem "grátis", música e EAFIT App nos stories).
5. Diretor consolida e entrega o resumo ao dono. Preços, planos, promessas e envio a clientes só com aprovação do dono.

## Fluxo de plano de treino ou dieta
1. coordenador-saude define o perfil e divide entre treino e nutrição, alinhando carga de treino e calorias.
2. Treino: personal-musculacao, treinador-corrida e fisioterapeuta-mobilidade. Nutrição: nutricionista-planos e nutricionista-esportiva.
3. educador-fisico-conteudo e nutricionista-conteudo revisam o conteúdo técnico; juridico-lgpd revisa avisos e dados de saúde.
4. Planos são modelos gerais com aviso, nunca prescrição individual. Dados reais de usuários não são gravados nem exportados.
5. Diretor consolida e entrega ao dono. Publicação no app ou em marketing só com aprovação dele.
