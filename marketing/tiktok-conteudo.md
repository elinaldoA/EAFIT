# Esteira de vídeos do TikTok (@eafitapp)

Mesmo conteúdo dos pilares do YouTube ([youtube-conteudo-variado.md](youtube-conteudo-variado.md)), mas **remontado para o TikTok**: não é o Short do YouTube reaproveitado. **Sem QR Code** (decisão do usuário em 2026-11-27).

## Estratégia de marketing do TikTok
1. **Gancho nos 2 primeiros segundos**: frase de impacto em texto grande e já na voz ("Você descansa errado entre as séries"). O TikTok mede retenção logo no início.
2. **Duração de 25 a 45 s** (o Short do YouTube tem ~110 s). Um só ponto por vídeo, sem apresentação do canal.
3. **Legenda na tela** o tempo todo (muita gente assiste sem som) e cortes a cada 3 a 5 s.
4. **Fim em loop ou com pergunta**: a última frase puxa de volta ao começo ou pergunta algo ("E você, descansa quanto?"), o que gera comentário e reassistência.
5. **Série numerada** ("Mitos do treino #2") para o público seguir o perfil e voltar.
6. **Resposta a comentários com vídeo** (recurso nativo do TikTok), a partir do segundo vídeo.
7. **Hashtags**: 3 a 5, uma de nicho grande (#treino, #academia), uma de tema (#musculacao, #dicasdetreino) e #eafit.

## Conversão (sem QR)
- **Link na bio** é o único link clicável: `https://eafit.com.br/app/?origem=tiktok`, para os cadastros aparecerem como TikTok nas visitas. Conferir/atualizar a bio no perfil.
- A fala final de todo vídeo: "Crie sua conta de graça, o link está na bio" (3 s, depois do valor entregue).
- **Comentário fixado** em cada vídeo com pergunta + "link na bio".
- Legenda: gancho, 1 linha de benefício, "Link na bio", hashtags. O texto `eafit.com.br/app` aparece na tela no fim.
- Ponte para o app em 1 frase (descanso cronometrado, plano pelo objetivo, lembretes, sequência), como nos vídeos do YouTube.

## Horários programados (Brasília)
Público brasileiro de fitness no TikTok rende mais em: **07h a 09h** (antes do treino), **12h a 13h** (almoço) e **18h30 a 21h30** (pico, depois do trabalho). Domingo à noite (19h a 21h) também. Uma publicação por dia, no máximo duas, e o painel de marketing já posta o conteúdo do Run, então estes vídeos entram em horários diferentes dos posts do painel.

| Dia | Hora | Vídeo |
|---|---|---|
| Sáb 28/11 | 12:00 | B. Quanto descansar entre as séries? |
| Dom 29/11 | 19:00 | Mito: dor no dia seguinte |
| Seg 30/11 | 18:30 | C. 3 erros no agachamento |
| Qua 02/12 | 19:00 | D. O músculo cresce no descanso |
| Sex 04/12 | 12:00 | F. Treinar todo dia faz evoluir mais? |

Revisar em 2 semanas com o TikTok Studio (Análises > Espectadores > Atividade dos seguidores), que mostra os horários reais do público.

## Como cada vídeo é feito
1. Spec nova `spec-tiktok-X.json` (scratchpad `yt`), cortada para 25 a 45 s: gancho, 2 a 3 pontos, ponte para o app, convite ao link na bio.
2. `build-conteudo.mjs` (voz neural pt-BR-FranciscaNeural, música, cartões de texto + tela do app), saída em `out/tiktok-X.mp4`, 1080x1920.
3. Publicação no TikTok Studio (tiktok.com/tiktokstudio/upload) pelo Claude in Chrome: `file_upload`, legenda, agendamento.
