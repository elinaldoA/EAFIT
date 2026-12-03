// GIFs próprios da EAFIT (public/gifs/<arquivo>.gif) por nome de exercício.
// Têm prioridade sobre vídeo, YouTube e os 2 quadros do Free Exercise DB
// (ver getExerciseMedia em exerciseMedia.js); só a mídia enviada pelo admin
// ganha deles. Não entram no precache do service worker.
export const EXERCISE_GIFS = {
  'Abdominal Polia (Corda)': 'Abdominal Polia (Corda)',
  'Crucifixo Máquina': 'Crucifixo Máquina',
  'Desenvolvimento com Barra': 'Desenvolvimento com barra',
  'Prancha com Peso': 'Prancha com Peso',
  'Remada baixa triangulo': 'Remada baixa triangulo',
  'Rosca Martelo Alternada': 'Rosca Martelo Alternada',
  'Cardio — Esteira Inclinada': 'Cardio — Esteira Inclinada',
  'Face Pull': 'Face Pull',
  'Pulldown Neutro (Triângulo)': 'Pulldown Neutro (Triângulo)',
  'Puxada Aberta Frente': 'Puxada Aberta Frente',
  'Remada Curvada com Barra': 'Remada Curvada com Barra',
  'Remada Unilateral com Halter': 'Remada Unilateral com Halter',
  'Rosca Direta Barra W': 'Rosca Direta Barra W',
  'Rosca Inversa com Barra': 'Rosca Inversa com Barra',
  'Elevação de Pernas Pendurado': 'Elevação de Pernas Pendurado',
  'Elevação Lateral com Halteres': 'Elevação lateral com halteres',
  'Supino Inclinado com Halteres': 'Supino Inclinado com Halteres',
  'Supino Reto com Barra': 'Supino Reto com Barra',
  'Tríceps Corda na Polia': 'Tríceps Corda na Polia',
  'Tríceps Testa com Barra W': 'Tríceps Testa com Barra W',
  'Afundo Búlgaro': 'Afundo Búlgaro',
  'Agachamento Livre': 'Agachamento Livre',
  'Cadeira Adutora': 'Cadeira Adutora',
  'Cadeira Extensora': 'Cadeira Extensora',
  'Cadeira Flexora (Deitado)': 'Cadeira Flexora (Deitado)',
  'Crucifixo Invertido': 'Crucifixo Invertido',
  'Crunch Invertido (banco)': 'Crunch Invertido (banco)',
  'Desenvolvimento Arnold': 'Desenvolvimento Arnold',
  'Elevação Pélvica': 'Elevação Pélvica',
  'Farmer Walk': 'Farmer Walk',
  'Leg Press 45°': 'Leg Press 45°',
  'Mesa Flexora (Sentado)': 'Mesa Flexora (Sentado)',
  'Panturrilha Sentado': 'Panturrilha Sentado',
  'Panturrilha em Pé (carga)': 'Panturrilha em Pé (carga)',
  'Panturrilha em Pé': 'Panturrilha em Pé',
  'Prancha Lateral com Elevação': 'Prancha Lateral com Elevação',
  'Remada Curvada com Halteres': 'Remada Curvada com Halteres',
  'Remada com Barra T': 'Remada com Barra T',
  'Romeno com Barra': 'Romeno com Barra',
  'Rosca Scott': 'Rosca Scott',
  'Stiff com Halteres': 'Stiff com Halteres',
  'Supino Reto com Halteres': 'Supino Reto com Halteres',
  'Tríceps Francês com Halter': 'Tríceps Francês com Halter',
  'Abdominal na Máquina': 'Abdominal na Máquina',
  'Cardio — Caminhada Leve': 'Cardio — Caminhada Leve',
  'Cardio — Escada': 'Cardio — Escada',
  'Cardio — HIIT Esteira': 'Cardio — HIIT Esteira',
  'Elevação de Pernas Deitado': 'Elevação de Pernas Deitado',
  'Prancha Frontal Estática': 'Prancha Frontal Estática',
  'Tesoura (Scissor Kicks)': 'Tesoura (Scissor Kicks)',
  'Russian Twist com Halter': 'Russian Twist com Halter',
  'Agachamento Sumô com Halter': 'Agachamento Sumô com Halter',
  'Afundo Búlgaro (foco glúteo)': 'Afundo Búlgaro (foco glúteo)',
  'Maior Alongamento do Mundo': 'Maior Alongamento do Mundo',
  'Balanço de Pernas Frontal': 'Balanço de pernas frontal',
  'Balanço de Pernas Lateral': 'Balanço de Pernas Lateral',
  'Afundo com Alcance Lateral': 'Afundo com Alcance Lateral',
  'Alongamento de Panturrilha na Parede': 'Alongamento de Panturrilha na Parede',
  'Alongamento de Flexor de Quadril Ajoelhado': 'Alongamento de Flexor de Quadril Ajoelhado',
  'Alongamento do Pombo': 'Alongamento do Pombo',
  'Alongamento de Adutores em Pé': 'Alongamento de Adutores em Pé',
  'Torção de Coluna Deitado': 'Torção de Coluna Deitado',
  'Respiração Diafragmática': 'Respiração Diafragmática',
  'Caminhada Abraçando o Joelho': 'Caminhada Abraçando o Joelho',
  'Caminhada do Soldado': 'Caminhada do Soldado',
  'Corrida com Calcanhar no Glúteo': 'Corrida com Calcanhar no Glúteo',
  'Corrida com Joelhos Altos': 'Corrida com Joelhos Altos',
  'Alongamento Afastado Sentado': 'Alongamento Afastado Sentado',
  'Alongamento de Glúteo (Figura 4)': 'Alongamento de Glúteo (Figura 4)',
  'Alongamento de Ombro Cruzado': 'Alongamento de Ombro Cruzado',
  'Alongamento de Posterior Deitado': 'Alongamento de Posterior Deitado',
  'Alongamento de Posterior Sentado': 'Alongamento de Posterior Sentado',
  'Alongamento de Quadríceps em Pé': 'Alongamento de Quadríceps em Pé',
  'Alongamento Lateral de Pescoço': 'Alongamento Lateral de Pescoço',
  'Alongamento Lateral de Tronco': 'Alongamento Lateral de Tronco',
  'Bicicleta no Solo': 'Bicicleta no Solo',
  'Roda (Ab Wheel)': 'Roda Abdominal (Ab Wheel)',
  'Roda Abdominal (Ab Wheel)': 'Roda Abdominal (Ab Wheel)',
  'Cachorro Olhando para Baixo': 'Cachorro Olhando para Baixo',
  'Gato-Vaca': 'Gato-Vaca',
  'Joelhos ao Peito Deitado': 'Joelhos ao Peito Deitado',
  'Postura da Cobra': 'Postura da Cobra',
  'Postura da Criança': 'Postura da Criança',
  'Minhoca (Inchworm)': 'Minhoca (Inchworm)',
  'Livro Aberto': 'Livro Aberto',
  'Círculos de Ombro': 'Círculos de Ombro',
  'Abraço e Abertura de Braços': 'Abraço e Abertura de Braços',
  'Círculos de Punho': 'Círculos de Punho',
  'Mobilidade de Quadril 90/90': 'Mobilidade de Quadril 90 90',
  'Mobilidade de Punho em 4 Apoios': 'Mobilidade de Punho em 4 Apoios',
  // Variações que reaproveitam o GIF de um exercício acima
  'Agachamento Livre (pausa no fundo)': 'Agachamento Livre',
  'Supino Reto com Barra (pausa no peito)': 'Supino Reto com Barra',
  'Puxada Alta na Polia (Pegada Aberta)': 'Puxada Aberta Frente',
  'HIIT na Esteira (Sprints)': 'Cardio — HIIT Esteira',
  'Cardio — Caminhada (6km/h)': 'Cardio — Caminhada Leve',
};

// Os GIFs mantêm o nome ao serem trocados; o ?v= faz o navegador buscar de novo.
// Subir o número sempre que um GIF for substituído por outro com o mesmo nome.
export const GIFS_VERSION = 8;

export const gifUrl = (file, base) => `${base}gifs/${encodeURIComponent(file)}.gif?v=${GIFS_VERSION}`;

// Mesmo exercício com GIF diferente conforme a técnica anotada na ficha
// (ex.: o 2º Crucifixo Máquina do dia, "Foco no encurtamento, pico de contração").
const GIF_VARIANTS = {
  'Crucifixo Máquina': [{ tecnica: /encurtamento/i, file: 'Crucifixo Máquina - foco encurtamento pico contração' }],
};

export function gifFileFor(key, tecnica) {
  const variant = GIF_VARIANTS[key]?.find(v => v.tecnica.test(tecnica || ''));
  return variant ? variant.file : EXERCISE_GIFS[key];
}
