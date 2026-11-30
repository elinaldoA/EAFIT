import { useCallback, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import { useAppConfig } from '../context/useAppConfig';
import { isFlagOn } from '../lib/appConfig';
import { techniqueByKey, readPrefs, saveBreathing, markPracticedToday } from '../lib/breathing';
import BreathingSession from './BreathingSession';
import { t } from '../lib/i18n';

// Botão que abre uma sessão de respiração direto de outras telas (resumo do treino,
// card de sono), com a técnica e a duração do lugar. Guarda a sessão como a do card
// de Evolução → Corpo e some quando o recurso está desligado no painel.
export default function BreathingButton({ technique = 'relax', minutes = 3, label, className = 'btn btn--outline btn--full' }) {
  const { user } = useAuth();
  const toast = useToast();
  const { config } = useAppConfig();
  const [open, setOpen] = useState(false);
  const userId = user?.id;
  const tech = techniqueByKey(technique);

  const handleFinished = useCallback(async seconds => {
    try {
      if (await saveBreathing(userId, todayDate(), technique, seconds)) {
        markPracticedToday(todayDate());
        toast(t('🧘 Sessão registrada'));
      }
    } catch (err) {
      console.error('saveBreathing:', err);
      toast(t('❌ Não foi possível registrar a sessão.'));
    }
  }, [userId, technique, toast]);

  if (!userId || !tech || !isFlagOn(config.flags, 'respiracao')) return null;
  const prefs = readPrefs();

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label || `${tech.emoji} ${tech.name}`}</button>
      {open && (
        <BreathingSession
          technique={tech} minutes={minutes} cues={prefs.cues} voice={prefs.voice}
          onClose={() => setOpen(false)} onFinished={handleFinished}
        />
      )}
    </>
  );
}
