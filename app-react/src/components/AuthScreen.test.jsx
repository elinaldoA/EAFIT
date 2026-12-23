// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

const auth = vi.hoisted(() => ({ login: vi.fn(), loginWithGoogle: vi.fn(), signup: vi.fn(), requestPasswordReset: vi.fn(), resendConfirmation: vi.fn() }));
vi.mock('../context/useAuth', () => ({ useAuth: () => auth }));

vi.mock('../lib/pageVisits', () => ({ recordVisit: vi.fn() }));

import AuthScreen from './AuthScreen';
import { markKnownUser } from '../lib/knownUser';

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  auth.loginWithGoogle.mockReset().mockResolvedValue({});
  auth.signup.mockReset();
});

describe('AuthScreen', () => {
  it('cadastro com e-mail que já tem conta volta para o login, com o e-mail e o aviso', async () => {
    auth.signup.mockResolvedValue({ error: 'Já existe uma conta com este e-mail. Entre ou redefina a senha.', existingAccount: true });
    render(<AuthScreen />);
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    expect(await screen.findByText(/Já existe uma conta com este e-mail/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(screen.getByLabelText('E-mail').value).toBe('ana@gmail.com');
    expect(screen.getByLabelText('Senha').value).toBe('');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('sem conexão mostra a faixa e desativa os botões de envio', () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<AuthScreen />);
    expect(screen.getByText('Sem conexão')).toBeTruthy();
    expect(screen.getByText(/precisam de internet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Criar conta' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Continuar com o Google/ }).disabled).toBe(true);
    spy.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.queryByText('Sem conexão')).toBeNull();
    expect(screen.getByRole('button', { name: 'Criar conta' }).disabled).toBe(false);
    spy.mockRestore();
  });

  describe('Confira seu e-mail', () => {
    async function signUpPendingConfirmation() {
      auth.signup.mockResolvedValue({ success: 'Conta criada! Enviamos um link de confirmação para o seu e-mail.' });
      render(<AuthScreen />);
      fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@gmail.com' } });
      fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo123' } });
      fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
      return screen.findByRole('heading', { name: 'Confira seu e-mail' });
    }

    it('depois do cadastro mostra o e-mail usado e segura o reenvio por 30 s', async () => {
      await signUpPendingConfirmation();
      expect(screen.getByText('ana@gmail.com')).toBeTruthy();
      expect(screen.queryByLabelText('Senha')).toBeNull();
      expect(screen.getByRole('button', { name: /Reenviar link em 30s/ }).disabled).toBe(true);
    });

    it('reenvia o link quando a espera acaba', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        auth.resendConfirmation.mockReset().mockResolvedValue({ success: 'Link de confirmação reenviado. Confira também a caixa de spam.' });
        await signUpPendingConfirmation();
        for (let i = 0; i < 30; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        const btn = screen.getByRole('button', { name: 'Reenviar link de confirmação' });
        expect(btn.disabled).toBe(false);
        fireEvent.click(btn);
        expect(await screen.findByText(/Link de confirmação reenviado/)).toBeTruthy();
        expect(auth.resendConfirmation).toHaveBeenCalledWith('ana@gmail.com');
        expect(screen.getByRole('button', { name: /Reenviar link em/ }).disabled).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('"Usar outro e-mail" volta ao cadastro com o e-mail para corrigir', async () => {
      await signUpPendingConfirmation();
      fireEvent.click(screen.getByRole('button', { name: /Usar outro e-mail/ }));
      expect(screen.getByRole('heading', { name: 'Criar conta' })).toBeTruthy();
      expect(screen.getByLabelText('E-mail').value).toBe('ana@gmail.com');
    });

    it('"Já confirmei" leva ao login', async () => {
      await signUpPendingConfirmation();
      fireEvent.click(screen.getByRole('button', { name: /Já confirmei/ }));
      expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
    });
  });

  it('cadastro com outro erro continua na tela de cadastro', async () => {
    auth.signup.mockResolvedValue({ error: 'Muitas tentativas. Aguarde um pouco.', existingAccount: false });
    render(<AuthScreen />);
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    expect(await screen.findByText(/Muitas tentativas/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Criar conta' })).toBeTruthy();
  });

  it('visitante novo cai em "Criar conta", com o convite e o link pra landing', () => {
    render(<AuthScreen />);
    expect(screen.getByRole('heading', { name: 'Criar conta' })).toBeTruthy();
    expect(screen.getByText('Seu plano de treino pronto em poucos minutos')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Conheça o app/ }).getAttribute('href')).toBe('../');
  });

  it('e-mail sem formato válido não vai pro servidor', () => {
    render(<AuthScreen />);
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@gmail' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(screen.getByText('E-mail inválido.')).toBeTruthy();
    expect(auth.signup).not.toHaveBeenCalled();
  });

  it('erro de e-mail: anuncia como alerta e liga o campo à mensagem (aria-invalid/aria-describedby)', () => {
    render(<AuthScreen />);
    const email = screen.getByLabelText('E-mail');
    expect(email.getAttribute('aria-invalid')).toBeNull();
    fireEvent.change(email, { target: { value: 'ana@gmail' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('E-mail inválido.');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe(alert.id);
    expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBeNull();
    fireEvent.change(email, { target: { value: 'ana@gmail.com' } });
    expect(email.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('erro de senha vazia marca só o campo de senha, mantendo a dica ligada', () => {
    render(<AuthScreen />);
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Informe sua senha.');
    const senha = screen.getByLabelText('Senha');
    expect(senha.getAttribute('aria-invalid')).toBe('true');
    expect(senha.getAttribute('aria-describedby')).toContain(alert.id);
    expect(senha.getAttribute('aria-describedby')).toContain('-hint');
    expect(screen.getByLabelText('E-mail').getAttribute('aria-invalid')).toBeNull();
  });

  it('o campo de senha do cadastro exige os mesmos 8 caracteres que o aviso e o servidor', () => {
    render(<AuthScreen />);
    expect(screen.getByLabelText('Senha').getAttribute('minlength')).toBe('8');
    expect(screen.getByText('Mínimo de 8 caracteres.')).toBeTruthy();
  });

  it('aparelho que já teve conta abre em "Entrar", sem o convite', () => {
    markKnownUser();
    render(<AuthScreen />);
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(screen.queryByText('Seu plano de treino pronto em poucos minutos')).toBeNull();
    expect(screen.getByRole('link', { name: /Conheça o app/ })).toBeTruthy();
  });

  it('o Google vem antes do formulário e o link do rodapé troca de tela', () => {
    const above = () => !!(screen.getByRole('button', { name: /Continuar com o Google/ })
      .compareDocumentPosition(screen.getByLabelText('E-mail')) & Node.DOCUMENT_POSITION_FOLLOWING);
    render(<AuthScreen />);
    expect(above()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(above()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(screen.getByRole('heading', { name: 'Criar conta' })).toBeTruthy();
  });

  it('cadastro: um só aviso de aceite, sem caixa para marcar', () => {
    render(<AuthScreen />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(/Ao criar a conta, você aceita os/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar com o Google/ }));
    expect(auth.loginWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('no navegador do Instagram não vai ao Google: explica e oferece abrir fora', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome/142.0 Mobile Instagram 400.0');
    render(<AuthScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Continuar com o Google/ }));
    expect(auth.loginWithGoogle).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Abrir no Chrome' }).getAttribute('href')).toMatch(/^intent:\/\//);
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeTruthy();
    ua.mockRestore();
  });

  it('entrar: o Google abre direto, com o aviso de aceite e sem checkbox', () => {
    markKnownUser();
    render(<AuthScreen />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(/Ao continuar com o Google, você aceita os/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continuar com o Google/ }));
    expect(auth.loginWithGoogle).toHaveBeenCalledTimes(1);
  });
});

describe('AuthScreen: Sou aluno / Sou personal', () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'pro@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo123' } });
  };

  it('só aparece no cadastro e começa em "Sou aluno"', () => {
    render(<AuthScreen />);
    expect(screen.getByRole('radio', { name: 'Sou aluno' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Sou personal' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(screen.queryByRole('radio', { name: 'Sou personal' })).toBeNull();
  });

  it('aluno cadastra sem papel; personal cadastra com "trainer"', async () => {
    auth.signup.mockResolvedValue({ success: 'ok' });
    render(<AuthScreen />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    await screen.findByRole('heading', { name: 'Confira seu e-mail' });
    expect(auth.signup).toHaveBeenLastCalledWith('pro@gmail.com', 'segredo123', undefined);
    cleanup();

    render(<AuthScreen />);
    fill();
    fireEvent.click(screen.getByRole('radio', { name: 'Sou personal' }));
    expect(screen.getByText(/pede o acesso de personal com seu CREF/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    await screen.findByRole('heading', { name: 'Confira seu e-mail' });
    expect(auth.signup).toHaveBeenLastCalledWith('pro@gmail.com', 'segredo123', 'trainer');
  });

  it('no Google, "Sou personal" fica guardado para a volta; "Sou aluno" não guarda nada', async () => {
    render(<AuthScreen />);
    fireEvent.click(screen.getByRole('radio', { name: 'Sou personal' }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar com o Google/ }));
    expect(JSON.parse(localStorage.getItem('eafit_signup_role')).role).toBe('trainer');
    await waitFor(() => expect(screen.getByRole('button', { name: /Continuar com o Google/ }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('radio', { name: 'Sou aluno' }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar com o Google/ }));
    expect(localStorage.getItem('eafit_signup_role')).toBeNull();
  });
});

describe('AuthScreen: link de esporte ainda não liberado', () => {
  it('no cadastro avisa que a Caminhada abre em 01/01 e que o cadastro é em Musculação', () => {
    localStorage.setItem('eafit_sport_pref', JSON.stringify({ id: 'caminhada', at: Date.now() }));
    render(<AuthScreen />);
    expect(screen.getByText(/A Caminhada abre em 01\/01. Por enquanto, seu cadastro será em Musculação./)).toBeTruthy();
    expect(localStorage.getItem('eafit_sport_pref')).not.toBeNull();
  });

  it('sem link, nenhum aviso', () => {
    render(<AuthScreen />);
    expect(screen.queryByText(/Por enquanto, seu cadastro será em Musculação/)).toBeNull();
  });
});
