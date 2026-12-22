import TrainerRequestPanel from './TrainerRequestPanel';

// Perfil → Sou personal trainer: pedido de acesso ao modo Personal com o CREF,
// conferido pela equipe. A lógica fica em TrainerRequestPanel (compartilhada com
// o aviso logo depois do cadastro "Sou personal").
export default function ProfileTrainerRequestSection({ toast }) {
  return <TrainerRequestPanel toast={toast} />;
}
