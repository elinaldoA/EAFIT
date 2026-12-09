---
name: EAFIT
description: App de treino, corrida e acompanhamento de personal
colors:
  primary: "#f97316"
  primary-hover: "#fb923c"
  primary-text-light: "#c2410c"
  hero-ink: "#1a0a00"
  bg-dark: "#0a0a0e"
  surface-dark: "#14141a"
  surface-2-dark: "#1b1b22"
  surface-3-dark: "#25252d"
  text-dark: "#e4e4e7"
  text-muted-dark: "#a1a1aa"
  bg-light: "#f4f4f7"
  surface-light: "#ffffff"
  text-light: "#18181b"
  text-muted-light: "#52525b"
  success: "#4ade80"
  warning: "#fbbf24"
  error: "#ef4444"
  water: "#38bdf8"
typography:
  body:
    fontFamily: "Inter Variable, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "0.9375rem"
  title:
    fontFamily: "Inter Variable, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 800
  label:
    fontFamily: "Inter Variable, Segoe UI, Roboto, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    letterSpacing: "0.1em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "12px"
  lg: "18px"
  xl: "24px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "9px 18px"
  button-small:
    height: "30px"
    padding: "5px 12px"
---

# Design System: EAFIT

Registro do que está no código em 03/12/2026. Valores efetivos: `styles/refine.css` vem por último e sobrepõe parte de `styles/tokens.css`.

## Overview

App de celular, escuro por padrão e com tema claro, laranja como cor de ação, cartões de cantos grandes sobre fundo quase preto, barra superior e navegação inferior translúcidas.

## Colors

- **Laranja** (`primary`): ação principal, aba ativa, progresso. Como cor de texto no tema claro usa a versão escurecida.
- **Tinta do destaque** (`hero-ink`): texto sobre o cartão laranja.
- **Neutros**: fundo e três níveis de superfície em cada tema; texto principal e texto secundário.
- **Estado**: sucesso, aviso, erro e água.
- Módulos e temas de temporada trocam a cor de destaque (`styles/modules.css`, `styles/season.css`).

## Typography

Inter variável, servida pelo próprio app. Escala: 12, 13, 14, 15, 16 e 18px, com piso de 12px. Números de destaque em peso 800 e algarismos tabulares. Rótulos de seção em 12px, maiúsculas e espaçados.

## Layout

Coluna única, espaçamento em passos de 4px (4 a 32). Barra superior de 56px e navegação inferior de 60px com quatro destinos. A rolagem é de um contêiner interno, não do documento.

## Elevation & Depth

Separação por tom de superfície, borda quase invisível e sombra suave (`--card-shadow`).

## Shapes

Cantos de 12px em botões e campos, 18px e 24px em cartões e destaques, pílulas em etiquetas.

## Components

- **Botões**: primário, contorno, discreto e perigo. Normal com 40px visíveis e área de toque de 44px; pequeno com 30px, sem área ampliada. Pressionar reduz para 0,97.
- **Campos**: altura mínima de 42px, fundo `surface-2`, anel laranja no foco.
- **Cartão de destaque** ("Treino de hoje", gravar corrida): fundo em degradê laranja e texto em tinta escura.
- **Abas segmentadas** e **chips** para alternar visões e filtros.

## Do's and Don'ts

### Do:
- **Do** manter laranja, logo, Inter e os temas escuro e claro.
- **Do** destacar a ação do momento e recolher o restante.
- **Do** usar os tokens para cor, raio e espaçamento.

### Don't:
- **Don't** usar texto abaixo de 12px.
- **Don't** pôr dentro do cartão laranja um botão de fundo escuro: o texto dele herda a tinta escura e some.
