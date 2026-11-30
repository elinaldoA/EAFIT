import { decimal } from './i18n';

// Unidade de carga (Perfil → Ajustes do treino): o app guarda e calcula tudo em
// kg; a unidade só muda o que a pessoa vê e digita nas séries, nas sugestões e
// no resumo do treino. Gráficos e histórico seguem em kg.
export const KG_PER_LB = 0.45359237;

// kg → número na unidade escolhida (lb com 1 casa); null se não for número.
export function kgToUnit(kg, unit) {
  const n = Number(kg);
  if (kg === null || kg === '' || !Number.isFinite(n)) return null;
  return unit === 'lb' ? Math.round((n / KG_PER_LB) * 10) / 10 : n;
}

// O que a pessoa digitou na unidade escolhida → kg (3 casas, para 135 lb voltar a 135 lb).
export function unitToKg(value, unit) {
  const n = parseFloat(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return unit === 'lb' ? Math.round(n * KG_PER_LB * 1000) / 1000 : n;
}

// Texto do campo de carga a partir do valor guardado (kg): em kg não mexe em nada.
export function toInputText(kgText, unit) {
  if (unit !== 'lb' || kgText === '' || kgText == null) return kgText ?? '';
  const v = kgToUnit(parseFloat(kgText), 'lb');
  return v === null ? '' : String(v);
}

// Texto digitado → texto guardado (kg). Em kg devolve o próprio texto, como sempre foi.
export function toKgText(inputText, unit) {
  if (unit !== 'lb' || inputText === '' || inputText == null) return inputText ?? '';
  const kg = unitToKg(inputText, 'lb');
  return kg === null ? '' : String(kg);
}

// Carga para frases: "62,5" em kg, "137,8" em lb (separador do idioma).
export function fmtLoad(kg, unit) {
  const v = unit === 'lb' ? kgToUnit(kg, unit) : Number(kg);
  return Number.isFinite(v) ? decimal(v) : '–';
}

export const unitLabel = unit => (unit === 'lb' ? 'lb' : 'kg');
