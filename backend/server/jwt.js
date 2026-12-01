'use strict';
// JSON Web Tokens (RFC 7519), HS256 only, with Node's crypto — no dependencies.
//   sign({ sub: userId }, secret, ttlSeconds) → "header.payload.signature"
//   verify(token, secret) → payload, or null when the token is malformed, forged or expired
const crypto = require('crypto');

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const fromB64url = (s) => Buffer.from(s, 'base64url');
const HEADER = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

function hmac(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest();
}

function sign(claims, secret, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { ...claims, iat: now, exp: now + ttlSeconds, jti: crypto.randomBytes(12).toString('base64url') };
  const body = `${HEADER}.${b64url(JSON.stringify(payload))}`;
  return { token: `${body}.${b64url(hmac(body, secret))}`, payload };
}

function verify(token, secret) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(fromB64url(h).toString('utf8'));
    payload = JSON.parse(fromB64url(p).toString('utf8'));
  } catch { return null; }
  // Only HS256: never trust the token to choose the algorithm (e.g. "none")
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') return null;
  const expected = hmac(`${h}.${p}`, secret);
  const given = fromB64url(s);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload || typeof payload.sub !== 'string' || typeof payload.exp !== 'number' || payload.exp <= now) return null;
  if (typeof payload.iat === 'number' && payload.iat > now + 60) return null; // issued in the future
  return payload;
}

module.exports = { sign, verify };
