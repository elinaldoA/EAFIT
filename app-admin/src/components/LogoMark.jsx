// Ícone do painel. Envolto num span pra a decoração de temporada poder pendurar
// nele (no Natal, o gorro de Papai Noel; src/season.css).
export default function LogoMark({ src, alt = '', className = '', wrapClass = '' }) {
  return (
    <span className={`logo-mark ${wrapClass}`.trim()}>
      <img className={className} src={src} alt={alt} />
    </span>
  );
}
