const THEME_KEY = 'planeja.theme';
const ALERTS_KEY = 'planeja.alertsEnabled';
const BEFORE_KEY = 'planeja.alertDaysBefore';
const AFTER_KEY = 'planeja.alertDaysAfter';
const HIST_KEY = 'planeja.historyDays';

export function getThemeSetting() {
  const v = localStorage.getItem(THEME_KEY);
  return ['light', 'dark', 'black', 'system'].includes(v) ? v : 'system';
}

export function setThemeSetting(v) {
  if (!['light', 'dark', 'black', 'system'].includes(v)) return;
  localStorage.setItem(THEME_KEY, v);
  applyTheme();
}

export function applyTheme() {
  const setting = getThemeSetting();
  let theme = setting;
  if (setting === 'system') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = theme;
}

export function initTheme() {
  applyTheme();
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (mq.addEventListener) {
    mq.addEventListener('change', () => {
      if (getThemeSetting() === 'system') applyTheme();
    });
  }
}

export function getAlertsEnabled() {
  const v = localStorage.getItem(ALERTS_KEY);
  return v === null ? true : v === '1';
}

export function setAlertsEnabled(v) {
  localStorage.setItem(ALERTS_KEY, v ? '1' : '0');
}

export function getAlertDaysBefore() {
  const v = Number(localStorage.getItem(BEFORE_KEY));
  return Number.isFinite(v) && v >= 0 ? v : 3;
}

export function setAlertDaysBefore(v) {
  localStorage.setItem(BEFORE_KEY, String(Math.max(0, Number(v) || 0)));
}

export function getAlertDaysAfter() {
  const v = Number(localStorage.getItem(AFTER_KEY));
  return Number.isFinite(v) && v >= 0 ? v : 3;
}

export function setAlertDaysAfter(v) {
  localStorage.setItem(AFTER_KEY, String(Math.max(0, Number(v) || 0)));
}

export function getHistoryDays() {
  const v = Number(localStorage.getItem(HIST_KEY));
  return [30, 60, 90].includes(v) ? v : 90;
}

export function setHistoryDays(v) {
  const n = Number(v);
  if ([30, 60, 90].includes(n)) localStorage.setItem(HIST_KEY, String(n));
}
