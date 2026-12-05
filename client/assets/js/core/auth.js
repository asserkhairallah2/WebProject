import { api } from './api.js';

let cachedUser = undefined;

export async function getCurrentUser(force = false) {
  if (cachedUser !== undefined && !force) return cachedUser;
  try {
    const res = await api.get('/auth/me');
    cachedUser = res?.data?.user || null;
  } catch {
    cachedUser = null;
  }
  return cachedUser;
}

export function setCurrentUserCache(user) {
  cachedUser = user || null;
}

export async function logoutAndRedirect() {
  try {
    await api.post('/auth/logout');
  } catch {}
  cachedUser = null;
  window.location.href = '/';
}

export function redirectToLogin() {
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.href = `/login?next=${next}`;
}
