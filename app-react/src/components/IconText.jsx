import UiIcon, { hasIconFor } from './UiIcon';

// Troca o emoji que abre um texto da interface ('💬 Mandar recado') pelo ícone
// de traço, sem mexer nas chaves de tradução. Só no começo do texto ou depois de
// " · ": emoji no meio (nome de aluno, recado) é conteúdo e fica como está.
// `tone` colore o ícone de alerta: 'danger' ou 'warning'.
const LEADING = /(^| · )(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}️?)*) */gu;

export default function IconText({ children, tone }) {
  if (typeof children !== 'string') return children ?? null;
  const parts = [];
  let last = 0;
  for (const m of children.matchAll(LEADING)) {
    const [match, separator, emoji] = m;
    if (!hasIconFor(emoji)) continue; // sem ícone (ou emoji de temporada): fica o emoji
    parts.push(children.slice(last, m.index) + separator);
    parts.push(<UiIcon key={m.index} icon={emoji} tone={tone} inline />);
    parts.push(' ');
    last = m.index + match.length;
  }
  if (!parts.length) return children;
  parts.push(children.slice(last));
  return parts.filter(p => p !== '');
}
