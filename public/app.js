'use strict';
/* =====================================================================
 *  Battery Return Management System — browser application
 *  No secrets live here. All data goes through /api (Netlify Function),
 *  which talks to Google Sheets via Apps Script. Dates: DD-MM-YYYY (IST).
 * ===================================================================== */
(function () {

/* ---------- tiny helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESC_MAP[c]);
const pad = (n) => String(n).padStart(2, '0');
const uuid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const dash = (v) => (v === '' || v == null ? '<span class="muted">—</span>' : esc(v));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ICONS = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  plus: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
  truck: '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  package: '<path d="M16.5 9.4l-9-5.19M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  chart: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  warn: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  ext: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------- constants ---------- */
const STATUS_CLASS = {
  'Return Requested': 'red', 'Pickup Pending': 'red', 'Picked Up': 'orange', 'In Transit': 'orange', 'Courier Delivered': 'orange',
  'Received at Company': 'green', 'Testing Pending': 'purple', 'Under Repair': 'purple', 'Replacement Pending': 'red',
  'Refund Pending': 'red', 'Ready to Dispatch': 'blue', 'Dispatched to Customer': 'blue', 'Completed': 'green', 'Cancelled': 'grey'
};
const statusClass = (s) => STATUS_CLASS[s] || 'grey';
const GROUPS = {
  pickup: ['Return Requested', 'Pickup Pending'],
  transit: ['Picked Up', 'In Transit', 'Courier Delivered'],
  testing: ['Testing Pending'],
  repair: ['Under Repair', 'Replacement Pending', 'Refund Pending'],
  inhouse: ['Received at Company', 'Testing Pending', 'Under Repair', 'Replacement Pending', 'Refund Pending', 'Ready to Dispatch']
};
const GROUP_LABEL = { pickup: 'Pickup Pending', transit: 'In Transit', testing: 'Testing Pending', repair: 'Repair / Replacement / Refund Pending', inhouse: 'Received at company (in-house)' };
const CLOSED = ['Completed', 'Cancelled'];
const DANGEROUS = ['Physical Damage', 'Swollen Battery'];
const qs = (o) => '#/returns?' + Object.keys(o).map((k) => k + '=' + encodeURIComponent(o[k])).join('&');

const CARDS = [
  { label: 'Total Returns', color: 'navy', icon: 'package', href: '#/returns', hint: 'All active records', fn: () => true },
  { label: 'Pickup Pending', color: 'red', icon: 'warn', href: qs({ group: 'pickup' }), hint: 'Requested + pickup pending', fn: (r) => GROUPS.pickup.includes(r.status) },
  { label: 'In Transit', color: 'orange', icon: 'truck', href: qs({ group: 'transit' }), hint: 'Picked up / in transit / courier delivered', fn: (r) => GROUPS.transit.includes(r.status) },
  { label: 'Received at Company', color: 'green', icon: 'download', href: qs({ status: 'Received at Company' }), hint: 'Physically received', fn: (r) => r.status === 'Received at Company' },
  { label: 'Testing Pending', color: 'purple', icon: 'settings', href: qs({ status: 'Testing Pending' }), hint: 'Waiting for testing', fn: (r) => r.status === 'Testing Pending' },
  { label: 'Repair / Replacement Pending', color: 'purple', icon: 'settings', href: qs({ group: 'repair' }), hint: 'Under repair, replacement or refund pending', fn: (r) => GROUPS.repair.includes(r.status) },
  { label: 'Dispatched to Customer', color: 'blue', icon: 'send', href: qs({ status: 'Dispatched to Customer' }), hint: 'On the way back to customer', fn: (r) => r.status === 'Dispatched to Customer' },
  { label: 'Completed Returns', color: 'green', icon: 'check', href: qs({ status: 'Completed' }), hint: 'Fully closed', fn: (r) => r.status === 'Completed' },
  { label: 'Overdue Returns', color: 'red', icon: 'warn', href: qs({ overdue: 1 }), hint: 'Stuck longer than the overdue limit', fn: (r) => r._overdue }
];

const ALERT_TYPES = {
  safety: 'Safety inspection needed', overdue: 'Pending too long', transit: 'In transit for a long time',
  delivered: 'Courier delivered, not received', testing: 'Received, testing pending', replacement: 'Replacement pending', ready: 'Ready for dispatch'
};

const EDITABLE = ['requestDate', 'orderId', 'customerName', 'customerMobile', 'source', 'staffId', 'batteryModel', 'voltage', 'capacityAh', 'serialNo', 'quantity',
  'returnType', 'returnReason', 'courierPartner', 'awb', 'trackingUrl', 'status', 'expectedReceivingDate', 'actualReceivingDate', 'batteryCondition',
  'testingRemarks', 'resolutionType', 'resolutionStatus', 'finalResolution', 'outCourierPartner', 'outAwb', 'outTrackingUrl', 'dispatchDate', 'remarks'];

const EXPORT_COLS = [['returnId', 'Return ID'], ['requestDate', 'Return Request Date'], ['orderId', 'Order ID'], ['customerName', 'Customer Name'],
  ['customerMobile', 'Customer Mobile'], ['source', 'Return Source'], ['staffName', 'Staff Name'], ['batteryModel', 'Battery Model'],
  ['voltage', 'Voltage (V)'], ['capacityAh', 'Capacity (Ah)'], ['serialNo', 'Serial Number'], ['quantity', 'Quantity'], ['returnType', 'Return Type'],
  ['returnReason', 'Return Reason'], ['courierPartner', 'Courier Partner'], ['awb', 'Return AWB'], ['trackingUrl', 'Return Tracking URL'],
  ['status', 'Current Status'], ['expectedReceivingDate', 'Expected Receiving Date'], ['actualReceivingDate', 'Actual Receiving Date'],
  ['batteryCondition', 'Battery Condition'], ['testingRemarks', 'Testing Remarks'], ['resolutionType', 'Resolution Type'],
  ['resolutionStatus', 'Resolution Status'], ['finalResolution', 'Final Resolution'], ['outCourierPartner', 'Outgoing Courier'],
  ['outAwb', 'Outgoing AWB'], ['outTrackingUrl', 'Outgoing Tracking URL'], ['dispatchDate', 'Dispatch Date'], ['remarks', 'Remarks'],
  ['archived', 'Archived'], ['createdAt', 'Created At'], ['createdBy', 'Created By'], ['updatedAt', 'Updated At'], ['updatedBy', 'Updated By']];

/* ---------- state ---------- */
const S = {
  user: null, meta: null, settings: {}, staff: [], returns: [], activity: [], alerts: [],
  f: null, page: 1, pageSize: 25, route: null, lastSync: null, formReqId: null, formRec: null, formMode: 'add', pending: 0, listPage: null
};

/* ---------- API ---------- */
function apiError(msg, code, details) { const e = new Error(msg); e.code = code; e.details = details; return e; }
function progress(delta) {
  S.pending = Math.max(0, S.pending + delta);
  $('#progress').hidden = S.pending === 0;
}
async function api(action, payload, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
  progress(1);
  let res;
  try {
    res = await fetch('/.netlify/functions/api', {
      method: 'POST', credentials: 'same-origin', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bms' },
      body: JSON.stringify({ action, payload: payload || {} })
    });
  } catch (e) {
    throw apiError(e.name === 'AbortError' ? 'The request timed out. Please check your internet and try again.' : 'Cannot reach the server. Please check your internet connection.', 'NETWORK');
  } finally { clearTimeout(timer); progress(-1); }
  let data;
  try { data = await res.json(); } catch (e) { throw apiError('Unexpected response from server (' + res.status + '). Is the site deployed correctly?', 'BAD_RESPONSE'); }
  if (!data.ok) {
    if (data.code === 'AUTH' && S.user) sessionExpired();
    throw apiError(data.error || 'Request failed', data.code, data.details);
  }
  return data.data;
}

/* ---------- dates (DD-MM-YYYY, Asia/Kolkata) ---------- */
function istNow() {
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  return new Date(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second);
}
const fmtDMY = (d) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
const todayDMY = () => fmtDMY(istNow());
function parseDT(s) {
  const m = /^(\d{2})-(\d{2})-(\d{4})(?: (\d{2}):(\d{2}):(\d{2}))?$/.exec(s || '');
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
}
function validDMY(s) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s || '');
  if (!m) return false;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  return d.getFullYear() === +m[3] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] && +m[3] >= 2000;
}
const daysSince = (d) => (d ? Math.max(0, Math.floor((istNow() - d) / 86400000)) : 0);

/* ---------- data model ---------- */
const byId = (id) => S.returns.find((r) => r.returnId === id);
const staffName = (r) => { const s = S.staff.find((x) => x.id === r.staffId); return s ? s.name : r.staffName; };
const thresholds = () => ({
  overdue: Number(S.settings.OverdueDays) || 7, transit: Number(S.settings.TransitDays) || 10,
  delivered: Number(S.settings.DeliveredDays) || 2, testing: Number(S.settings.TestingDays) || 2
});

function decorate(r) {
  r._req = parseDT(r.requestDate);
  r._created = parseDT(r.createdAt);
  r._statusAt = parseDT(r.statusUpdatedAt) || r._created;
  r._open = !CLOSED.includes(r.status);
  r._dangerous = DANGEROUS.includes(r.batteryCondition);
  r._s = [r.returnId, r.orderId, r.customerName, r.customerMobile, r.serialNo, r.awb, r.outAwb, r.batteryModel].join(' ').toLowerCase();
  return r;
}
function computeFlags() {
  const t = thresholds(), alerts = [];
  S.returns.forEach((r) => {
    r._alerts = []; r._overdue = false; r._days = daysSince(r._statusAt);
    if (r.archived || !r._open) return;
    const d = r._days, add = (type, text) => { r._alerts.push(type); alerts.push({ type, id: r.returnId, text, days: d }); };
    if (r._dangerous) add('safety', `${r.batteryCondition} — inspect safely before handling`);
    if (d > t.overdue) { r._overdue = true; add('overdue', `${r.status} for ${d} days`); }
    if (['Picked Up', 'In Transit'].includes(r.status) && d > t.transit) add('transit', `${r.status} for ${d} days`);
    if (r.status === 'Courier Delivered' && d >= t.delivered) add('delivered', `Delivered ${d} day(s) ago — not marked received`);
    if (['Testing Pending', 'Received at Company'].includes(r.status) && d >= t.testing) add('testing', `${r.status} for ${d} day(s)`);
    if (r.status === 'Replacement Pending') add('replacement', 'Replacement is pending');
    if (r.status === 'Ready to Dispatch') add('ready', 'Ready to dispatch to customer');
  });
  S.alerts = alerts;
}
function setReturns(list) { S.returns = list.map(decorate); computeFlags(); updateBell(); }
function applyRecord(rec) {
  decorate(rec);
  const i = S.returns.findIndex((r) => r.returnId === rec.returnId);
  if (i >= 0) S.returns[i] = rec; else S.returns.push(rec);
  computeFlags(); updateBell();
}
const visible = () => S.returns.filter((r) => !r.archived);
const isAdmin = () => S.user && S.user.role === 'admin';

/* ---------- UI primitives ---------- */
function toast(msg, kind) {
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || 'info'); el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'error' ? 7000 : 3800);
}
function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> ${esc(label || 'Please wait…')}`; }
  else { btn.disabled = false; if (btn.dataset.old) btn.innerHTML = btn.dataset.old; }
}
let modalStack = [];
function openModal(html, opts) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${opts && opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  back.addEventListener('mousedown', (e) => { if (e.target === back) closeModal(); });
  $('#modalRoot').appendChild(back);
  modalStack.push(back);
  const f = $('input,select,textarea,button.btn-primary', back); if (f && !(opts && opts.noFocus)) f.focus();
  return back;
}
function closeModal() {
  const m = modalStack.pop(); if (m) m.remove();
  if (!modalStack.length && confirmResolver) { confirmResolver(false); confirmResolver = null; }
}
let confirmResolver = null;
function confirmBox({ title, message, okText, danger, input }) {
  return new Promise((resolve) => {
    confirmResolver = resolve;
    openModal(`<div class="modal-head"><h3>${esc(title)}</h3></div>
      <div class="modal-body"><p>${message}</p></div>
      <div class="modal-foot"><button class="btn" data-act="confirmNo">Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="confirmYes">${esc(okText || 'Confirm')}</button></div>`, { noFocus: true });
  });
}
function answerConfirm(v) { const r = confirmResolver; confirmResolver = null; const m = modalStack.pop(); if (m) m.remove(); if (r) r(v); }

const badge = (status) => `<span class="badge ${statusClass(status)}">${esc(status)}</span>`;
const srcTag = (s) => `<span class="src">${esc(s)}</span>`;

/* ---------- theme ---------- */
function applyTheme(t) {
  if (!t) { try { t = localStorage.getItem('bms_theme'); } catch (e) { /* ignore */ } }
  if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  $('#themeBtn').innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
}
function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('bms_theme', t); } catch (e) { /* preference only */ }
  applyTheme(t);
}

/* ---------- shell: nav, brand, bell ---------- */
const NAV = [
  ['dashboard', 'Dashboard', 'home'], ['returns', 'All Returns', 'list'], ['add', 'Add New Return', 'plus'], ['-'],
  ['amazon', 'Amazon Returns', 'package'], ['website', 'Website Returns', 'package'], ['direct', 'Direct Returns', 'package'], ['-'],
  ['in-transit', 'In Transit', 'truck'], ['received', 'Received Returns', 'download'], ['dispatched', 'Dispatched Returns', 'send'],
  ['completed', 'Completed Returns', 'check'], ['-'], ['reports', 'Reports', 'chart'], ['settings', 'Settings', 'settings'], ['logout', 'Logout', 'logout']
];
const PAGES = {
  dashboard: { title: 'Dashboard' },
  returns: { title: 'All Returns', list: true, preset: {} },
  amazon: { title: 'Amazon Returns', list: true, preset: { source: 'Amazon' }, lock: 'source' },
  website: { title: 'Website Returns', list: true, preset: { source: 'Website' }, lock: 'source' },
  direct: { title: 'Direct Returns', list: true, preset: { source: 'Direct' }, lock: 'source' },
  'in-transit': { title: 'In Transit', list: true, preset: { group: 'transit' } },
  received: { title: 'Received Returns', list: true, preset: { group: 'inhouse' } },
  dispatched: { title: 'Dispatched Returns', list: true, preset: { status: 'Dispatched to Customer' } },
  completed: { title: 'Completed Returns', list: true, preset: { status: 'Completed' } },
  add: { title: 'Add New Return' }, edit: { title: 'Edit Return' }, reports: { title: 'Reports' }, settings: { title: 'Settings' }
};
function buildNav() {
  $('#nav').innerHTML = NAV.map(([key, label, ic]) => {
    if (key === '-') return '<div class="nav-sep"></div>';
    if (key === 'logout') return `<a href="#" data-act="logout">${icon(ic)}<span>${label}</span></a>`;
    return `<a href="#/${key}" data-nav="${key}">${icon(ic)}<span>${label}</span></a>`;
  }).join('');
  $('#menuBtn').innerHTML = icon('menu'); $('#refreshBtn').innerHTML = icon('refresh'); $('#bellBtn').innerHTML = icon('bell');
}
function applyBrand() {
  const name = S.settings.CompanyName || 'Battery Returns', tag = S.settings.CompanyTagline || 'Return Management System';
  $('#brandName').textContent = name; $('#brandTag').textContent = tag; $('#loginBrand').textContent = name;
  document.title = name + ' — Returns';
  try { localStorage.setItem('bms_brand', name); } catch (e) { /* ignore */ }
}
function updateBell() {
  const n = S.alerts.length, c = $('#bellCount');
  c.hidden = n === 0; c.textContent = n > 99 ? '99+' : n;
  if (!$('#bellPanel').hidden) renderBell();
}
function renderBell() {
  const t = thresholds();
  let html = `<div class="bell-head">Alerts <span class="muted small">(overdue limit: ${t.overdue} days)</span></div>`;
  if (!S.alerts.length) html += '<div class="empty">🎉 No alerts. Everything is on track.</div>';
  Object.keys(ALERT_TYPES).forEach((type) => {
    const items = S.alerts.filter((a) => a.type === type);
    if (!items.length) return;
    html += `<div class="alert-group">${esc(ALERT_TYPES[type])} (${items.length})</div>`;
    html += items.slice(0, 25).map((a) => { const r = byId(a.id); return `<button class="alert-item" data-act="alertOpen" data-id="${esc(a.id)}"><b>${esc(a.id)} · ${esc(r ? r.customerName : '')}</b><span>${esc(a.text)}</span></button>`; }).join('');
    if (items.length > 25) html += `<div class="sub" style="padding:.4rem 1rem">+${items.length - 25} more</div>`;
  });
  $('#bellPanel').innerHTML = html;
}
function syncLabel() {
  if (!S.lastSync) return '';
  const d = S.lastSync;
  return 'Synced ' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + ' IST';
}

/* =====================================================================
 *  Dashboard
 * ===================================================================== */
function barRows(items, max) {
  return items.map((i) => `<div class="bar-row"><span>${esc(i.label)}</span><div class="bar"><span class="fill ${i.cls || ''}" style="width:${max ? Math.round(i.value / max * 100) : 0}%"></span></div><span class="v">${i.value}</span></div>`).join('');
}
function renderDashboard() {
  const rs = visible(), admin = isAdmin();
  const cards = CARDS.map((c) => `<button class="stat-card c-${c.color}" data-act="go" data-href="${esc(c.href)}">
      <div class="lbl"><span>${esc(c.label)}</span>${icon(c.icon)}</div><div class="num">${rs.filter(c.fn).length}</div><div class="hint">${esc(c.hint)}</div></button>`).join('');

  const att = Object.keys(ALERT_TYPES).map((t) => {
    const n = S.alerts.filter((a) => a.type === t).length;
    return n ? `<button class="att-chip ${t === 'safety' ? 'safety' : ''}" data-act="go" data-href="${qs({ alert: t })}">${t === 'safety' ? icon('warn') : ''}${esc(ALERT_TYPES[t])} <b>${n}</b></button>` : '';
  }).join('');

  const channels = S.meta.sources.map((s) => `<button class="mini" data-act="go" data-href="#/${s.toLowerCase()}"><div class="num">${rs.filter((r) => r.source === s).length}</div><div class="lbl">${esc(s)} returns</div></button>`).join('');

  const staffIds = admin ? S.staff.filter((s) => s.active || rs.some((r) => r.staffId === s.id)).map((s) => s.id) : [S.user.id];
  const staffItems = staffIds.map((id) => ({ label: (S.staff.find((s) => s.id === id) || { name: id }).name, value: rs.filter((r) => r.staffId === id).length, id }));
  const staffMax = Math.max(1, ...staffItems.map((i) => i.value));

  const stItems = S.meta.statuses.map((s) => ({ label: s, value: rs.filter((r) => r.status === s).length, cls: statusClass(s) }));
  const stMax = Math.max(1, ...stItems.map((i) => i.value));

  const now = istNow(), months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ y: d.getFullYear(), m: d.getMonth(), n: 0 }); }
  rs.forEach((r) => { if (!r._req) return; const m = months.find((x) => x.y === r._req.getFullYear() && x.m === r._req.getMonth()); if (m) m.n++; });
  const mMax = Math.max(1, ...months.map((m) => m.n));
  const mChart = `<div class="cols-chart">${months.map((m) => `<div class="col"><span class="n">${m.n}</span><div class="b" style="height:${Math.round(m.n / mMax * 140)}px"></div><span class="m">${MONTHS[m.m]} ${String(m.y).slice(2)}</span></div>`).join('')}</div>`;

  const act = S.activity.slice(0, 10).map((a) => `<li><span class="dot"></span><div><b>${a.returnId && a.returnId !== '-' ? `<a href="#" data-act="view" data-id="${esc(a.returnId)}">${esc(a.returnId)}</a>` : esc(a.returnId)}</b> — ${esc(a.action)}${a.next ? ` <span class="muted">(${a.prev ? esc(a.prev) + ' → ' : ''}${esc(a.next)})</span>` : ''}<div class="sub">by ${esc(a.staffName)} · ${esc(a.at)}</div></div></li>`).join('');

  $('#main').innerHTML = `
    <div class="page-head"><h2>${admin ? 'Business overview' : 'My returns overview'}</h2>
      <span class="muted small">${admin ? 'All staff, all channels' : 'Only your assigned records'} · overdue limit ${thresholds().overdue} days</span>
      <div class="actions"><a class="btn btn-primary" href="#/add">${icon('plus')} Add New Return</a></div></div>
    ${att ? `<div class="attention">${att}</div>` : ''}
    <div class="grid stat-grid">${cards}</div>
    <div class="grid two-col">
      <div class="card"><h3>Returns by channel</h3><div class="grid three-col">${channels}</div></div>
      <div class="card"><h3>${admin ? 'Staff-wise returns' : 'My returns'}</h3><div class="bars">${staffItems.map((i) => `<div class="bar-row"><a href="${qs({ staff: i.id })}">${esc(i.label)}</a><div class="bar"><span class="fill blue" style="width:${Math.round(i.value / staffMax * 100)}%"></span></div><span class="v">${i.value}</span></div>`).join('') || '<div class="muted">No data</div>'}</div></div>
    </div>
    <div class="grid two-col">
      <div class="card"><h3>Return status chart</h3><div class="bars">${barRows(stItems, stMax)}</div></div>
      <div class="card"><h3>Monthly return summary <span class="muted small">(by request date, last 6 months)</span></h3>${mChart}</div>
    </div>
    <div class="card"><h3>Recent return activity</h3>${act ? `<ul class="list">${act}</ul>` : '<div class="empty">No activity yet. Add your first return to get started.</div>'}</div>`;
}

/* =====================================================================
 *  Returns list (table, filters, pagination, quick status, export)
 * ===================================================================== */
function defaultFilters() { return { q: '', source: '', staff: '', status: '', courier: '', from: '', to: '', sort: 'new', archived: 'no', group: '', overdue: '', alert: '' }; }
function initFilters(route, page) {
  S.f = Object.assign(defaultFilters(), page.preset || {});
  if (route.name === 'returns') ['group', 'status', 'source', 'staff', 'overdue', 'alert'].forEach((k) => { if (route.params[k]) S.f[k] = route.params[k]; });
  S.page = 1;
}
function applyFilters(list, f) {
  const q = f.q.trim().toLowerCase(), from = validDMY(f.from) ? parseDT(f.from) : null, to = validDMY(f.to) ? parseDT(f.to) : null;
  const out = list.filter((r) => {
    if (f.archived === 'no' && r.archived) return false;
    if (f.archived === 'only' && !r.archived) return false;
    if (f.source && r.source !== f.source) return false;
    if (f.staff && r.staffId !== f.staff) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.group && !(GROUPS[f.group] || []).includes(r.status)) return false;
    if (f.overdue && !r._overdue) return false;
    if (f.alert && !(r._alerts || []).includes(f.alert)) return false;
    if (f.courier && r.courierPartner !== f.courier && r.outCourierPartner !== f.courier) return false;
    if (from && (!r._req || r._req < from)) return false;
    if (to && (!r._req || r._req > to)) return false;
    return !q || r._s.includes(q);
  });
  const key = (r) => [(r._req ? r._req.getTime() : 0), (r._created ? r._created.getTime() : 0)];
  out.sort((a, b) => { const x = key(a), y = key(b); const d = (y[0] - x[0]) || (y[1] - x[1]) || b.returnId.localeCompare(a.returnId); return f.sort === 'old' ? -d : d; });
  return out;
}
const opt = (list, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '') + list.map((v) => { const val = Array.isArray(v) ? v[0] : v, lab = Array.isArray(v) ? v[1] : v; return `<option value="${esc(val)}" ${String(val) === String(sel) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('');

function renderReturnsPage(page) {
  const f = S.f, admin = isAdmin(), locked = page.lock === 'source';
  $('#main').innerHTML = `
    <div class="page-head"><h2>${esc(page.title)}</h2><span class="muted small" id="countInfo"></span>
      <div class="actions">
        ${admin ? `<select id="fExpScope" style="width:auto" aria-label="Export scope"><option value="filtered">Export: filtered results</option><option value="all">Export: all records</option></select>
        <button class="btn" data-act="export" data-fmt="xlsx">${icon('download')} Excel</button><button class="btn" data-act="export" data-fmt="csv">${icon('download')} CSV</button>` : ''}
        <a class="btn btn-primary" href="#/add">${icon('plus')} Add New</a></div></div>
    <div id="chipsBox"></div>
    <div class="filters">
      <div class="f-search"><label for="fQ">Search</label><input id="fQ" type="search" placeholder="Order ID, Return ID, customer, mobile, serial, AWB…" value="${esc(f.q)}"></div>
      <div><label for="fSource">Channel</label><select id="fSource" ${locked ? 'disabled' : ''}>${opt(S.meta.sources, f.source, 'All channels')}</select></div>
      ${admin ? `<div><label for="fStaff">Staff</label><select id="fStaff">${opt(S.staff.map((s) => [s.id, s.name]), f.staff, 'All staff')}</select></div>` : ''}
      <div><label for="fStatus">Status</label><select id="fStatus">${opt(S.meta.statuses, f.status, 'All statuses')}</select></div>
      <div><label for="fCourier">Courier</label><select id="fCourier">${opt(S.meta.couriers, f.courier, 'All couriers')}</select></div>
      <div><label for="fFrom">From (DD-MM-YYYY)</label><input id="fFrom" class="date-input" inputmode="numeric" maxlength="10" placeholder="DD-MM-YYYY" value="${esc(f.from)}"></div>
      <div><label for="fTo">To (DD-MM-YYYY)</label><input id="fTo" class="date-input" inputmode="numeric" maxlength="10" placeholder="DD-MM-YYYY" value="${esc(f.to)}"></div>
      <div><label for="fSort">Sort</label><select id="fSort">${opt([['new', 'Newest first'], ['old', 'Oldest first']], f.sort)}</select></div>
      ${admin ? `<div><label for="fArch">Archived</label><select id="fArch">${opt([['no', 'Hide archived'], ['only', 'Only archived'], ['all', 'Include archived']], f.archived)}</select></div>` : ''}
      <div><label>&nbsp;</label><button class="btn btn-block" data-act="clearFilters">Clear filters</button></div>
    </div>
    <div id="tableWrap"></div>`;
  renderTable();
}
function renderChips() {
  const f = S.f, chips = [];
  if (f.group) chips.push(['group', 'Group: ' + (GROUP_LABEL[f.group] || f.group)]);
  if (f.overdue) chips.push(['overdue', 'Overdue returns only']);
  if (f.alert) chips.push(['alert', 'Alert: ' + (ALERT_TYPES[f.alert] || f.alert)]);
  $('#chipsBox').innerHTML = chips.length ? `<div class="chips">${chips.map((c) => `<span class="chip">${esc(c[1])}<button data-act="removeChip" data-k="${c[0]}" aria-label="Remove filter">×</button></span>`).join('')}</div>` : '';
}
function renderTable() {
  renderChips();
  const list = applyFilters(S.returns, S.f), total = list.length;
  const pages = Math.max(1, Math.ceil(total / S.pageSize));
  if (S.page > pages) S.page = pages;
  const slice = list.slice((S.page - 1) * S.pageSize, S.page * S.pageSize);
  const admin = isAdmin();
  $('#countInfo').textContent = `Showing ${total} of ${S.returns.filter((r) => !r.archived).length} records`;
  if (!total) {
    $('#tableWrap').innerHTML = `<div class="table-wrap"><div class="empty"><p><b>No returns found.</b></p><p>${S.returns.length ? 'Try clearing the filters.' : 'Click “Add New” to enter your first return.'}</p></div></div>`;
    return;
  }
  const head = ['Return / Date', 'Order ID', 'Customer', 'Channel', admin ? 'Staff' : null, 'Battery', 'Status (quick update)', 'Incoming shipment', 'Alerts', 'Actions'].filter(Boolean);
  $('#tableWrap').innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${slice.map(rowHtml).join('')}</tbody></table></div>
    <div class="pager"><div class="muted small">Page ${S.page} of ${pages}</div><div class="pages">${pagerButtons(pages)}</div>
    <div><label class="small muted" style="display:inline;margin-right:.4rem" for="fSize">Rows</label><select id="fSize" style="width:auto">${opt([10, 25, 50, 100], S.pageSize)}</select></div></div>`;
}
function pagerButtons(pages) {
  if (pages <= 1) return '';
  const set = new Set([1, pages, S.page, S.page - 1, S.page + 1, S.page - 2, S.page + 2]);
  const nums = Array.from(set).filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  let out = `<button class="btn btn-sm" data-act="page" data-page="${S.page - 1}" ${S.page === 1 ? 'disabled' : ''}>‹ Prev</button>`, last = 0;
  nums.forEach((n) => { if (n - last > 1) out += '<span class="muted">…</span>'; out += `<button class="btn btn-sm ${n === S.page ? 'on' : ''}" data-act="page" data-page="${n}">${n}</button>`; last = n; });
  return out + `<button class="btn btn-sm" data-act="page" data-page="${S.page + 1}" ${S.page === pages ? 'disabled' : ''}>Next ›</button>`;
}
function trackBtn(id, dir, courier, awb, url, label) {
  if (!awb && !url) return '';
  return `<button class="btn btn-sm track" data-act="track" data-id="${esc(id)}" data-dir="${dir}" title="Open ${esc(courier || 'courier')} tracking in a new tab">${icon('ext')} ${label || 'Track Shipment'}</button>`;
}
function rowHtml(r) {
  const admin = isAdmin();
  const statusCell = r.archived
    ? `<span class="badge grey">Archived</span> ${badge(r.status)}`
    : `<select class="status-select ${statusClass(r.status)}" data-change="quickStatus" data-id="${esc(r.returnId)}" aria-label="Status of ${esc(r.returnId)}">${S.meta.statuses.map((s) => `<option ${s === r.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
  const inc = r.awb || r.trackingUrl ? `<div>${esc(r.courierPartner || 'Courier ?')}</div><div class="sub">${esc(r.awb)}</div>${trackBtn(r.returnId, 'in', r.courierPartner, r.awb, r.trackingUrl)}` : '<span class="muted">—</span>';
  const out = r.outAwb || r.outTrackingUrl ? `<div class="sub" style="margin-top:.4rem">Outgoing: ${esc(r.outCourierPartner || '')} ${esc(r.outAwb)}</div>${trackBtn(r.returnId, 'out', r.outCourierPartner, r.outAwb, r.outTrackingUrl, 'Track outgoing')}` : '';
  const tags = [];
  if (r._dangerous) tags.push('<span class="badge solid-red">⚠ Safety check</span>');
  if (r._overdue) tags.push(`<span class="badge red">Overdue ${r._days}d</span>`);
  if (r.status === 'Courier Delivered' && (r._alerts || []).includes('delivered')) tags.push('<span class="badge orange">Not received yet</span>');
  if (r.batteryCondition && !r._dangerous) tags.push(`<span class="badge grey">${esc(r.batteryCondition)}</span>`);
  const acts = `<button class="btn btn-sm" data-act="view" data-id="${esc(r.returnId)}">View</button>` +
    (!r.archived ? `<a class="btn btn-sm" href="#/edit/${encodeURIComponent(r.returnId)}">Edit</a>` : '') +
    (admin ? (r.archived ? `<button class="btn btn-sm" data-act="restore" data-id="${esc(r.returnId)}">Restore</button>` : `<button class="btn btn-sm" data-act="archive" data-id="${esc(r.returnId)}">Archive</button>`) : '');
  return `<tr class="${r.archived ? 'archived' : ''} ${r._dangerous && r._open ? 'danger-row' : ''}">
    <td data-label="Return"><a class="rid" href="#" data-act="view" data-id="${esc(r.returnId)}">${esc(r.returnId)}</a><div class="sub">${esc(r.requestDate)}</div></td>
    <td data-label="Order ID">${dash(r.orderId)}<div class="sub">${esc(r.returnType)}</div></td>
    <td data-label="Customer">${esc(r.customerName)}<div class="sub">${esc(r.customerMobile)}</div></td>
    <td data-label="Channel">${srcTag(r.source)}</td>
    ${admin ? `<td data-label="Staff">${esc(staffName(r))}</td>` : ''}
    <td data-label="Battery">${esc(r.batteryModel)}<div class="sub">${[r.voltage ? r.voltage + 'V' : '', r.capacityAh ? r.capacityAh + 'Ah' : '', 'Qty ' + r.quantity].filter(Boolean).join(' · ')}</div>${r.serialNo ? `<div class="sub">S/N ${esc(r.serialNo)}</div>` : ''}</td>
    <td data-label="Status">${statusCell}<div class="sub">${r._days}d in this status</div></td>
    <td data-label="Incoming">${inc}${out}</td>
    <td data-label="Alerts"><div class="tags">${tags.join('') || '<span class="muted">—</span>'}</div></td>
    <td data-label="Actions"><div class="row-actions">${acts}</div></td></tr>`;
}

async function quickStatus(sel) {
  const id = sel.dataset.id, rec = byId(id);
  if (!rec) return;
  const old = rec.status, next = sel.value;
  if (next === old) return;
  if (next === 'Cancelled' && !(await confirmBox({ title: 'Cancel this return?', message: `Mark <b>${esc(id)}</b> as <b>Cancelled</b>? You can change the status again later.`, okText: 'Yes, cancel it', danger: true }))) { sel.value = old; return; }
  sel.disabled = true;
  try {
    const d = await api('updateReturn', { returnId: id, version: rec.version, changes: { status: next } });
    applyRecord(d.record);
    toast(`${id}: ${old} → ${next} — saved to Google Sheet ✓`, 'success');
  } catch (e) {
    sel.value = old;
    handleSaveError(e, id);
  } finally { refreshView(); }
}
async function handleSaveError(e, id) {
  if (e.code === 'CONFLICT') {
    toast(e.message, 'error');
    if (e.details && e.details.record) applyRecord(e.details.record);
  } else toast(e.message || 'Could not save. Nothing was changed.', 'error');
}
function refreshView() {
  const r = S.route; if (!r) return;
  const p = PAGES[r.name];
  if (r.name === 'dashboard') renderDashboard();
  else if (p && p.list && $('#tableWrap')) renderTable();
  else if (r.name === 'reports') renderReports();
}

/* ---------- archive / restore ---------- */
async function archiveRecord(id, archive) {
  const rec = byId(id); if (!rec) return;
  const ok = await confirmBox(archive
    ? { title: 'Archive this return?', message: `<b>${esc(id)}</b> (${esc(rec.customerName)}) will be hidden from lists and dashboard counts. <b>Nothing is deleted</b> — you can restore it anytime from “Archived”.`, okText: 'Archive', danger: true }
    : { title: 'Restore this return?', message: `<b>${esc(id)}</b> will appear in lists and dashboard counts again.`, okText: 'Restore' });
  if (!ok) return;
  try {
    const d = await api(archive ? 'archiveReturn' : 'restoreReturn', { returnId: id, version: rec.version });
    applyRecord(d.record); toast(`${id} ${archive ? 'archived' : 'restored'} — saved to Google Sheet ✓`, 'success'); refreshView();
  } catch (e) { handleSaveError(e, id); refreshView(); }
}

/* ---------- courier tracking (manual — no API, no fake status) ---------- */
function trackTarget(courier, awb, url) {
  if (url && /^https?:\/\//i.test(url)) return { url, copy: false };
  const tpl = S.settings['Track_' + courier];
  if (!tpl) return null;
  if (tpl.includes('{awb}')) return awb ? { url: tpl.replace('{awb}', encodeURIComponent(awb)), copy: false } : null;
  return { url: tpl, copy: !!awb };
}
function openTracking(courier, awb, url) {
  if (!awb && !url) { toast('No AWB number or tracking URL saved for this shipment.', 'warn'); return; }
  const t = trackTarget(courier, awb, url);
  if (!t) { toast('No tracking link for this courier. Save the Tracking URL on the return, or choose a courier.', 'warn'); return; }
  window.open(t.url, '_blank', 'noopener,noreferrer');
  if (t.copy && navigator.clipboard) navigator.clipboard.writeText(awb).then(() => toast(`AWB ${awb} copied — paste it on the courier website.`, 'info')).catch(() => {});
}
function trackRecord(id, dir) {
  const r = byId(id); if (!r) return;
  if (dir === 'out') openTracking(r.outCourierPartner, r.outAwb, r.outTrackingUrl); else openTracking(r.courierPartner, r.awb, r.trackingUrl);
}

/* ---------- detail modal ---------- */
function openDetail(id) {
  const r = byId(id); if (!r) { toast('Record not found. Try refreshing.', 'warn'); return; }
  const kv = (k, v) => `<div><div class="k">${esc(k)}</div><div class="v">${v}</div></div>`;
  const ship = (dir, title, c, awb, url) => `<div class="sec-title">${title}</div><div class="dl">${kv('Courier', dash(c))}${kv('AWB / Tracking No.', dash(awb))}${kv('Tracking URL', url && /^https?:\/\//i.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open saved link</a>` : dash(''))}</div>${trackBtn(r.returnId, dir, c, awb, url) || '<span class="muted small">No AWB or tracking URL saved yet.</span>'}`;
  const html = `<div class="modal-head"><h3>${esc(r.returnId)}</h3>${badge(r.status)} ${srcTag(r.source)}${r.archived ? '<span class="badge grey">Archived</span>' : ''}<button class="icon-btn x" data-act="closeModal" aria-label="Close">✕</button></div>
  <div class="modal-body">
    ${r._dangerous ? `<div class="safety">${icon('warn')}<div><b>SAFETY INSPECTION REQUIRED — ${esc(r.batteryCondition)}</b>Handle with care: keep away from heat and metal objects, do not charge, store in a fire-safe container and inspect before any testing.</div></div>` : ''}
    ${r._overdue ? `<div class="alert alert-warn">⏰ Overdue — this return has been “${esc(r.status)}” for ${r._days} days.</div>` : ''}
    <div class="sec-title" style="margin-top:0">Return</div>
    <div class="dl">${kv('Request date', dash(r.requestDate))}${kv('Order ID', dash(r.orderId))}${kv('Return type', dash(r.returnType))}${kv('Staff', dash(staffName(r)))}${kv('Reason', dash(r.returnReason))}${kv('Days in current status', r._days)}</div>
    <div class="sec-title">Customer</div><div class="dl">${kv('Name', dash(r.customerName))}${kv('Mobile', r.customerMobile ? `<a href="tel:${esc(r.customerMobile)}">${esc(r.customerMobile)}</a>` : dash(''))}</div>
    <div class="sec-title">Battery</div><div class="dl">${kv('Model', dash(r.batteryModel))}${kv('Voltage', dash(r.voltage ? r.voltage + ' V' : ''))}${kv('Capacity', dash(r.capacityAh ? r.capacityAh + ' Ah' : ''))}${kv('Serial number', dash(r.serialNo))}${kv('Quantity', r.quantity)}${kv('Condition', dash(r.batteryCondition))}</div>
    ${ship('in', 'Incoming shipment (customer → company)', r.courierPartner, r.awb, r.trackingUrl)}
    <div class="dl" style="margin-top:.8rem">${kv('Expected receiving date', dash(r.expectedReceivingDate))}${kv('Actual receiving date', dash(r.actualReceivingDate))}</div>
    <div class="sec-title">Testing &amp; resolution</div><div class="dl">${kv('Testing remarks', dash(r.testingRemarks))}${kv('Resolution type', dash(r.resolutionType))}${kv('Resolution status', dash(r.resolutionStatus))}${kv('Final resolution', dash(r.finalResolution))}</div>
    ${ship('out', 'Outgoing shipment (repaired / replacement → customer)', r.outCourierPartner, r.outAwb, r.outTrackingUrl)}
    <div class="dl" style="margin-top:.8rem">${kv('Dispatch date', dash(r.dispatchDate))}</div>
    <div class="sec-title">Remarks</div><p>${dash(r.remarks)}</p>
    <div class="sec-title">Record info</div><div class="dl">${kv('Created', dash(r.createdAt + ' by ' + r.createdBy))}${kv('Last updated', dash(r.updatedAt + ' by ' + r.updatedBy))}${kv('Version', r.version)}</div>
    <div class="sec-title">History</div><ul class="list" id="histList"><li class="muted">Loading history…</li></ul>
  </div>
  <div class="modal-foot">${!r.archived ? `<a class="btn btn-primary" href="#/edit/${encodeURIComponent(r.returnId)}" data-act="closeModal">Edit return</a>` : ''}<button class="btn" data-act="closeModal">Close</button></div>`;
  openModal(html, { wide: true, noFocus: true });
  api('getActivity', { returnId: id }).then((d) => {
    const el = $('#histList'); if (!el) return;
    el.innerHTML = d.entries.length ? d.entries.map((a) => `<li><span class="dot"></span><div><b>${esc(a.action)}</b>${a.next ? ` <span class="muted">(${a.prev ? esc(a.prev) + ' → ' : ''}${esc(a.next)})</span>` : ''}${a.details ? `<div class="sub">${esc(a.details)}</div>` : ''}<div class="sub">${esc(a.staffName)} · ${esc(a.at)}</div></div></li>`).join('') : '<li class="muted">No history yet.</li>';
  }).catch((e) => { const el = $('#histList'); if (el) el.innerHTML = `<li class="muted">Could not load history: ${esc(e.message)}</li>`; });
}

/* =====================================================================
 *  Add / Edit form
 * ===================================================================== */
function fld(def, val) {
  const id = 'f_' + def.name, v = val == null ? '' : val;
  const label = `<label for="${id}">${esc(def.label)}${def.req ? '<span class="req">*</span>' : ''}</label>`;
  let input;
  const dis = def.disabled ? 'disabled' : '', ro = def.readonly ? 'readonly' : '';
  if (def.type === 'select') input = `<select id="${id}" name="${def.name}" ${dis}>${opt(def.opts, v, def.blank)}</select>`;
  else if (def.type === 'textarea') input = `<textarea id="${id}" name="${def.name}" maxlength="1000" placeholder="${esc(def.ph || '')}" ${ro}>${esc(v)}</textarea>`;
  else if (def.type === 'date') input = `<div class="date-wrap"><input id="${id}" name="${def.name}" class="date-input" inputmode="numeric" maxlength="10" placeholder="DD-MM-YYYY" value="${esc(v)}"><button type="button" class="btn btn-sm" data-act="today" data-target="${id}" title="Fill today's date">Today</button></div>`;
  else input = `<input id="${id}" name="${def.name}" type="${def.type || 'text'}" value="${esc(v)}" placeholder="${esc(def.ph || '')}" ${def.attrs || ''} ${ro} ${dis}>`;
  return `<div class="field ${def.full ? 'full' : ''}" data-field="${def.name}">${label}${input}${def.help ? `<div class="help">${esc(def.help)}</div>` : ''}<div class="err" data-err="${def.name}"></div></div>`;
}
function renderForm(rec) {
  const add = !rec, admin = isAdmin(), m = S.meta;
  S.formMode = add ? 'add' : 'edit'; S.formRec = rec;
  if (add) S.formReqId = uuid();
  if (add && !admin && !S.user.channels.length) {
    $('#main').innerHTML = `<div class="alert alert-warn">You are not assigned to any return channel yet. Please ask the admin to assign Amazon / Website / Direct to your account in Settings.</div>`; return;
  }
  const v = rec || { requestDate: todayDMY(), status: 'Return Requested', quantity: 1, resolutionStatus: 'Not Started', staffId: S.user.id, source: admin ? '' : (S.user.channels.length === 1 ? S.user.channels[0] : '') };
  const sources = admin ? m.sources : S.user.channels;
  const staffOpts = S.staff.filter((s) => s.active || s.id === v.staffId).map((s) => [s.id, s.name]);
  const lockSrc = !add && !admin;
  const sec = (title, body) => `<div class="card form-card"><h3>${title}</h3><div class="fields">${body}</div></div>`;
  const det = (title, body, open) => `<details class="card form-card" ${open || !add ? 'open' : ''}><summary>${title}</summary><div class="fields">${body}</div></details>`;

  const html = `
    <div class="page-head"><h2>${add ? 'Add New Return' : 'Edit ' + esc(rec.returnId)}</h2>
      <span class="muted small">Fields marked <span class="req">*</span> are required. Everything else can be filled in later.</span></div>
    <div id="formSuccess"></div>
    <div id="formSafety" class="safety" hidden>${icon('warn')}<div><b>SAFETY INSPECTION REQUIRED</b>Physically damaged or swollen battery: do not charge, keep away from heat, store in a fire-safe container and inspect before testing.</div></div>
    <div id="formError" class="alert alert-error" hidden role="alert"></div>
    <form id="retForm" novalidate autocomplete="off">
      ${sec('1. Return details',
        fld({ name: 'returnIdShow', label: 'Return ID', readonly: true, help: add ? 'Auto-generated when you save' : '' }, add ? 'Auto-generated' : rec.returnId) +
        fld({ name: 'requestDate', label: 'Return Request Date', type: 'date', req: true }, v.requestDate) +
        fld({ name: 'source', label: 'Return Source', type: 'select', opts: sources, blank: 'Select channel…', req: true, disabled: lockSrc }, v.source) +
        (admin ? fld({ name: 'staffId', label: 'Staff Name', type: 'select', opts: staffOpts, req: true }, v.staffId) : fld({ name: 'staffNameShow', label: 'Staff Name', readonly: true }, S.user.name)) +
        fld({ name: 'orderId', label: 'Order ID', req: false, help: 'Required for Amazon and Website returns' }, v.orderId) +
        fld({ name: 'returnType', label: 'Return Type', type: 'select', opts: m.returnTypes, blank: 'Select type…', req: true }, v.returnType) +
        fld({ name: 'status', label: 'Current Return Status', type: 'select', opts: m.statuses, req: true }, v.status) +
        fld({ name: 'returnReason', label: 'Return Reason', type: 'textarea', full: true }, v.returnReason))}
      ${sec('2. Customer',
        fld({ name: 'customerName', label: 'Customer Name', req: true, attrs: 'maxlength="100"' }, v.customerName) +
        fld({ name: 'customerMobile', label: 'Customer Mobile Number', type: 'tel', ph: '10-digit mobile', attrs: 'inputmode="numeric" maxlength="14"' }, v.customerMobile))}
      ${sec('3. Battery',
        fld({ name: 'batteryModel', label: 'Battery Model', req: true, attrs: 'maxlength="100"' }, v.batteryModel) +
        fld({ name: 'voltage', label: 'Battery Voltage (V)', type: 'text', ph: 'e.g. 48', attrs: 'inputmode="decimal" maxlength="8"' }, v.voltage) +
        fld({ name: 'capacityAh', label: 'Battery Capacity (Ah)', type: 'text', ph: 'e.g. 30', attrs: 'inputmode="decimal" maxlength="8"' }, v.capacityAh) +
        fld({ name: 'serialNo', label: 'Battery Serial Number', attrs: 'maxlength="100"' }, v.serialNo) +
        fld({ name: 'quantity', label: 'Quantity', type: 'number', req: true, attrs: 'min="1" max="999" step="1"' }, v.quantity) +
        fld({ name: 'batteryCondition', label: 'Battery Condition', type: 'select', opts: m.conditions, blank: 'Not checked yet' }, v.batteryCondition))}
      ${sec('4. Incoming shipment (customer → company)',
        fld({ name: 'courierPartner', label: 'Courier Partner', type: 'select', opts: m.couriers, blank: 'Select courier…' }, v.courierPartner) +
        `<div>${fld({ name: 'awb', label: 'Return AWB / Tracking Number', attrs: 'maxlength="60"' }, v.awb)}<button type="button" class="btn btn-sm" data-act="formTrack" data-dir="in" style="margin-top:.4rem">${icon('ext')} Track Shipment</button></div>` +
        fld({ name: 'trackingUrl', label: 'Return Tracking URL', type: 'url', ph: 'https://…', help: 'Optional. If saved, the Track button opens this link.' }, v.trackingUrl) +
        fld({ name: 'expectedReceivingDate', label: 'Expected Receiving Date', type: 'date' }, v.expectedReceivingDate) +
        fld({ name: 'actualReceivingDate', label: 'Actual Receiving Date', type: 'date', help: 'Auto-filled when status becomes “Received at Company”' }, v.actualReceivingDate))}
      ${det('5. Testing, repair &amp; resolution <span class="muted small">(fill after the battery is received)</span>',
        fld({ name: 'testingRemarks', label: 'Testing Remarks', type: 'textarea', full: true }, v.testingRemarks) +
        fld({ name: 'resolutionType', label: 'Resolution Type', type: 'select', opts: m.resolutionTypes, blank: 'Not decided' }, v.resolutionType) +
        fld({ name: 'resolutionStatus', label: 'Resolution Progress', type: 'select', opts: m.resolutionStatuses }, v.resolutionStatus || 'Not Started') +
        fld({ name: 'finalResolution', label: 'Final Resolution', type: 'textarea', full: true, help: 'e.g. “Replaced with new 48V 30Ah, S/N …” or “Refund of ₹… processed”' }, v.finalResolution))}
      ${det('6. Outgoing shipment (repaired / replacement battery → customer)',
        fld({ name: 'outCourierPartner', label: 'Outgoing Courier Partner', type: 'select', opts: m.couriers, blank: 'Select courier…' }, v.outCourierPartner) +
        `<div>${fld({ name: 'outAwb', label: 'Outgoing AWB Number', attrs: 'maxlength="60"' }, v.outAwb)}<button type="button" class="btn btn-sm" data-act="formTrack" data-dir="out" style="margin-top:.4rem">${icon('ext')} Track Shipment</button></div>` +
        fld({ name: 'outTrackingUrl', label: 'Outgoing Tracking URL', type: 'url', ph: 'https://…' }, v.outTrackingUrl) +
        fld({ name: 'dispatchDate', label: 'Dispatch Date', type: 'date', help: 'Auto-filled when status becomes “Dispatched to Customer”' }, v.dispatchDate))}
      ${sec('7. Remarks', fld({ name: 'remarks', label: 'Remarks', type: 'textarea', full: true }, v.remarks))}
      <div class="sticky-actions"><a class="btn" href="#/returns">Cancel</a><button id="saveBtn" type="submit" class="btn btn-primary">${add ? 'Save Return' : 'Save Changes'}</button></div>
    </form>`;
  $('#main').innerHTML = html;
  syncSafety();
}
function syncSafety() {
  const c = $('#f_batteryCondition'), box = $('#formSafety');
  if (c && box) box.hidden = !DANGEROUS.includes(c.value);
}
function normMobile(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}
function collectForm() {
  const vals = {};
  $$('#retForm [name]').forEach((el) => { if (EDITABLE.includes(el.name)) vals[el.name] = el.value.trim(); });
  if ('customerMobile' in vals) vals.customerMobile = normMobile(vals.customerMobile);
  return vals;
}
function validateForm(v) {
  const e = {}, dateKeys = ['requestDate', 'expectedReceivingDate', 'actualReceivingDate', 'dispatchDate'];
  if (!validDMY(v.requestDate)) e.requestDate = 'Enter a valid date as DD-MM-YYYY.';
  dateKeys.slice(1).forEach((k) => { if (v[k] && !validDMY(v[k])) e[k] = 'Enter a valid date as DD-MM-YYYY.'; });
  if (!v.source) e.source = 'Choose the return channel.';
  if (isAdmin() && !v.staffId) e.staffId = 'Choose a staff member.';
  if (!v.returnType) e.returnType = 'Choose a return type.';
  if (!v.status) e.status = 'Choose a status.';
  if ((v.source === 'Amazon' || v.source === 'Website') && !v.orderId) e.orderId = 'Order ID is required for Amazon and Website returns.';
  if (!v.customerName || v.customerName.length < 2) e.customerName = 'Customer name is required.';
  if (v.customerMobile && !/^[6-9]\d{9}$/.test(v.customerMobile)) e.customerMobile = 'Enter a valid 10-digit mobile number.';
  if (!v.batteryModel) e.batteryModel = 'Battery model is required.';
  ['voltage', 'capacityAh'].forEach((k) => { if (v[k] && !/^\d{1,5}(\.\d{1,2})?$/.test(v[k])) e[k] = 'Enter a number only.'; });
  const q = Number(v.quantity); if (!(q >= 1 && q <= 999 && Number.isInteger(q))) e.quantity = 'Quantity must be 1 to 999.';
  ['trackingUrl', 'outTrackingUrl'].forEach((k) => { if (v[k] && !/^https?:\/\/\S+$/i.test(v[k])) e[k] = 'Must start with http:// or https://'; });
  return e;
}
function showFormErrors(errs) {
  $$('#retForm .field').forEach((f) => { f.classList.remove('has-error'); const x = $('.err', f); if (x) x.textContent = ''; });
  let first = null;
  Object.keys(errs || {}).forEach((k) => {
    const f = $(`#retForm [data-field="${k}"]`); if (!f) return;
    f.classList.add('has-error'); $('.err', f).textContent = errs[k];
    const det = f.closest('details'); if (det) det.open = true;
    if (!first) first = f;
  });
  if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); const i = $('input,select,textarea', first); if (i) i.focus({ preventScroll: true }); }
}
async function submitForm(force) {
  const rec = S.formRec, add = S.formMode === 'add';
  const vals = collectForm();
  if (!add && !isAdmin()) { delete vals.source; delete vals.staffId; }
  const errs = validateForm(Object.assign({}, rec || {}, vals));
  $('#formError').hidden = true;
  showFormErrors(errs);
  if (Object.keys(errs).length) { toast('Please fix the highlighted fields.', 'error'); return; }
  const btn = $('#saveBtn');
  setBusy(btn, true, 'Saving to Google Sheet…');
  try {
    let d;
    if (add) {
      d = await api('createReturn', { fields: vals, clientRequestId: S.formReqId, force: !!force });
    } else {
      const changes = {};
      Object.keys(vals).forEach((k) => { if (String(vals[k]) !== String(rec[k] == null ? '' : rec[k])) changes[k] = vals[k]; });
      if (!Object.keys(changes).length) { toast('No changes to save.', 'info'); setBusy(btn, false); return; }
      d = await api('updateReturn', { returnId: rec.returnId, version: rec.version, changes });
    }
    applyRecord(d.record);
    setBusy(btn, false);
    if (add) {
      $('#retForm').hidden = true;
      $('#formSuccess').innerHTML = `<div class="alert alert-success"><b>✓ Saved to Google Sheet.</b> Return <b>${esc(d.record.returnId)}</b> was created${d.duplicate ? ' (this was already saved earlier — no duplicate was created)' : ''}.
        <div style="margin-top:.7rem;display:flex;gap:.5rem;flex-wrap:wrap"><button class="btn btn-primary" data-act="addAnother">Add another return</button><button class="btn" data-act="view" data-id="${esc(d.record.returnId)}">View record</button><a class="btn" href="#/returns">Go to all returns</a></div></div>`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      toast(`${rec.returnId} updated — saved to Google Sheet ✓`, 'success');
      location.hash = '#/returns';
    }
  } catch (e) {
    setBusy(btn, false);
    if (e.code === 'DUPLICATE') {
      if (await confirmBox({ title: 'Possible duplicate', message: esc(e.message) + '<br><br>Save this return anyway?', okText: 'Save anyway' })) return submitForm(true);
      return;
    }
    if (e.code === 'VALIDATION' && e.details) showFormErrors(e.details);
    if (e.code === 'CONFLICT' && e.details && e.details.record) {
      applyRecord(e.details.record);
      $('#formError').innerHTML = `${esc(e.message)} <button type="button" class="btn btn-sm" data-act="reloadForm" data-id="${esc(rec.returnId)}">Reload latest values</button>`;
    } else $('#formError').textContent = e.message;
    $('#formError').hidden = false;
    $('#formError').scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('NOT saved: ' + e.message, 'error');
  }
}

/* ---------- export (CSV / Excel) ---------- */
function safeCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s]+$)/.test(s)) s = "'" + s; // neutralise spreadsheet formulas
  return s;
}
function exportRows(list) {
  const rows = [EXPORT_COLS.map((c) => c[1])];
  list.forEach((r) => rows.push(EXPORT_COLS.map(([k]) => safeCell(k === 'archived' ? (r.archived ? 'Yes' : 'No') : k === 'staffName' ? staffName(r) : r[k]))));
  return rows;
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function doExport(fmt, list, label) {
  if (!isAdmin()) { toast('Only the admin can export data.', 'warn'); return; }
  if (!list.length) { toast('There are no records to export.', 'warn'); return; }
  const rows = exportRows(list), name = `Battery_Returns_${label}_${todayDMY()}`;
  if (fmt === 'csv') {
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), name + '.csv');
  } else {
    if (!window.XLSX) { toast('Excel export library failed to load. Use CSV instead.', 'error'); return; }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((h, i) => ({ wch: Math.min(40, Math.max(h.length + 2, ...rows.slice(1, 60).map((r) => String(r[i]).length + 2))) }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Returns'); XLSX.writeFile(wb, name + '.xlsx');
  }
  toast(`Exported ${list.length} record(s).`, 'success');
}

/* =====================================================================
 *  Reports
 * ===================================================================== */
const rtable = (heads, rows) => `<table class="report-table"><thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${heads.length}" class="muted">No data</td></tr>`}</tbody></table>`;
function reportSubset() {
  const f = S.rep, from = validDMY(f.from) ? parseDT(f.from) : null, to = validDMY(f.to) ? parseDT(f.to) : null;
  return visible().filter((r) => (!from || (r._req && r._req >= from)) && (!to || (r._req && r._req <= to)));
}
function renderReports() {
  if (!S.rep) S.rep = { from: '', to: '' };
  $('#main').innerHTML = `
    <div class="page-head"><h2>Reports</h2><span class="muted small">${isAdmin() ? 'All staff' : 'Your assigned records'} · filtered by Return Request Date</span>
      <div class="actions">${isAdmin() ? `<button class="btn" data-act="repExport" data-fmt="xlsx">${icon('download')} Export these (Excel)</button><button class="btn" data-act="repExport" data-fmt="csv">${icon('download')} CSV</button>` : ''}</div></div>
    <div class="card" style="margin-bottom:1rem"><div class="filters" style="margin:0">
      <div><label for="rFrom">From (DD-MM-YYYY)</label><input id="rFrom" class="date-input" inputmode="numeric" maxlength="10" placeholder="DD-MM-YYYY" value="${esc(S.rep.from)}"></div>
      <div><label for="rTo">To (DD-MM-YYYY)</label><input id="rTo" class="date-input" inputmode="numeric" maxlength="10" placeholder="DD-MM-YYYY" value="${esc(S.rep.to)}"></div>
      <div><label>&nbsp;</label><button class="btn btn-block" data-act="repClear">Clear dates</button></div></div></div>
    <div id="repBody"></div>`;
  renderReportBody();
}
function renderReportBody() {
  const list = reportSubset(), t = thresholds();
  const stats = (rs) => [rs.length, rs.filter((r) => r._open).length, rs.filter((r) => r.status === 'Completed').length, rs.filter((r) => r.status === 'Cancelled').length, rs.filter((r) => r._overdue).length];
  const H = ['', 'Total', 'Open', 'Completed', 'Cancelled', 'Overdue'];
  const byChannel = S.meta.sources.map((s) => [esc(s), ...stats(list.filter((r) => r.source === s))]);
  const staffIds = isAdmin() ? S.staff.map((s) => s.id) : [S.user.id];
  const byStaff = staffIds.map((id) => [esc((S.staff.find((s) => s.id === id) || { name: id }).name), ...stats(list.filter((r) => r.staffId === id))]);
  const monthKey = (d) => d.getFullYear() * 100 + d.getMonth();
  const mm = {};
  list.forEach((r) => { if (!r._req) return; const k = monthKey(r._req); (mm[k] = mm[k] || []).push(r); });
  const byMonth = Object.keys(mm).sort().map((k) => { const y = Math.floor(k / 100), m = k % 100, rs = mm[k]; return [`${MONTHS[m]} ${y}`, rs.length, rs.filter((r) => r.status === 'Completed').length, rs.filter((r) => ['Replacement', 'Repair'].includes(r.returnType)).length]; });
  const cond = S.meta.conditions.map((c) => [esc(c), list.filter((r) => r.batteryCondition === c).length]).filter((x) => x[1]);
  const notChecked = list.filter((r) => !r.batteryCondition).length;
  const res = S.meta.resolutionTypes.map((c) => { const rs = list.filter((r) => r.resolutionType === c); return [esc(c), rs.length, rs.filter((r) => r.resolutionStatus === 'In Progress').length, rs.filter((r) => r.resolutionStatus === 'Completed').length]; });
  const done = list.filter((r) => r.status === 'Completed' && r._req && r._statusAt);
  const avg = done.length ? (done.reduce((a, r) => a + Math.max(0, (r._statusAt - r._req) / 86400000), 0) / done.length).toFixed(1) : '—';
  $('#repBody').innerHTML = `
    <div class="grid stat-grid"><div class="stat-card c-navy"><div class="lbl">Returns in range</div><div class="num">${list.length}</div></div>
      <div class="stat-card c-green"><div class="lbl">Completed</div><div class="num">${list.filter((r) => r.status === 'Completed').length}</div></div>
      <div class="stat-card c-orange"><div class="lbl">Avg. days to complete</div><div class="num">${avg}</div><div class="hint">Request date → completed</div></div>
      <div class="stat-card c-red"><div class="lbl">Overdue now (&gt; ${t.overdue} days)</div><div class="num">${list.filter((r) => r._overdue).length}</div></div></div>
    <div class="grid two-col">
      <div class="card"><h3>By channel</h3>${rtable(['Channel', 'Total', 'Open', 'Completed', 'Cancelled', 'Overdue'], byChannel)}</div>
      <div class="card"><h3>${isAdmin() ? 'By staff' : 'My records'}</h3>${rtable(['Staff', 'Total', 'Open', 'Completed', 'Cancelled', 'Overdue'], byStaff)}</div></div>
    <div class="grid two-col">
      <div class="card"><h3>Monthly summary</h3>${rtable(['Month', 'Returns', 'Completed', 'Repair / Replacement type'], byMonth)}</div>
      <div class="card"><h3>Battery condition</h3>${rtable(['Condition', 'Count'], cond.concat([['Not checked yet', notChecked]]))}</div></div>
    <div class="card" style="margin-bottom:1rem"><h3>Resolution tracking <span class="muted small">(repair, replacement, refund tracked separately)</span></h3>${rtable(['Resolution', 'Records', 'In progress', 'Completed'], res)}</div>
    ${isAdmin() ? '<div class="card"><h3>Staff activity log <span class="muted small">(latest 200 entries)</span></h3><div id="actLog" class="muted">Loading…</div></div>' : ''}`;
  if (isAdmin()) loadActivityLog();
}
async function loadActivityLog() {
  try {
    const d = await api('getActivity', { limit: 200 });
    const el = $('#actLog'); if (!el) return;
    el.className = '';
    el.innerHTML = `<div class="table-wrap"><table class="report-table"><thead><tr><th>Date &amp; time</th><th>Staff</th><th>Return</th><th>Action</th><th>Status change</th><th>Details</th></tr></thead><tbody>${d.entries.map((a) => `<tr><td class="nowrap">${esc(a.at)}</td><td>${esc(a.staffName)}</td><td>${esc(a.returnId)}</td><td>${esc(a.action)}</td><td>${a.next ? esc((a.prev ? a.prev + ' → ' : '') + a.next) : ''}</td><td>${esc(a.details)}</td></tr>`).join('')}</tbody></table></div>`;
    el.querySelectorAll('td,th').forEach((c) => { c.style.textAlign = 'left'; });
  } catch (e) { const el = $('#actLog'); if (el) el.textContent = 'Could not load activity: ' + e.message; }
}

/* =====================================================================
 *  Settings
 * ===================================================================== */
function renderSettings() {
  const admin = isAdmin(), s = S.settings, me = S.user;
  const courierInputs = S.meta.couriers.filter((c) => c !== 'Other').map((c) => `<div class="field"><label for="s_${esc(c)}">${esc(c)}</label><input id="s_${esc(c)}" name="Track_${esc(c)}" value="${esc(s['Track_' + c] || '')}" maxlength="300" placeholder="https://… (use {awb} where the number goes)"></div>`).join('');
  const staffRows = S.staff.map((st) => `<tr data-staff="${esc(st.id)}"><td data-label="Login ID"><b>${esc(st.id)}</b><div class="sub">${esc(st.role)}${st.hasPassword === false ? ' · <span style="color:var(--red)">no password yet</span>' : ''}${st.locked ? ' · <span style="color:var(--red)">locked</span>' : ''}</div></td>
      <td data-label="Display name"><input data-f="name" value="${esc(st.name)}" maxlength="40" aria-label="Name for ${esc(st.id)}"></td>
      <td data-label="Channels">${st.role === 'admin' ? '<span class="muted">All channels</span>' : `<div class="check-row">${S.meta.sources.map((c) => `<label><input type="checkbox" data-f="ch" value="${esc(c)}" ${st.channels.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>`}</td>
      <td data-label="Active"><label style="margin:0"><input type="checkbox" data-f="active" ${st.active ? 'checked' : ''} ${st.id === me.id ? 'disabled' : ''} style="width:auto;min-height:0"> Active</label><div class="sub">Last login: ${esc(st.lastLogin || '—')}</div></td>
      <td data-label="Actions"><div class="row-actions"><button class="btn btn-sm btn-primary" data-act="saveStaff" data-id="${esc(st.id)}">Save</button><button class="btn btn-sm" data-act="resetPw" data-id="${esc(st.id)}">Reset password</button></div></td></tr>`).join('');
  $('#main').innerHTML = `
    <div class="page-head"><h2>Settings</h2></div>
    ${admin ? `
    <form id="settingsForm" class="card form-card" novalidate>
      <h3>Company &amp; alert settings</h3>
      <div class="fields">
        <div class="field"><label for="s_name">Company name (shown in sidebar)</label><input id="s_name" name="CompanyName" value="${esc(s.CompanyName)}" maxlength="60"></div>
        <div class="field"><label for="s_tag">Tagline</label><input id="s_tag" name="CompanyTagline" value="${esc(s.CompanyTagline)}" maxlength="60"></div>
        <div class="field"><label for="s_over">Overdue limit (days)</label><input id="s_over" name="OverdueDays" type="number" min="1" max="365" value="${esc(s.OverdueDays)}"><div class="help">A return still in the same status after this many days is “Overdue”.</div></div>
        <div class="field"><label for="s_tr">“In transit too long” after (days)</label><input id="s_tr" name="TransitDays" type="number" min="1" max="365" value="${esc(s.TransitDays)}"></div>
        <div class="field"><label for="s_del">“Delivered, not received” after (days)</label><input id="s_del" name="DeliveredDays" type="number" min="1" max="365" value="${esc(s.DeliveredDays)}"></div>
        <div class="field"><label for="s_test">“Testing pending” after (days)</label><input id="s_test" name="TestingDays" type="number" min="1" max="365" value="${esc(s.TestingDays)}"></div>
      </div>
      <details style="margin-top:1rem"><summary style="cursor:pointer;font-weight:700">Courier tracking links (used by the “Track Shipment” button)</summary>
        <p class="muted small">Courier websites change their links sometimes — fix them here. Use <code>{awb}</code> where the number should go. If a link has no <code>{awb}</code>, the AWB is copied to your clipboard so you can paste it on the courier site.</p>
        <div class="fields">${courierInputs}</div></details>
      <div style="margin-top:1rem"><button class="btn btn-primary" type="submit" id="saveSettingsBtn">Save settings</button></div>
    </form>
    <div class="card form-card"><h3>Staff accounts</h3>
      <p class="muted small">Rename staff, assign the channels they handle, disable accounts, or reset a forgotten password. Staff only see records assigned to them.</p>
      <div class="table-wrap"><table class="tbl staff-table"><thead><tr><th>Login ID</th><th>Display name</th><th>Channels</th><th>Status</th><th>Actions</th></tr></thead><tbody>${staffRows}</tbody></table></div></div>` : `
    <div class="card form-card"><h3>My account</h3><div class="dl"><div><div class="k">Name</div><div class="v">${esc(me.name)}</div></div><div><div class="k">Login ID</div><div class="v">${esc(me.id)}</div></div><div><div class="k">My channels</div><div class="v">${esc(me.channels.join(', ') || 'None assigned')}</div></div></div></div>`}
    <form id="pwForm" class="card form-card" novalidate autocomplete="off">
      <h3>Change my password</h3>
      <div id="pwMsg" class="alert" hidden></div>
      <div class="fields">
        <div class="field"><label for="pw_old">Current password</label><input id="pw_old" type="password" autocomplete="current-password"></div>
        <div class="field"><label for="pw_new">New password</label><input id="pw_new" type="password" autocomplete="new-password"><div class="help">At least 8 characters, with a letter and a number.</div></div>
        <div class="field"><label for="pw_new2">Repeat new password</label><input id="pw_new2" type="password" autocomplete="new-password"></div></div>
      <div style="margin-top:1rem"><button class="btn btn-primary" type="submit" id="pwBtn">Change password</button></div>
    </form>`;
}
async function saveSettings(form) {
  const btn = $('#saveSettingsBtn'), settings = {};
  $$('[name]', form).forEach((el) => { settings[el.name] = el.value.trim(); });
  setBusy(btn, true, 'Saving…');
  try {
    const d = await api('saveSettings', { settings });
    S.settings = d.settings; applyBrand(); computeFlags(); updateBell();
    toast('Settings saved to Google Sheet ✓', 'success');
  } catch (e) { toast('NOT saved: ' + e.message, 'error'); } finally { setBusy(btn, false); }
}
async function saveStaffRow(id, btn) {
  const row = $(`tr[data-staff="${CSS.escape(id)}"]`); if (!row) return;
  const name = $('[data-f="name"]', row).value.trim();
  const channels = $$('[data-f="ch"]:checked', row).map((c) => c.value);
  const activeEl = $('[data-f="active"]', row);
  setBusy(btn, true, 'Saving…');
  try {
    const d = await api('saveStaff', { id, name, channels, active: activeEl.checked });
    S.staff = d.staff;
    if (id === S.user.id) { S.user.name = name; $('#userName').textContent = name; }
    toast('Account saved to Google Sheet ✓', 'success');
    renderSettings();
  } catch (e) { toast('NOT saved: ' + e.message, 'error'); setBusy(btn, false); }
}
async function resetPassword(id) {
  const st = S.staff.find((s) => s.id === id);
  const m = openModal(`<div class="modal-head"><h3>Reset password — ${esc(st ? st.name : id)}</h3></div>
    <div class="modal-body"><div id="rpErr" class="alert alert-error" hidden></div><label for="rpNew">New password</label><input id="rpNew" type="text" autocomplete="off" placeholder="Min 8 chars, letter + number"><p class="muted small">Tell the person this password. They can change it themselves in Settings. They will be signed out on all devices.</p></div>
    <div class="modal-foot"><button class="btn" data-act="closeModal">Cancel</button><button class="btn btn-primary" id="rpGo">Reset password</button></div>`);
  $('#rpGo', m).addEventListener('click', async () => {
    const btn = $('#rpGo', m); setBusy(btn, true, 'Saving…');
    try { await api('resetPassword', { targetId: id, newPassword: $('#rpNew', m).value }); closeModal(); toast('Password reset ✓', 'success'); }
    catch (e) { const er = $('#rpErr', m); er.textContent = e.message; er.hidden = false; setBusy(btn, false); }
  });
}
async function changeOwnPassword() {
  const msg = $('#pwMsg'), o = $('#pw_old').value, n = $('#pw_new').value, n2 = $('#pw_new2').value;
  const show = (t, k) => { msg.textContent = t; msg.className = 'alert alert-' + k; msg.hidden = false; };
  if (!o || !n) return show('Please fill in all fields.', 'error');
  if (n !== n2) return show('The new passwords do not match.', 'error');
  const btn = $('#pwBtn'); setBusy(btn, true, 'Saving…');
  try { await api('changePassword', { oldPassword: o, newPassword: n }); show('Password changed ✓', 'success'); $('#pwForm').reset(); }
  catch (e) { show(e.message, 'error'); } finally { setBusy(btn, false); }
}

/* =====================================================================
 *  Routing & app lifecycle
 * ===================================================================== */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, ''), [path, q] = raw.split('?'), parts = path.split('/');
  let arg = null; try { arg = parts[1] ? decodeURIComponent(parts[1]) : null; } catch (e) { /* ignore */ }
  const params = {}; new URLSearchParams(q || '').forEach((v, k) => { params[k] = v; });
  return { name: parts[0] || 'dashboard', arg, params };
}
function closeNavDrawer() { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; }
function closeBell() { $('#bellPanel').hidden = true; }
function route() {
  if (!S.user) return;
  const r = parseHash(), page = PAGES[r.name];
  if (!page) { location.hash = '#/dashboard'; return; }
  S.route = r; closeBell(); closeNavDrawer();
  $('#pageTitle').textContent = page.title;
  const navKey = r.name === 'edit' ? 'returns' : r.name;
  $$('#nav a[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
  if (r.name === 'dashboard') renderDashboard();
  else if (page.list) { initFilters(r, page); renderReturnsPage(page); }
  else if (r.name === 'add') renderForm(null);
  else if (r.name === 'edit') {
    const rec = byId(r.arg);
    if (!rec || rec.archived) { toast('That return was not found or is archived.', 'warn'); location.hash = '#/returns'; return; }
    renderForm(rec);
  } else if (r.name === 'reports') renderReports();
  else if (r.name === 'settings') renderSettings();
  window.scrollTo(0, 0);
}
async function loadAll() {
  const d = await api('init');
  S.user = d.user; S.meta = d.meta; S.settings = d.settings; S.staff = d.staff; S.activity = d.activity;
  setReturns(d.returns);
  S.lastSync = new Date();
  $('#syncInfo').textContent = syncLabel();
}
function canRerender() {
  const r = S.route; if (!r || modalStack.length) return false;
  if (['add', 'edit', 'settings'].includes(r.name)) return false;
  const a = document.activeElement;
  return !(a && a.closest && a.closest('#main') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName));
}
async function refreshData(manual) {
  if (!S.user) return;
  const btn = $('#refreshBtn'); if (manual) btn.disabled = true;
  try {
    await loadAll();
    if (manual || canRerender()) refreshView();
    if (manual) toast('Loaded the latest data from Google Sheets ✓', 'success');
  } catch (e) { if (manual) toast('Could not refresh: ' + e.message, 'error'); } finally { btn.disabled = false; }
}
function showLogin(notice) {
  $('#appView').hidden = true; $('#loginView').hidden = false;
  try { const b = localStorage.getItem('bms_brand'); if (b) $('#loginBrand').textContent = b; } catch (e) { /* ignore */ }
  const n = $('#loginNotice'); n.hidden = !notice; n.textContent = notice || '';
  setTimeout(() => $('#loginUser').focus(), 50);
}
function sessionExpired() {
  S.user = null; S.route = null; stopTimers();
  modalStack.forEach((m) => m.remove()); modalStack = [];
  showLogin('Your session has ended. Please sign in again.');
}
async function startApp() {
  await loadAll();
  applyBrand();
  $('#userName').textContent = S.user.name; $('#userRole').textContent = S.user.role;
  $('#loginView').hidden = true; $('#appView').hidden = false;
  if (!location.hash || location.hash === '#') location.hash = '#/dashboard';
  route(); startTimers();
}
let syncTimer = null, idleTimer = null, lastActive = Date.now();
function startTimers() {
  stopTimers(); lastActive = Date.now();
  syncTimer = setInterval(() => { if (document.visibilityState === 'visible' && !S.pending) refreshData(false); }, 120000);
  idleTimer = setInterval(() => { if (Date.now() - lastActive > 60 * 60 * 1000) doLogout('You were signed out after 1 hour of inactivity.'); }, 60000);
}
function stopTimers() { clearInterval(syncTimer); clearInterval(idleTimer); }
async function doLogout(notice) {
  stopTimers();
  try { await api('logout'); } catch (e) { /* ignore */ }
  S.user = null; S.route = null; S.returns = []; location.hash = '';
  showLogin(notice || '');
}

/* =====================================================================
 *  Events (delegated — no inline handlers, CSP friendly)
 * ===================================================================== */
document.addEventListener('click', async (e) => {
  lastActive = Date.now();
  if (!e.target.closest('.bell-wrap')) closeBell();
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
  switch (act) {
    case 'go': location.hash = el.dataset.href; break;
    case 'toggleNav': $('#sidebar').classList.toggle('open'); $('#scrim').hidden = !$('#sidebar').classList.contains('open'); break;
    case 'refresh': refreshData(true); break;
    case 'toggleBell': { const p = $('#bellPanel'); p.hidden = !p.hidden; if (!p.hidden) renderBell(); break; }
    case 'alertOpen': closeBell(); openDetail(id); break;
    case 'toggleTheme': toggleTheme(); break;
    case 'logout': e.preventDefault(); doLogout(); break;
    case 'view': openDetail(id); break;
    case 'archive': archiveRecord(id, true); break;
    case 'restore': archiveRecord(id, false); break;
    case 'track': trackRecord(id, el.dataset.dir); break;
    case 'formTrack': {
      const d = el.dataset.dir === 'out';
      openTracking($(d ? '#f_outCourierPartner' : '#f_courierPartner').value, $(d ? '#f_outAwb' : '#f_awb').value.trim(), $(d ? '#f_outTrackingUrl' : '#f_trackingUrl').value.trim());
      break;
    }
    case 'closeModal': closeModal(); break;
    case 'confirmYes': answerConfirm(true); break;
    case 'confirmNo': answerConfirm(false); break;
    case 'today': { const t = document.getElementById(el.dataset.target); if (t) t.value = todayDMY(); break; }
    case 'addAnother': renderForm(null); window.scrollTo(0, 0); break;
    case 'reloadForm': renderForm(byId(id)); break;
    case 'page': S.page = Math.max(1, Number(el.dataset.page)); renderTable(); $('#tableWrap').scrollIntoView({ block: 'start' }); break;
    case 'clearFilters': { const p = PAGES[S.route.name]; S.f = Object.assign(defaultFilters(), p.preset || {}); S.page = 1; renderReturnsPage(p); break; }
    case 'removeChip': S.f[el.dataset.k] = ''; S.page = 1; renderTable(); break;
    case 'export': { const scope = $('#fExpScope').value; doExport(el.dataset.fmt, scope === 'all' ? S.returns : applyFilters(S.returns, S.f), scope === 'all' ? 'All' : 'Filtered'); break; }
    case 'repExport': doExport(el.dataset.fmt, reportSubset(), 'Report'); break;
    case 'repClear': S.rep = { from: '', to: '' }; renderReports(); break;
    case 'saveStaff': saveStaffRow(id, el); break;
    case 'resetPw': resetPassword(id); break;
    default: break;
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.change === 'quickStatus') { quickStatus(t); return; }
  const map = { fSource: 'source', fStaff: 'staff', fStatus: 'status', fCourier: 'courier', fSort: 'sort', fArch: 'archived' };
  if (map[t.id] && S.f) { S.f[map[t.id]] = t.value; S.page = 1; renderTable(); return; }
  if (t.id === 'fSize') { S.pageSize = Number(t.value); S.page = 1; renderTable(); return; }
  if (t.id === 'f_batteryCondition') syncSafety();
  if (t.id === 'f_status') {
    const rec = $('#f_actualReceivingDate'), dis = $('#f_dispatchDate');
    if (t.value === 'Received at Company' && rec && !rec.value) rec.value = todayDMY();
    if (t.value === 'Dispatched to Customer' && dis && !dis.value) dis.value = todayDMY();
  }
});

let qTimer = null;
document.addEventListener('input', (e) => {
  lastActive = Date.now();
  const t = e.target;
  if (t.classList && t.classList.contains('date-input')) {
    const d = t.value.replace(/\D/g, '').slice(0, 8);
    t.value = d.length > 4 ? `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
  }
  if (!S.f && !S.rep) return;
  if (t.id === 'fQ') { clearTimeout(qTimer); qTimer = setTimeout(() => { S.f.q = t.value; S.page = 1; renderTable(); }, 220); }
  if ((t.id === 'fFrom' || t.id === 'fTo') && (t.value.length === 10 || t.value === '')) { S.f[t.id === 'fFrom' ? 'from' : 'to'] = t.value; S.page = 1; renderTable(); }
  if ((t.id === 'rFrom' || t.id === 'rTo') && (t.value.length === 10 || t.value === '')) { S.rep[t.id === 'rFrom' ? 'from' : 'to'] = t.value; renderReportBody(); }
});

document.addEventListener('submit', (e) => {
  const id = e.target.id;
  if (id === 'retForm') { e.preventDefault(); submitForm(false); }
  else if (id === 'settingsForm') { e.preventDefault(); saveSettings(e.target); }
  else if (id === 'pwForm') { e.preventDefault(); changeOwnPassword(); }
});

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = $('#loginUser').value.trim(), p = $('#loginPass').value, btn = $('#loginBtn'), note = $('#loginNotice');
  note.hidden = true;
  if (!u || !p) { note.textContent = 'Enter your username and password.'; note.hidden = false; return; }
  setBusy(btn, true, 'Signing in…');
  try {
    await api('login', { username: u, password: p });
    $('#loginPass').value = '';
    await startApp();
  } catch (err) { note.textContent = err.message; note.hidden = false; $('#loginPass').select(); }
  finally { setBusy(btn, false); }
});

document.addEventListener('keydown', (e) => {
  lastActive = Date.now();
  if (e.key === 'Escape') { if (confirmResolver) answerConfirm(false); else if (modalStack.length) closeModal(); else closeBell(); }
});
$('#scrim').addEventListener('click', closeNavDrawer);
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.user && Date.now() - (S.lastSync || 0) > 60000) refreshData(false); });

/* ---------- boot ---------- */
(async function boot() {
  applyTheme(); buildNav();
  try { await startApp(); }
  catch (e) { showLogin(e.code === 'AUTH' ? '' : e.message); }
})();

})();
