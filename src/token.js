// token.js
export function getToken() {
  return localStorage.getItem("mistral_token") || "";
}

export function setToken(token) {
  if (typeof token === "string" && token.trim()) {
    localStorage.setItem("mistral_token", token.trim());
  }
}

export function clearToken() {
  localStorage.removeItem("mistral_token");
}

// Validation simple : assez long / non vide
export function isLikelyToken(t) {
  return typeof t === "string" && t.trim().length >= 15;
}
