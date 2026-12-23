// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  track: vi.fn(),
  released: null,
  invite: '',
  sports: [
    { id: 'musculacao', label: 'Musculação', icon: '🏋️', blurb: 'Treino na academia' },
    { id: 'corrida', label: 'Corrida', icon: '🏃', blurb: 'GPS e voz', workoutPlan: false },
  ],
}));

vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, updateProfile: h.updateProfile }) }));
vi.mock('../context/useToast', () => ({ useToast: () => vi.fn() }));
vi.mock('../data/workoutTemplates', () => ({ generatePlan: vi.fn().mockResolvedValue([{ dia: 'Seg' }]) }));
vi.mock('../lib/workoutPlans', () => ({ seedGeneratedPlan: vi.fn().mockResolvedValue() }));
vi.mock('../lib/weightLog', () => ({ upsertWeightLog: vi.fn().mockResolvedValue() }));
vi.mock('../lib/tracking', () => ({ trackEvent: (...a) => h.track(...a) }));
vi.mock('../hooks/useSportModule', () => ({ useSportModule: () => ({ module: h.sports[0], available: h.sports, released: h.released || h.sports }) }));

vi.mock('../lib/trainerInvite', async importActual => ({
  ...(await importActual()),
  visibleInvite: () => h.invite,
  fetchInviteName: () => Promise.resolve(h.invite ? 'Carlos' : null),
}));

import OnboardingScreen from './OnboardingScreen';
import { seedGeneratedPlan } from '../lib/workoutPlans';

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Próximo passo' }));
const fillStep1 = () => {
  fireEvent.change(screen.getByLabelText('Como podemos te chamar?'), { target: { value: 'Ana' } });
};
const fillStep2 = () => {
  fireEvent.change(screen.getByLabelText('Sexo biológico'), { target: { value: 'M' } });
  fireEvent.change(screen.getByLabelText('Idade'), { target: { value: '30' } });
  fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '80' } });
  fireEvent.change(screen.getByLabelText('Altura (cm)'), { target: { value: '180' } });
};
// Preenche o cadastro todo, passo a passo, e para no último (pronto para enviar).
const fill = () => {
  fillStep1();
  next();
  fillStep2();
  if (!screen.queryByLabelText('Nível de experiência')) next();
  fireEvent.change(screen.getByLabelText('Nível de experiência'), { target: { value: 'iniciante' } });
};

beforeEach(() => {
  h.released = null;
  h.invite = '';
  localStorage.clear();
  h.updateProfile.mockReset().mockResolvedValue({});
  h.track.mockReset();
  seedGeneratedPlan.mockClear();
});
afterEach(cleanup);

describe('onboarding: qual é a sua vibe?', () => {
  it('abre com o esporte padrão marcado e deixa trocar com um toque', () => {
    render(<OnboardingScreen />);
    expect(screen.getByRole('radio', { name: /Musculação/ }).getAttribute('aria-checked')).toBe('true');
    fillStep1();
    next();
    expect(screen.getByText('Passo 2 de 3')).toBeTruthy();
  });

  it('o Enter / Ir do teclado envia o formulário (é um <form>)', async () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'corrida', at: Date.now() }));
    render(<OnboardingScreen />);
    fill();
    next(); // Corrida tem o passo opcional "Seu objetivo" depois do nível
    fireEvent.submit(screen.getByLabelText('Dias de corrida por semana').closest('form'));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
  });

  it('o esporte do link de divulgação já vem marcado', () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'corrida', at: Date.now() }));
    render(<OnboardingScreen />);
    expect(screen.getByRole('radio', { name: /Corrida/ }).getAttribute('aria-checked')).toBe('true');
  });

  it('link de um esporte que não está liberado é ignorado', () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'natacao', at: Date.now() }));
    render(<OnboardingScreen />);
    expect(screen.getByRole('radio', { name: /Musculação/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /Corrida/ }).getAttribute('aria-checked')).toBe('false');
  });

  it('escolher corrida salva o esporte, registra a métrica e limpa a sugestão do link', async () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'corrida', at: Date.now() }));
    render(<OnboardingScreen />);
    fireEvent.click(screen.getByRole('radio', { name: /Musculação/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Corrida/ }));
    expect(h.track).toHaveBeenCalledWith('onboarding', 'esporte_corrida');
    fill();
    next();
    fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ esporte: 'corrida' })));
    expect(localStorage.getItem('eafit_sport_pref')).toBeNull();
  });

  it('sem o módulo liberado para todos não há pergunta de esporte, nem com o link de divulgação', async () => {
    h.released = [h.sports[0]]; // liberado só por conta ou no modo de desenvolvimento
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'corrida', at: Date.now() }));
    render(<OnboardingScreen />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText(/Corrida chega em breve. Por enquanto, seu cadastro será em Musculação./)).toBeTruthy();
    fill();
    fireEvent.click(screen.getByRole('button', { name: /Gerar meu treino|Começar/ }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ esporte: 'musculacao' })));
    // O link fica guardado: quando o módulo abrir, a preferência vale.
    expect(localStorage.getItem('eafit_sport_pref')).not.toBeNull();
  });

  it('caminhada antes da abertura: aviso com a data e cadastro em Musculação', async () => {
    h.released = [h.sports[0]];
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'caminhada', at: Date.now() }));
    render(<OnboardingScreen />);
    expect(screen.getByText(/A Caminhada abre em 01\/01. Por enquanto, seu cadastro será em Musculação./)).toBeTruthy();
    fill();
    fireEvent.click(screen.getByRole('button', { name: /Gerar meu treino/ }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ esporte: 'musculacao' })));
    expect(localStorage.getItem('eafit_sport_pref')).not.toBeNull();
  });

  it('se o perfil falha, desfaz as marcas e não semeia de novo sem editar as respostas', async () => {
    h.updateProfile.mockResolvedValueOnce({ error: new Error('falhou') });
    render(<OnboardingScreen />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar meu treino' }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledTimes(1));
    await screen.findByRole('alert');
    expect(localStorage.getItem('eafit_welcome_workout_u1')).toBeNull();
    expect(seedGeneratedPlan).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar meu treino' }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledTimes(2));
    expect(seedGeneratedPlan).toHaveBeenCalledTimes(1);
  });

  it('editar as respostas depois da falha semeia um plano novo', async () => {
    h.updateProfile.mockResolvedValueOnce({ error: new Error('falhou') });
    render(<OnboardingScreen />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar meu treino' }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Nível de experiência'), { target: { value: 'avancado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar meu treino' }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledTimes(2));
    expect(seedGeneratedPlan).toHaveBeenCalledTimes(2);
  });

  it('o primeiro passo pede só esporte e nome; sexo, idade, peso e altura ficam no segundo', () => {
    render(<OnboardingScreen />);
    expect(screen.getByLabelText('Como podemos te chamar?')).toBeTruthy();
    expect(screen.queryByLabelText('Sexo biológico')).toBeNull();
    expect(screen.queryByLabelText('Idade')).toBeNull();
    fillStep1();
    next();
    ['Sexo biológico', 'Idade', 'Peso (kg)', 'Altura (cm)'].forEach(l => expect(screen.getByLabelText(l)).toBeTruthy());
  });

  it('em passos: não avança com campo inválido, volta sem perder o que foi digitado e o nível começa vazio', () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'musculacao', at: Date.now() }));
    render(<OnboardingScreen />);
    next();
    expect(screen.getByText('Corrija os campos marcados acima.')).toBeTruthy();
    expect(screen.getByText('Passo 1 de 3')).toBeTruthy();
    fillStep1();
    next();
    expect(screen.getByText('Passo 2 de 3')).toBeTruthy();
    fillStep2();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByLabelText('Como podemos te chamar?').value).toBe('Ana');
    next();
    expect(screen.getByLabelText('Idade').value).toBe('30');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('80');
    next();
    expect(screen.getByLabelText('Nível de experiência').value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Gerar meu treino' }));
    expect(screen.getByText('Escolha o seu nível de experiência.')).toBeTruthy();
    expect(h.updateProfile).not.toHaveBeenCalled();
  });

  it('corrida (sem plano) pede o nível no segundo passo e tem o passo opcional "Seu objetivo"', async () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'corrida', at: Date.now() }));
    render(<OnboardingScreen />);
    fillStep1();
    next();
    expect(screen.getByText('Passo 2 de 3')).toBeTruthy();
    fillStep2();
    next();
    expect(screen.getByText('Escolha o seu nível de experiência.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nível de experiência'), { target: { value: 'avancado' } });
    next();
    expect(screen.getByText('Passo 3 de 3')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Seu objetivo' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ nivel: 'avancado', esporte: 'corrida' })));
  });

  describe('passo "Seu objetivo" (Corrida e Caminhada)', () => {
    const toGoalStep = (sport, nivel = 'iniciante') => {
      localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: sport, at: Date.now() }));
      h.sports = [...h.sports.slice(0, 2), { id: 'caminhada', label: 'Caminhada', icon: '🚶', blurb: 'Passos', workoutPlan: false }];
      render(<OnboardingScreen />);
      fillStep1();
      next();
      fillStep2();
      fireEvent.change(screen.getByLabelText('Nível de experiência'), { target: { value: nivel } });
      next();
    };
    afterEach(() => { h.sports = h.sports.slice(0, 2); });

    it('corrida: o nível sugere os dias por semana e o objetivo grava o programa', async () => {
      toGoalStep('corrida', 'intermediario');
      expect(screen.getByRole('option', { name: 'Sugerido pelo seu nível (4 dias)' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: '5K' }));
      fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
      await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
      expect(h.updateProfile.mock.calls[0][0]).toEqual(expect.objectContaining({
        esporte: 'corrida', weeklyGoal: '4', runWeeklyRuns: 4, runGoal: '5k', runNivel: 'intermediario', runStart: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }));
    });

    it('corrida iniciante não vê meia maratona nem maratona; dias escolhidos valem no lugar da sugestão', async () => {
      toGoalStep('corrida', 'iniciante');
      expect(screen.queryByRole('button', { name: 'Maratona' })).toBeNull();
      expect(screen.getByRole('option', { name: 'Sugerido pelo seu nível (3 dias)' })).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Dias de corrida por semana'), { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
      await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
      expect(h.updateProfile.mock.calls[0][0]).toEqual(expect.objectContaining({ weeklyGoal: '2', runWeeklyRuns: 2 }));
      expect(h.updateProfile.mock.calls[0][0].runGoal).toBeUndefined();
    });

    it('"Pular e começar" não grava objetivo, dias nem meta, e marca o cartão final', async () => {
      toGoalStep('corrida');
      fireEvent.click(screen.getByRole('button', { name: 'Pular e começar' }));
      await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
      const sent = h.updateProfile.mock.calls[0][0];
      expect(sent.weeklyGoal).toBeUndefined();
      expect(sent.runGoal).toBeUndefined();
      expect(localStorage.getItem('eafit_welcome_workout_u1')).toBe('1');
    });

    it('caminhada: grava os dias e a meta diária de passos (no aparelho); sem plano de musculação', async () => {
      toGoalStep('caminhada');
      expect(screen.queryByRole('button', { name: '5K' })).toBeNull();
      fireEvent.change(screen.getByLabelText('Dias de caminhada por semana'), { target: { value: '5' } });
      fireEvent.change(screen.getByLabelText('Meta diária de passos'), { target: { value: '10000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
      await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
      expect(h.updateProfile.mock.calls[0][0]).toEqual(expect.objectContaining({ esporte: 'caminhada', weeklyGoal: '5' }));
      expect(h.updateProfile.mock.calls[0][0].runWeeklyRuns).toBeUndefined();
      expect(localStorage.getItem('eafit_walk_step_goal')).toBe('10000');
      expect(seedGeneratedPlan).not.toHaveBeenCalled();
    });

    it('se o perfil falha, a marca do cartão final é desfeita e a meta de passos não é gravada', async () => {
      h.updateProfile.mockResolvedValueOnce({ error: new Error('falhou') });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      toGoalStep('caminhada');
      fireEvent.change(screen.getByLabelText('Meta diária de passos'), { target: { value: '10000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Começar' }));
      await screen.findByRole('alert');
      expect(localStorage.getItem('eafit_welcome_workout_u1')).toBeNull();
      expect(localStorage.getItem('eafit_walk_step_goal')).toBeNull();
    });
  });

  it('passo do corpo explica por que pedimos os dados e avisa (sem bloquear) IMC fora do comum', () => {
    render(<OnboardingScreen />);
    fillStep1();
    next();
    expect(screen.getByText(/Usamos sexo, idade e peso só para calcular/)).toBeTruthy();
    fillStep2();
    expect(screen.queryByText(/IMC/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText('Altura (cm)'), { target: { value: '150' } });
    expect(screen.getByText(/Esses valores dão um IMC de 133,3, fora do comum/)).toBeTruthy();
    next(); // só avisa: continua para o passo seguinte
    expect(screen.getByText('Passo 3 de 3')).toBeTruthy();
  });

  it('limites do corpo nos campos vêm de BODY_LIMITS', () => {
    render(<OnboardingScreen />);
    fillStep1();
    next();
    expect(screen.getByLabelText('Idade').getAttribute('min')).toBe('16');
    expect(screen.getByLabelText('Peso (kg)').getAttribute('max')).toBe('300');
    expect(screen.getByLabelText('Altura (cm)').getAttribute('min')).toBe('100');
  });

  it('"Seu treino" avisa que o que não é o nível pode ser pulado', () => {
    render(<OnboardingScreen />);
    fillStep1();
    next();
    fillStep2();
    next();
    expect(screen.getByText(/Só o nível é obrigatório\. O resto é opcional/)).toBeTruthy();
  });
});

describe('onboarding: convite de personal', () => {
  it('lembra quem convidou e mantém os 3 passos (não pula "Seu treino")', async () => {
    h.invite = 'P11111';
    render(<OnboardingScreen />);
    expect(await screen.findByText(/Carlos convidou você/)).toBeTruthy();
    expect(screen.getByText('Passo 1 de 3')).toBeTruthy();
  });

  it('sem convite, nada é citado', () => {
    render(<OnboardingScreen />);
    expect(screen.queryByText(/convidou você/)).toBeNull();
  });
});

describe('onboarding: rascunho das respostas', () => {
  it('guarda as respostas no aparelho (sem senha) e retoma ao reabrir, no mesmo passo', () => {
    const first = render(<OnboardingScreen />);
    fillStep1();
    next();
    fillStep2();
    const saved = localStorage.getItem('onb_draft_u1');
    expect(saved).toMatch(/"nome":"Ana"/);
    expect(saved).not.toMatch(/senha|password/i);
    first.unmount();

    render(<OnboardingScreen />);
    expect(screen.getByText('Retomamos suas respostas de onde você parou.')).toBeTruthy();
    expect(screen.getByText('Passo 2 de 3')).toBeTruthy();
    expect(screen.getByLabelText('Idade').value).toBe('30');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('80');
  });

  it('formulário sem resposta não cria rascunho', () => {
    render(<OnboardingScreen />);
    expect(localStorage.getItem('onb_draft_u1')).toBeNull();
    expect(screen.queryByText(/Retomamos suas respostas/)).toBeNull();
  });

  it('apaga o rascunho ao concluir o cadastro', async () => {
    render(<OnboardingScreen />);
    fill();
    expect(localStorage.getItem('onb_draft_u1')).not.toBeNull();
    fireEvent.submit(screen.getByLabelText('Nível de experiência').closest('form'));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
    await waitFor(() => expect(localStorage.getItem('onb_draft_u1')).toBeNull());
  });

  it('se o perfil falha, o rascunho continua para tentar de novo', async () => {
    h.updateProfile.mockResolvedValue({ error: new Error('boom') });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<OnboardingScreen />);
    fill();
    fireEvent.submit(screen.getByLabelText('Nível de experiência').closest('form'));
    await waitFor(() => expect(h.updateProfile).toHaveBeenCalled());
    expect(localStorage.getItem('onb_draft_u1')).not.toBeNull();
  });
});
