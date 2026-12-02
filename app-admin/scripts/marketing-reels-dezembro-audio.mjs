// Áudio dos Reels de dezembro, feito sob medida para cada vídeo: trilha com o clima de cada trecho e efeitos
// sincronizados com as cenas (tempos em segundos, os mesmos de marketing-reels-dezembro.mjs). Tudo sintetizado
// aqui, sem música nem som de terceiros.
const SR = 44100;
const TAU = Math.PI * 2;

const midi = n => 440 * 2 ** ((n - 69) / 12);
const sine = p => Math.sin(TAU * p);
const triangle = p => 1 - 4 * Math.abs((p % 1) - 0.5);
const square = p => ((p % 1) < 0.5 ? 1 : -1);
const saw = p => 2 * (p % 1) - 1;

function mixer(seconds) {
  const out = new Float32Array(Math.ceil(seconds * SR));
  let seed = 7;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
  // Soma um som que dura `len` a partir de `at`; fn recebe o tempo local.
  const add = (at, len, fn) => {
    const i0 = Math.max(0, Math.floor(at * SR));
    const n = Math.floor(len * SR);
    for (let i = 0; i < n && i0 + i < out.length; i += 1) {
      const t = i / SR;
      out[i0 + i] += fn(t) * Math.min(1, t / 0.004) * Math.min(1, (len - t) / 0.012);
    }
  };
  // Nota com frequência fixa ou que desliza (função do tempo).
  const tone = (at, len, freq, amp, { wave = sine, decay = 0, vibrato = 0 } = {}) => {
    let phase = 0;
    add(at, len, t => {
      const f = typeof freq === 'function' ? freq(t) : freq;
      phase += (f * (1 + vibrato * Math.sin(TAU * 6 * t))) / SR;
      return wave(phase) * amp * Math.exp(-t * decay);
    });
  };
  // Ruído: `smooth` perto de 1 abafa (grave); `high` deixa só o agudo.
  const hiss = (at, len, amp, { decay = 0, smooth = 0, high = false, shape = null } = {}) => {
    let low = 0;
    add(at, len, t => {
      const x = noise();
      low = low * smooth + x * (1 - smooth);
      return (high ? x - low : low) * amp * (shape ? shape(t) : Math.exp(-t * decay));
    });
  };

  const fx = {
    kick: (at, amp = 0.7) => tone(at, 0.25, t => 45 + 110 * Math.exp(-t * 35), amp, { decay: 14 }),
    snare: (at, amp = 0.22) => {
      hiss(at, 0.18, amp, { decay: 22, smooth: 0.2 });
      tone(at, 0.12, 190, amp * 0.6, { decay: 30 });
    },
    hat: (at, amp = 0.08) => hiss(at, 0.06, amp, { decay: 70, smooth: 0.7, high: true }),
    pop: (at, note = 76) => tone(at, 0.14, t => midi(note) * (1 + 0.6 * Math.exp(-t * 60)), 0.35, { decay: 28 }),
    click: at => {
      hiss(at, 0.03, 0.4, { decay: 150, high: true, smooth: 0.5 });
      tone(at, 0.05, 1900, 0.25, { decay: 90 });
    },
    ding: (at, note = 88, amp = 0.28) => [0, 12.02, 19.1].forEach((h, i) => tone(at, 1.1, midi(note + h), amp / (i * 1.6 + 1), { decay: 4 + i * 2 })),
    success: at => [72, 76, 79, 84].forEach((n, i) => fx.ding(at + i * 0.09, n, 0.22)),
    whoosh: (at, len = 0.45) => hiss(at, len, 0.35, { smooth: 0.85, shape: t => Math.sin((Math.PI * t) / len) ** 2 }),
    impact: at => {
      tone(at, 0.9, t => 38 + 60 * Math.exp(-t * 9), 0.85, { decay: 4 });
      hiss(at, 0.4, 0.3, { decay: 10, smooth: 0.9 });
    },
    heartbeat: at => {
      fx.kick(at, 0.6);
      fx.kick(at + 0.22, 0.4);
    },
    step: (at, amp = 0.2) => hiss(at, 0.09, amp * 3, { decay: 45, smooth: 0.93 }),
    clank: (at, base = 520) => [1, 2.76, 5.4, 8.9].forEach((m, i) => tone(at, 0.5, base * m, 0.22 / (i + 1), { decay: 11 + i * 5 })),
    buzzer: at => {
      tone(at, 0.65, 138, 0.2, { wave: square });
      tone(at, 0.65, 146, 0.2, { wave: square });
    },
    crash: at => {
      hiss(at, 0.9, 0.35, { decay: 5, smooth: 0.3 });
      [0, 0.09, 0.21, 0.38].forEach((d, i) => fx.clank(at + d, 360 + i * 90));
    },
    cricket: at => [0, 0.065, 0.13, 0.195].forEach(d => tone(at + d, 0.045, 4300, 0.2, { decay: 20 })),
    notify: (at, up = true) => {
      fx.ding(at, up ? 81 : 86, 0.2);
      fx.ding(at + 0.11, up ? 86 : 81, 0.2);
    },
    shutter: at => {
      fx.click(at);
      fx.click(at + 0.13);
      hiss(at + 0.02, 0.1, 0.25, { decay: 30, high: true, smooth: 0.6 });
    },
    // Trombone triste: três notas caindo e a última escorregando.
    womp: at => [58, 57, 56].forEach((n, i) => {
      const last = i === 2;
      tone(at + i * 0.28, last ? 0.9 : 0.25, t => midi(n) * (last ? 1 - 0.05 * t : 1), 0.18, { wave: saw, vibrato: last ? 0.02 : 0.004, decay: 1.2 });
    }),
    // Apito de êmbolo acompanhando o traço do desenho.
    slide: (at, len, from, to, wobble = 0) => tone(at, len, t => midi(from + (to - from) * (t / len) + wobble * Math.sin(t * 11)), 0.17, { wave: triangle }),
  };

  // Trecho de música: acordes (um por compasso), baixo, melodia em arpejo e bateria conforme o clima.
  const music = (from, to, { bpm, chords, drums = null, arp = 0, pad = 0.05, bass = 0.16 }) => {
    const beat = 60 / bpm;
    for (let b = 0; from + b * beat < to - 0.02; b += 1) {
      const at = from + b * beat;
      const chord = chords[Math.floor(b / 4) % chords.length];
      if (b % 4 === 0 && pad) chord.forEach(n => tone(at, Math.min(beat * 4, to - at), midi(n), pad, { vibrato: 0.003, decay: 0.35 }));
      if (bass) tone(at, Math.min(beat * 0.85, to - at), midi(chord[0] - 24), bass, { wave: triangle, decay: 3 });
      if (arp) [0, 0.5].forEach((half, j) => tone(at + half * beat, beat * 0.45, midi(chord[(b * 2 + j) % chord.length] + 12), arp, { wave: triangle, decay: 11 }));
      if (drums) {
        const run = drums === 'run';
        if (run || b % 2 === 0) fx.kick(at, run ? 0.55 : 0.42);
        if (b % 2 === 1) fx.snare(at, run ? 0.2 : 0.14);
        fx.hat(at + beat / 2);
        if (run) {
          fx.hat(at + beat / 4, 0.05);
          fx.hat(at + (beat * 3) / 4, 0.05);
        }
      }
    }
  };

  return { out, tone, music, fx };
}

const MINOR = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
const MAJOR = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]];

const TRACKS = {
  // Suspense, revelação, corrida e vitória.
  fantasma: ({ fx, music, tone }) => {
    tone(0, 6, midi(33), 0.16, { vibrato: 0.01 });
    tone(0, 6, t => midi(69) + t * 6, 0.025, { vibrato: 0.015 });
    [0.3, 1.2, 2.1, 2.9].forEach(fx.heartbeat);
    fx.impact(3.5);
    [4.4, 5.2].forEach(fx.heartbeat);
    music(6, 10, { bpm: 100, chords: MINOR, arp: 0.08, pad: 0.035 });
    fx.click(8.2);
    fx.whoosh(9.6);
    music(10, 17, { bpm: 150, chords: MINOR, drums: 'run', arp: 0.07, pad: 0.03 });
    for (let t = 10; t < 17; t += 0.4) fx.step(t + 0.2, 0.16);
    fx.notify(10.8, false);
    fx.pop(12.4, 74);
    fx.success(14.4);
    fx.success(17.3);
    music(17.3, 25, { bpm: 120, chords: MAJOR, drums: 'beat', arp: 0.09 });
    fx.pop(18.2);
    fx.ding(21.8);
  },

  // Confiança, repetição, silêncio com grilos, descoberta e trombone triste.
  'peito-perna': ({ fx, music }) => {
    music(0, 3, { bpm: 108, chords: MAJOR, arp: 0.1, pad: 0.04 });
    music(3, 6.8, { bpm: 108, chords: [MAJOR[0]], drums: 'beat', arp: 0.07 });
    [3.4, 4.0, 4.6, 5.2].forEach((t, i) => fx.pop(t, 72 + i));
    [7.4, 8.1, 8.8, 9.4].forEach(fx.cricket);
    fx.whoosh(9.7);
    music(10, 15, { bpm: 112, chords: MAJOR, drums: 'beat', arp: 0.08 });
    [10.3, 10.55, 10.8, 11.05, 11.3].forEach((t, i) => fx.pop(t, 69 + i * 3));
    fx.impact(15.3);
    fx.notify(15.5, false);
    music(16, 19, { bpm: 90, chords: MINOR, arp: 0.06 });
    fx.womp(19.15);
    fx.impact(19.85);
    music(22, 25.4, { bpm: 112, chords: MAJOR, drums: 'beat', arp: 0.09 });
    fx.ding(22.3);
  },

  // Relógio na conta, anilhas batendo, buzina de erro e acerto.
  anilhas: ({ fx, music, tone }) => {
    for (let t = 0; t < 4.4; t += 0.5) tone(t, 0.06, t % 1 ? 900 : 1200, 0.22, { decay: 60 });
    music(0, 4.5, { bpm: 90, chords: MINOR, pad: 0.02, bass: 0.1, arp: 0.04 });
    [0.8, 1.8, 2.8].forEach((t, i) => fx.pop(t, 70 + i * 2));
    [4.6, 4.8, 5.0].forEach((t, i) => fx.clank(t, 430 + i * 60));
    fx.buzzer(5.7);
    fx.crash(6.4);
    music(8, 12, { bpm: 100, chords: MAJOR, arp: 0.08 });
    fx.click(10);
    [12.4, 12.7, 13.0].forEach((t, i) => fx.clank(t, 520 + i * 80));
    fx.success(13.2);
    music(13.2, 24, { bpm: 118, chords: MAJOR, drums: 'beat', arp: 0.08 });
    fx.ding(20.8);
  },

  // Chuva de notificações e depois tudo organizado.
  personal: ({ fx, music, tone }) => {
    [0.3, 0.85, 1.4, 1.95, 2.5, 2.8, 3.05, 3.25, 3.4, 3.52, 3.62].forEach((t, i) => fx.notify(t, i % 2 === 0));
    tone(0, 4, t => midi(45 + t * 3), 0.07, { wave: saw });
    fx.impact(4);
    fx.whoosh(6.7);
    music(7, 21.4, { bpm: 96, chords: MAJOR, drums: 'beat', arp: 0.07, pad: 0.055 });
    fx.notify(8.6);
    fx.click(15.3);
    fx.success(15.55);
    fx.ding(18.3);
  },

  // Brincalhão: apito acompanhando cada desenho, foto do cartão e chamada animada.
  desenho: ({ fx, music }) => {
    music(0, 12.5, { bpm: 104, chords: MAJOR, pad: 0.02, arp: 0.09, bass: 0.14 });
    fx.slide(0.05, 2.75, 62, 79, 1);
    fx.ding(2.9);
    fx.pop(3.6, 76);
    fx.pop(6.2, 79);
    fx.slide(6.2, 1.7, 67, 81, 2);
    fx.pop(9.2, 83);
    fx.slide(9.2, 2.35, 60, 76, 5);
    fx.shutter(12.7);
    music(12.5, 25.4, { bpm: 120, chords: MAJOR, drums: 'beat', arp: 0.08 });
    fx.pop(18.7);
    fx.ding(22.3);
  },
};

// WAV mono 16 bits, com saturação leve nos picos e saída suave.
export function reelWav(name, seconds) {
  const mix = mixer(seconds);
  TRACKS[name](mix);
  const { out } = mix;
  const wav = Buffer.alloc(44 + out.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + out.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(out.length * 2, 40);
  for (let i = 0; i < out.length; i += 1) {
    const fade = Math.min(1, (seconds - i / SR) / 0.8);
    wav.writeInt16LE(Math.round(Math.tanh(out[i]) * fade * 32000), 44 + i * 2);
  }
  return wav;
}
