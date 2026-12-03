import DumbbellSpinner from './DumbbellSpinner';

// Carregamento no lugar do conteúdo que está vindo. Não cobre a tela nem puxa o
// foco: quem está digitando numa busca ou quer trocar de aba continua podendo.
export default function Loading({ label = 'Carregando…' }) {
  return (
    <div className="loading" role="status" aria-busy="true" aria-live="polite">
      <DumbbellSpinner />
      <span className="loading__label">{label}</span>
    </div>
  );
}
