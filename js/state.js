const KEY = 'planeja.viagemAtiva';

export function getActiveTripId() {
  const v = Number(localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function setActiveTripId(id) {
  if (id) localStorage.setItem(KEY, String(id));
  else localStorage.removeItem(KEY);
}
