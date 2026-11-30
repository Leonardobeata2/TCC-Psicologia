const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validEmail = (email) => typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email);

// Aceita DDD + número (10 ou 11 dígitos), com ou sem +55. Devolve "(11) 91234-5678" ou null.
function normalizePhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
  if (digits.length !== 10 && digits.length !== 11) return null;
  if (digits[0] === '0') return null;
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  return `(${ddd}) ${rest.slice(0, rest.length - 4)}-${rest.slice(-4)}`;
}

const validName = (name) => typeof name === 'string' && name.length >= 3 && name.length <= 120;

// bcrypt só considera os 72 primeiros bytes; limitar evita senhas gigantes (DoS) e truncamento silencioso.
const validPassword = (password) => typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72;

module.exports = { validEmail, normalizePhone, validName, validPassword };
