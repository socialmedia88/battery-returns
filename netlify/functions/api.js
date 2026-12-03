'use strict';
/**
 * Secure gateway between the browser and Google Sheets (via Apps Script).
 *
 *  - Passwords are hashed with scrypt HERE (server side); only hashes reach the sheet.
 *  - Sessions are signed (HMAC-SHA256) HttpOnly + Secure + SameSite=Strict cookies.
 *  - The Apps Script URL and secret never leave this function.
 *  - Apps Script re-checks the user and role on every call (defence in depth).
 *
 * Environment variables (Netlify > Site configuration > Environment variables):
 *   APPS_SCRIPT_URL, APPS_SCRIPT_SECRET, SESSION_SECRET, SETUP_KEY (setup only)
 */
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const COOKIE = 'bms_session';
const SESSION_SECONDS = 12 * 60 * 60;
const MAX_BODY = 200 * 1024;
const APPS_TIMEOUT_MS = 9500;

// Actions that are passed straight through to Apps Script (which enforces roles).
const FORWARD = new Set(['init', 'createReturn', 'updateReturn', 'archiveReturn', 'restoreReturn', 'getActivity', 'saveSettings', 'saveStaff']);

/* ---------- small helpers ---------- */
const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

function sign(data, secret) {
  return b64u(crypto.createHmac('sha256', secret).update(data).digest());
}

function makeToken(user, secret) {
  const payload = b64u(JSON.stringify({ id: user.id, sv: user.sv, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }));
  return payload + '.' + sign(payload, secret);
}

function readToken(token, secret) {
  if (!token || token.indexOf('.') < 0) return null;
  const [payload, sig] = token.split('.');
  if (!safeEqual(sig || '', sign(payload, secret))) return null;
  try {
    const data = JSON.parse(fromB64u(payload).toString('utf8'));
    if (!data.id || !data.exp || data.exp < Date.now() / 1000) return null;
    return data;
  } catch (e) { return null; }
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

const sessionCookie = (value, maxAge) =>
  `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `s1$${salt.toString('hex')}$${key.toString('hex')}`;
}

async function verifyPassword(pw, stored) {
  const m = /^s1\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(stored || '');
  if (!m) return false;
  const key = await scrypt(pw, Buffer.from(m[1], 'hex'), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(key, Buffer.from(m[2], 'hex'));
}

const DUMMY_HASH = 's1$' + '0'.repeat(32) + '$' + '0'.repeat(128); // equalises timing for unknown users

function passwordProblem(pw) {
  if (typeof pw !== 'string') return 'Password is required.';
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain at least one letter and one number.';
  return null;
}

/* ---------- Apps Script bridge ---------- */
async function callApps(env, action, payload, user) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), APPS_TIMEOUT_MS);
  let res, text;
  try {
    res = await fetch(env.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ secret: env.secret, action, payload: payload || {}, user: user || null }),
      redirect: 'follow',
      signal: ctrl.signal
    });
    text = await res.text();
  } catch (e) {
    const err = new Error(e.name === 'AbortError'
      ? 'Google Sheets took too long to respond. Please try again.'
      : 'Could not reach Google Sheets. Please try again.');
    err.status = 504; err.code = 'UPSTREAM';
    throw err;
  } finally { clearTimeout(timer); }
  let json;
  try { json = JSON.parse(text); } catch (e) {
    const err = new Error('The Google Apps Script returned an unexpected response. Check that the web app is deployed with access set to "Anyone" and that APPS_SCRIPT_URL is the /exec URL.');
    err.status = 502; err.code = 'UPSTREAM';
    throw err;
  }
  if (!json.ok) {
    const err = new Error(json.error || 'Request failed');
    err.code = json.code || 'ERROR';
    err.details = json.details || null;
    err.status = ({ AUTH: 401, FORBIDDEN: 403, CONFLICT: 409, DUPLICATE: 409, VALIDATION: 400, BUSY: 503 })[err.code] || 500;
    throw err;
  }
  return json.data;
}

/* ---------- handler ---------- */
exports.handler = async (event) => {
  const baseHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  const reply = (status, obj, cookie) => ({
    statusCode: status,
    headers: cookie ? Object.assign({}, baseHeaders, { 'Set-Cookie': cookie }) : baseHeaders,
    body: JSON.stringify(obj)
  });
  const ok = (data, cookie) => reply(200, { ok: true, data }, cookie);
  const bad = (status, error, code, details) => reply(status, { ok: false, error, code: code || 'ERROR', details: details || null });

  try {
    if (event.httpMethod !== 'POST') return bad(405, 'Method not allowed');
    const h = {};
    Object.keys(event.headers || {}).forEach((k) => { h[k.toLowerCase()] = event.headers[k]; });

    // CSRF defences: custom header + same-origin check + JSON only (SameSite=Strict cookie as well)
    if (h['x-requested-with'] !== 'bms') return bad(403, 'Forbidden');
    if (h.origin) {
      let originHost = '';
      try { originHost = new URL(h.origin).host; } catch (e) { /* ignore */ }
      if (originHost !== h.host) return bad(403, 'Forbidden');
    }
    if (!String(h['content-type'] || '').includes('application/json')) return bad(415, 'JSON required');

    const env = {
      url: process.env.APPS_SCRIPT_URL, secret: process.env.APPS_SCRIPT_SECRET,
      session: process.env.SESSION_SECRET, setupKey: process.env.SETUP_KEY
    };
    const missing = [];
    if (!env.url) missing.push('APPS_SCRIPT_URL');
    if (!env.secret) missing.push('APPS_SCRIPT_SECRET');
    if (!env.session || env.session.length < 32) missing.push('SESSION_SECRET (min 32 chars)');
    if (missing.length) return bad(500, 'Server is not configured yet. Missing environment variable(s): ' + missing.join(', '), 'CONFIG');

    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
    if (raw.length > MAX_BODY) return bad(413, 'Request too large');
    let body;
    try { body = JSON.parse(raw || '{}'); } catch (e) { return bad(400, 'Invalid request'); }
    const action = String(body.action || '');
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};

    /* ----- public actions ----- */
    if (action === 'login') {
      const id = String(payload.username || '').trim().toLowerCase();
      const pw = String(payload.password || '');
      if (!/^[a-z0-9_.-]{2,30}$/.test(id) || !pw || pw.length > 200) return bad(401, 'Invalid username or password.', 'LOGIN');
      const acc = await callApps(env, 'authLookup', { id });
      if (acc.found && acc.locked) return bad(429, `Too many wrong attempts. Try again in about ${acc.lockedMinutes} minute(s).`, 'LOCKED');
      const valid = await verifyPassword(pw, acc.found && acc.hash ? acc.hash : DUMMY_HASH);
      if (!acc.found || !acc.hash || !acc.active || !valid) {
        if (acc.found && acc.hash && acc.active) {
          const r = await callApps(env, 'authResult', { id, success: false });
          if (r.locked) return bad(429, `Too many wrong attempts. Account locked for ${r.lockedMinutes} minutes.`, 'LOCKED');
        }
        return bad(401, 'Invalid username or password.', 'LOGIN');
      }
      const r = await callApps(env, 'authResult', { id, success: true });
      return ok({ id: r.id, name: r.name, role: r.role }, sessionCookie(makeToken({ id: r.id, sv: r.sv }, env.session), SESSION_SECONDS));
    }

    if (action === 'logout') return ok({ loggedOut: true }, sessionCookie('', 0));

    if (action === 'bootstrap') { // one-time creation of the four passwords
      if (!env.setupKey || env.setupKey.length < 16) return bad(403, 'Setup is disabled. Add a SETUP_KEY environment variable (16+ characters) to use it.', 'FORBIDDEN');
      if (!safeEqual(String(payload.setupKey || ''), env.setupKey)) return bad(403, 'Wrong setup key.', 'FORBIDDEN');
      const hashes = {};
      for (const id of Object.keys(payload.passwords || {})) {
        const pw = payload.passwords[id];
        if (!/^[a-z0-9_.-]{2,30}$/.test(id) || !pw) continue;
        const problem = passwordProblem(pw);
        if (problem) return bad(400, `${id}: ${problem}`, 'VALIDATION');
        hashes[id] = await hashPassword(pw);
      }
      if (!Object.keys(hashes).length) return bad(400, 'Enter at least one password.', 'VALIDATION');
      return ok(await callApps(env, 'bootstrap', { hashes }));
    }

    /* ----- everything below needs a valid session ----- */
    const token = parseCookies(h.cookie)[COOKIE];
    const sess = readToken(token, env.session);
    if (!sess) return reply(401, { ok: false, error: 'Please sign in.', code: 'AUTH' }, sessionCookie('', 0));
    const user = { id: sess.id, sv: sess.sv };

    try {
      if (FORWARD.has(action)) return ok(await callApps(env, action, payload, user));

      if (action === 'changePassword') {
        const problem = passwordProblem(payload.newPassword);
        if (problem) return bad(400, problem, 'VALIDATION');
        const acc = await callApps(env, 'authLookup', { id: user.id });
        if (!acc.found || !(await verifyPassword(String(payload.oldPassword || ''), acc.hash || DUMMY_HASH))) return bad(400, 'Your current password is incorrect.', 'VALIDATION');
        const out = await callApps(env, 'changePassword', { hash: await hashPassword(payload.newPassword) }, user);
        return ok({ changed: true }, sessionCookie(makeToken({ id: user.id, sv: out.sv }, env.session), SESSION_SECONDS));
      }

      if (action === 'resetPassword') {
        const problem = passwordProblem(payload.newPassword);
        if (problem) return bad(400, problem, 'VALIDATION');
        const out = await callApps(env, 'resetPassword', { targetId: String(payload.targetId || ''), hash: await hashPassword(payload.newPassword) }, user);
        // If the admin reset their own password, keep them signed in.
        if (String(payload.targetId) === user.id) return ok({ reset: true }, sessionCookie(makeToken({ id: user.id, sv: out.sv }, env.session), SESSION_SECONDS));
        return ok({ reset: true });
      }
    } catch (err) {
      if (err.code === 'AUTH') return reply(401, { ok: false, error: err.message, code: 'AUTH' }, sessionCookie('', 0));
      throw err;
    }

    return bad(400, 'Unknown action', 'VALIDATION');
  } catch (err) {
    if (err && err.status) return bad(err.status, err.message, err.code, err.details);
    console.error('Unhandled error:', err && err.stack ? err.stack : err);
    return bad(500, 'Unexpected server error. Please try again.');
  }
};

// exported for the local test-suite only
exports._test = { hashPassword, verifyPassword, makeToken, readToken, passwordProblem };
