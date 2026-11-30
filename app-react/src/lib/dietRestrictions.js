import { t } from './i18n';

// Restrições alimentares: filtram as refeições sugeridas e os alimentos que o app
// propõe para fechar a proteína. Ficam na conta (user_metadata.dietRestrictions).
// O filtro é por palavras do nome do alimento: pega o comum (frango, queijo, pão),
// não substitui ler o rótulo, e quem tem alergia ou doença celíaca deve conferir sempre.
export const RESTRICTION_KEYS = ['vegetariano', 'vegano', 'sem_lactose', 'sem_gluten'];

export const RESTRICTION_LABEL = {
  vegetariano: () => t('Vegetariano (sem carnes e peixes)'),
  vegano: () => t('Vegano (nada de origem animal)'),
  sem_lactose: () => t('Sem lactose (sem leite e derivados)'),
  sem_gluten: () => t('Sem glúten (sem trigo, aveia, centeio e cevada)'),
};

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const MEAT = /\b(frango|galinha|carne|bovin[oa]|boi|patinho|alcatra|acem|picanha|fraldinha|costela|porco|suin[oa]|lombo|bacon|presunto|peru|linguica|salsicha|mortadela|hamburguer|bife|peixe|tilapia|salmao|atum|sardinha|bacalhau|camarao|merluza|pescada|cordeiro|carneiro|cabrito|pato|rabada|figado|moela|charque|feijoada|bolonhesa|prato feito)\b/;
const DAIRY = /\b(leite|queijo|iogurte|requeijao|manteiga|whey|caseina|cottage|mucarela|mozarela|ricota|minas|parmesao|cream cheese|creme de leite|nata|coalhada|kefir|sorvete|brigadeiro|chantilly|petit suisse)\b/;
const PLANT_DAIRY = /(leite|bebida|manteiga|iogurte|queijo)( vegetal)? (de )?(coco|soja|amendoa|amendoim|aveia|castanha|arroz|cacau)|bebida vegetal|leite vegetal|queijo vegano/;
const EGG = /\b(ovo|ovos|omelete|crepioca|albumina|maionese|gema|clara)\b/;
const ANIMAL_OTHER = /\b(mel|gelatina|banha)\b/;
const GLUTEN = /\b(pao|paes|macarrao|espaguete|massa|lasanha|aveia|granola|biscoito|bolacha|cream cracker|bolo|torrada|trigo|centeio|cevada|cerveja|pizza|pastel|esfiha|tortilha|wrap|cuscuz marroquino|bisnaguinha|croissant|empada|coxinha|nhoque|malte|empanado|milanesa)\b/;
const GLUTEN_FREE = /pao de queijo/;

// Este alimento não cabe em alguma das restrições?
export function violates(name, restrictions = []) {
  if (!restrictions?.length) return false;
  const n = norm(name);
  const vegan = restrictions.includes('vegano');
  const vegetarian = vegan || restrictions.includes('vegetariano');
  const dairy = DAIRY.test(n) && !PLANT_DAIRY.test(n);
  if (vegetarian && MEAT.test(n)) return true;
  if (vegan && (dairy || EGG.test(n) || ANIMAL_OTHER.test(n))) return true;
  if (restrictions.includes('sem_lactose') && dairy) return true;
  if (restrictions.includes('sem_gluten') && GLUTEN.test(n) && !GLUTEN_FREE.test(n)) return true;
  return false;
}

// Só as chaves conhecidas, sem repetir.
export function normalizeRestrictions(list) {
  return [...new Set((Array.isArray(list) ? list : []).filter(k => RESTRICTION_KEYS.includes(k)))];
}

export function readRestrictions(md = {}) {
  return normalizeRestrictions(md?.dietRestrictions);
}

// Alimentos da lista que cabem nas restrições (food: { label } ou { ptName } ou { name }).
export function filterFoods(foods, restrictions) {
  if (!restrictions?.length) return foods;
  return (foods || []).filter(f => !violates(f.label || f.ptName || f.name, restrictions));
}

// Um modelo de refeição só entra se nenhum dos itens violar. items: [[nome, gramas, papel], ...].
export function templateAllowed(template, restrictions) {
  return !restrictions?.length || template.items.every(([name]) => !violates(name, restrictions));
}
