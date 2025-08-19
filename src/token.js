const KEY = "mistral_token";

export function getToken() {
  try {
    return localStorage.getItem(KEY);
  } catch (e) {
    return null;
  }
}
export function setToken(value) {
  localStorage.setItem(KEY, value);
}
export function clearToken() {
  localStorage.removeItem(KEY);
}
