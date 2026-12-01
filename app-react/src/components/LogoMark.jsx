// Ícone do app. Envolto num span pra a decoração de temporada poder pendurar
// nele (no Natal, o gorro de Papai Noel; styles/season.css).
export default function LogoMark({ src, alt = '', className = '' }) {
  return (
    <span className="logo-mark">
      <img className={className} src={src} alt={alt} />
    </span>
  );
}
