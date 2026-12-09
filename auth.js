// Auth helpers: scrypt password hashing + server-side session tokens.
const crypto = require('node:crypto');
const db = require('./db');

// Passwords: scrypt (built into Node's crypto) with a per-user random salt.
// Stored format: "scrypt:<salt hex>:<derived key hex>".
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

function verifyPassword(password, stored) {
  try {
    const [, saltHex, keyHex] = stored.split(':');
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.insertSession(token, userId, db.now());
  return token;
}

async function userFromRequest(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)sid=([a-f0-9]{64})/);
  if (!match) return null;
  const session = await db.findSession(match[1]);
  if (!session) return null;
  return (await db.findUserById(session.user_id)) || null;
}

function sessionCookie(token) {
  return `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 3600}`;
}

function clearSessionCookie() {
  return 'sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0';
}

module.exports = {
  hashPassword,
  verifyPassword,
  createSession,
  userFromRequest,
  sessionCookie,
  clearSessionCookie,
};
