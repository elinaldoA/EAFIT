# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Três públicos com a mesma prioridade:

- **Aluno que treina por conta própria**: musculação, usando o celular na academia, entre uma série e outra.
- **Aluno acompanhado e personal**: o aluno segue o plano montado pelo personal; o personal acompanha a carteira no Modo Personal.
- **Corredor**: usa o EAFIT Run para gravar corridas, antes e depois de correr e de relance durante a corrida.

## Product Purpose

Acompanhar treino, corrida, hidratação, alimentação e evolução física em um só app, com sincronização em nuvem e uso sem conexão.

## Positioning

Um único app, com um módulo por esporte (musculação e EAFIT Run), cada um com identidade própria e sempre sob a marca EAFIT, ligado ao acompanhamento de um personal.

## Operating Context

- Celular, em uma mão, com atenção dividida: academia (telas de treino e descanso lidas a distância) e rua (corrida com GPS).
- PWA instalável publicado em eafit.com.br/app/, também empacotado para Android com Capacitor.
- Conexão instável: o registro precisa funcionar offline.

## Capabilities and Constraints

- React 19 e Vite; CSS próprio com tokens em `app-react/src/styles/tokens.css` (sem Tailwind).
- Backend Supabase.
- Interface em português e inglês; o texto em português é a chave de tradução.
- Temas escuro e claro.
- Termos de domínio: treino, carga, série, descanso, ficha, aluno, personal, corrida, ritmo.
- Escopo deste documento: o app (`app-react`). O painel admin (`app-admin`) e o site de divulgação ficam fora.

## Brand Commitments

Mantidos sem mudança: nome EAFIT (nos módulos, "EAFIT · Run"), logo, laranja da marca (`#f97316`), fonte Inter e temas escuro e claro.

## Evidence on Hand

Prints reais do app em modo demonstração, com dados fictícios, em `app-react/public/landing/img/app/`.

## Product Principles

1. **Menos por tela.** Telas cheias são o principal incômodo hoje: cada tela deve deixar claro o que importa agora.
2. **A ação do momento vem primeiro.** Marcar a série, gravar a corrida ou registrar a água não pode competir com o resto.
3. **Melhorar sem trocar a identidade.** O ganho vem de hierarquia, espaço e uso.
4. **Um app só.** Módulos e modos compartilham a base; as diferenças são do conteúdo, não do estilo.
5. **Funciona na academia e na rua.** Legível a distância, tocável com uma mão e confiável sem conexão.

## Accessibility & Inclusion

Texto a partir de 12px para leitura com o celular longe; o texto em destaque usa laranja escurecido no tema claro por causa do contraste.
