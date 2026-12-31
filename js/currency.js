import { locale } from './i18n.js';

export const CURRENCIES = ['BRL', 'USD', 'EUR', 'GBP', 'ARS'];

// Taxas estáticas relativas ao BRL (1 unidade da moeda em BRL).
// Substituir por API de câmbio na etapa de conversão.
const RATES = { BRL: 1, USD: 5.4, EUR: 5.9, GBP: 6.9, ARS: 0.0055 };

const BASE_KEY = 'planeja.currency';

export function getBaseCurrency() {
  const c = localStorage.getItem(BASE_KEY);
  return CURRENCIES.includes(c) ? c : 'BRL';
}

export function setBaseCurrency(c) {
  if (CURRENCIES.includes(c)) localStorage.setItem(BASE_KEY, c);
}

export function unitsToCents(v) {
  return Math.round(Number(v || 0) * 100);
}

export function toBaseCents(cents, currency) {
  const from = RATES[currency] ?? 1;
  const base = RATES[getBaseCurrency()] ?? 1;
  return Math.round((Number(cents) || 0) * from / base);
}

export function formatMoney(cents, currency = getBaseCurrency()) {
  const nf = new Intl.NumberFormat(locale(), { style: 'currency', currency });
  return nf.format((Number(cents) || 0) / 100);
}

export function createMoneyInput(initialCents = 0) {
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.className = 'money-input';

  let cents = Math.round(Number(initialCents) || 0);
  const fmt = new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function render() {
    input.value = fmt.format(cents / 100);
  }

  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '').slice(0, 12);
    cents = digits ? parseInt(digits, 10) : 0;
    render();
  });

  input.addEventListener('focus', () => input.select());

  render();
  return {
    el: input,
    getCents: () => cents,
    setCents: (v) => { cents = Math.round(Number(v) || 0); render(); },
  };
}
