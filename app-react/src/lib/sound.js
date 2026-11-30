import { vibratePattern } from './nativeHaptics';

// Ganho do alarme de descanso (0–1). Era 0.16. Perto de 1 a onda quadrada já usa a
// faixa toda; o resto do volume é o volume de mídia do aparelho.
const REST_ALARM_GAIN = 0.9;
// Tons agudos (≈2–2,6 kHz): os alto-falantes de celular reproduzem mal sons graves
// e o ouvido é mais sensível nessa faixa, então soam bem mais altos que 1 kHz.
const REST_ALARM_FREQS = [2093, 2637];

// Bip de alarme: o volume fica constante durante o bip (a tone() decai
// exponencialmente e perde força), com subida e descida curtas para não estalar.
function alarmBeep(ctx, freq, startTime, duration, gainValue) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(gainValue, startTime + 0.005);
  gain.gain.setValueAtTime(gainValue, startTime + duration - 0.02);
  gain.gain.linearRampToValueAtTime(0.0001, startTime + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

function tone(ctx, freq, startTime, duration, gainValue = 0.15, type = 'sine') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(gainValue, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

function getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  // Em alguns navegadores móveis o contexto nasce suspenso e o alarme sairia mudo.
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Alarme de despertador: rajadas de bips curtos em onda quadrada (mais "áspera"
// que uma senoide), quatro rodadas de 3 bips alternando dois tons agudos, como um
// despertador digital tocando.
// Volume alto de propósito: o celular costuma estar na bancada ou no bolso.
export function playRestDoneSound() {
  try {
    const ctx = getAudioCtx();
    const beepDur = 0.16;
    const gap = 0.08;
    const roundGap = 0.25;
    const beepsPerRound = 3;
    const rounds = 4;
    let t = ctx.currentTime;
    for (let r = 0; r < rounds; r++) {
      for (let b = 0; b < beepsPerRound; b++) {
        alarmBeep(ctx, REST_ALARM_FREQS[b % 2], t, beepDur, REST_ALARM_GAIN);
        t += beepDur + gap;
      }
      t += roundGap;
    }
  } catch { /* som indisponível */ }
  vibratePattern([130, 90, 130, 90, 130, 220, 130, 90, 130, 90, 130]);
}

export function playWorkoutFinishedSound() {
  try {
    const ctx = getAudioCtx();
    // acorde ascendente de 3 notas para marcar a conclusão do treino
    tone(ctx, 523.25, ctx.currentTime, 0.18);
    tone(ctx, 659.25, ctx.currentTime + 0.15, 0.18);
    tone(ctx, 783.99, ctx.currentTime + 0.3, 0.5, 0.18);
  } catch { /* som indisponível */ }
  vibratePattern([120, 60, 120, 60, 250]);
}

// Bip curto e suave entre os movimentos da mobilidade (e na troca de lado):
// avisa sem assustar, já que a pessoa está parada alongando.
export function playStepSound() {
  try {
    const ctx = getAudioCtx();
    tone(ctx, 880, ctx.currentTime, 0.14, 0.2);
    tone(ctx, 1174.66, ctx.currentTime + 0.12, 0.22, 0.2);
  } catch { /* som indisponível */ }
  vibratePattern([90, 60, 90]);
}

// Troca de fase no corre/caminha: dois bips agudos para correr, um grave e
// longo para caminhar (dá para distinguir sem olhar a tela).
export function playRunCue(phase) {
  try {
    const ctx = getAudioCtx();
    if (phase === 'run') {
      tone(ctx, 1174.66, ctx.currentTime, 0.14, 0.3);
      tone(ctx, 1567.98, ctx.currentTime + 0.16, 0.2, 0.3);
    } else {
      tone(ctx, 660, ctx.currentTime, 0.35, 0.3);
    }
  } catch { /* som indisponível */ }
  vibratePattern(phase === 'run' ? [120, 60, 120] : [300]);
}

// Lembrete de hidratação no treino: duas notas descendentes, suaves, como uma
// gota — diferente do alarme do descanso para não confundir.
export function playHydrationSound() {
  try {
    const ctx = getAudioCtx();
    tone(ctx, 1046.5, ctx.currentTime, 0.12, 0.16);
    tone(ctx, 784, ctx.currentTime + 0.11, 0.2, 0.16);
  } catch { /* som indisponível */ }
  vibratePattern([200, 100, 200]);
}

// Aviso suave de troca de fase na respiração guiada: nota mais aguda ao inspirar,
// mais grave ao expirar e um toque curto ao segurar. Baixo de propósito, para
// guiar sem tirar a pessoa do relaxamento.
export function playBreathCue(phase) {
  try {
    const ctx = getAudioCtx();
    const freq = phase === 0 ? 523.25 : phase === 2 ? 392 : 466.16;
    tone(ctx, freq, ctx.currentTime, phase === 1 || phase === 3 ? 0.18 : 0.45, 0.08);
  } catch { /* som indisponível */ }
  vibratePattern([40]);
}
