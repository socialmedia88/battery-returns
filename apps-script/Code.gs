/**
 * =====================================================================
 *  Battery Return Management System — Google Apps Script (database layer)
 * =====================================================================
 *  This script lives INSIDE your private Google Sheet (Extensions > Apps Script).
 *  It is NOT called by the browser. Only your Netlify Function calls it,
 *  and every call must carry the secret stored in Script Properties (API_SECRET).
 *
 *  Responsibilities
 *   - Reads / writes the Returns, Staff, Activity_Log and Settings tabs
 *   - Re-checks permissions on EVERY request (defence in depth)
 *   - Uses LockService so simultaneous staff updates never corrupt rows
 *   - Optimistic locking (Version column) so one person can't silently
 *     overwrite another person's edit
 *   - Idempotent creates (Client Request ID) so double-clicks / retries
 *     never create duplicate returns
 *
 *  First-time setup: run setupSheets() once from the editor (see README).
 * =====================================================================
 */

var TZ = 'Asia/Kolkata';
var SHEET_RETURNS = 'Returns', SHEET_STAFF = 'Staff', SHEET_LOG = 'Activity_Log', SHEET_SETTINGS = 'Settings';

var META = {
  sources: ['Amazon', 'Website', 'Direct'],
  statuses: ['Return Requested', 'Pickup Pending', 'Picked Up', 'In Transit', 'Courier Delivered',
    'Received at Company', 'Testing Pending', 'Under Repair', 'Replacement Pending', 'Refund Pending',
    'Ready to Dispatch', 'Dispatched to Customer', 'Completed', 'Cancelled'],
  returnTypes: ['RTO', 'Customer Return', 'Warranty Claim', 'Repair', 'Replacement'],
  couriers: ['Amazon Shipping', 'Shiprocket', 'Delhivery', 'DTDC', 'Blue Dart', 'Xpressbees', 'Ecom Express', 'India Post', 'Other'],
  conditions: ['Good Condition', 'Not Working', 'Charging Issue', 'Low Backup', 'BMS Issue', 'Physical Damage', 'Swollen Battery', 'Other'],
  resolutionTypes: ['Repair', 'Replacement', 'Refund', 'Rejected / Returned As Is', 'Pending Decision'],
  resolutionStatuses: ['Not Started', 'In Progress', 'Completed']
};

// [key, sheet header]. Order = column order in the Returns tab.
// The FIRST 15 columns are the ones shown in the sheet (compact view). The rest are hidden
// columns the app still uses (testing, resolution, outgoing shipment, version, audit info).
var VISIBLE_COLS = 15;
var RETURN_COLS = [
  ['returnId', 'Return ID'], ['requestDate', 'Date'], ['source', 'Source'], ['orderId', 'Order ID'],
  ['customerName', 'Customer Name'], ['customerMobile', 'Mobile'], ['batteryModel', 'Battery Model'],
  ['serialNo', 'Serial No.'], ['returnReason', 'Return Reason'], ['courierPartner', 'Courier'],
  ['awb', 'Return AWB No.'], ['status', 'Status'], ['actualReceivingDate', 'Received Date'],
  ['staffName', 'Staff'], ['remarks', 'Remarks'],
  // ---- hidden columns below (right-click the column letters > Show columns, to see them) ----
  ['staffId', 'Staff ID'], ['clientRequestId', 'Client Request ID'], ['voltage', 'Battery Voltage (V)'],
  ['capacityAh', 'Battery Capacity (Ah)'], ['quantity', 'Quantity'], ['returnType', 'Return Type'],
  ['trackingUrl', 'Return Tracking URL'], ['expectedReceivingDate', 'Expected Receiving Date'],
  ['batteryCondition', 'Battery Condition'], ['testingRemarks', 'Testing Remarks'],
  ['resolutionType', 'Resolution Type'], ['resolutionStatus', 'Resolution Status'], ['finalResolution', 'Final Resolution'],
  ['outCourierPartner', 'Outgoing Courier Partner'], ['outAwb', 'Outgoing AWB Number'],
  ['outTrackingUrl', 'Outgoing Tracking URL'], ['dispatchDate', 'Dispatch Date'],
  ['archived', 'Archived'], ['version', 'Version'], ['createdAt', 'Created At'], ['createdBy', 'Created By'],
  ['updatedAt', 'Updated At'], ['updatedBy', 'Updated By'], ['statusUpdatedAt', 'Status Updated At']
];
var COL = {}; RETURN_COLS.forEach(function (c, i) { COL[c[0]] = i; });
var LABEL = {}; RETURN_COLS.forEach(function (c) { LABEL[c[0]] = c[1]; });

// Fields a user may supply. Staff may not change source / staffId after creation.
var EDITABLE = ['requestDate', 'orderId', 'customerName', 'customerMobile', 'source', 'staffId', 'batteryModel', 'voltage',
  'capacityAh', 'serialNo', 'quantity', 'returnType', 'returnReason', 'courierPartner', 'awb', 'trackingUrl', 'status',
  'expectedReceivingDate', 'actualReceivingDate', 'batteryCondition', 'testingRemarks', 'resolutionType', 'resolutionStatus',
  'finalResolution', 'outCourierPartner', 'outAwb', 'outTrackingUrl', 'dispatchDate', 'remarks'];
var ADMIN_ONLY_FIELDS = ['source', 'staffId'];
var LONG_FIELDS = { returnReason: 1000, testingRemarks: 1000, finalResolution: 1000, remarks: 1000, trackingUrl: 500, outTrackingUrl: 500 };
var DATE_FIELDS = ['requestDate', 'expectedReceivingDate', 'actualReceivingDate', 'dispatchDate'];

var LOG_HEADERS = ['Return ID', 'Staff Name', 'Action Performed', 'Previous Status', 'Updated Status', 'Date and Time', 'Staff ID', 'Details'];
var STAFF_HEADERS = ['Staff ID (Username)', 'Display Name', 'Role', 'Channels', 'Active', 'Password Hash', 'Session Version', 'Failed Attempts', 'Locked Until (ms)', 'Last Login'];

var DEFAULT_SETTINGS = [
  ['CompanyName', 'Shree Shyam Lithium Battery'],
  ['CompanyTagline', 'Return Management System'],
  ['OverdueDays', '7'],
  ['TransitDays', '10'],
  ['DeliveredDays', '2'],
  ['TestingDays', '2'],
  ['Track_Amazon Shipping', 'https://track.amazon.in/tracking/{awb}'],
  ['Track_Shiprocket', 'https://shiprocket.co/tracking/{awb}'],
  ['Track_Delhivery', 'https://www.delhivery.com/track-v2/package/{awb}'],
  ['Track_DTDC', 'https://www.dtdc.in/tracking.asp'],
  ['Track_Blue Dart', 'https://www.bluedart.com/tracking'],
  ['Track_Xpressbees', 'https://www.xpressbees.com/shipment/tracking'],
  ['Track_Ecom Express', 'https://ecomexpress.in/tracking/?awb_field={awb}'],
  ['Track_India Post', 'https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx']
];
var NUMERIC_SETTINGS = ['OverdueDays', 'TransitDays', 'DeliveredDays', 'TestingDays'];

var MAX_FAILED = 5, LOCK_MINUTES = 15;

/* ------------------------------------------------------------------ *
 *  Web app entry points
 * ------------------------------------------------------------------ */
function doGet() {
  return ContentService.createTextOutput('Battery Return API is running. Direct access is not supported.');
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkSecret_(req.secret);
    out = { ok: true, data: route_(req) };
  } catch (err) {
    out = { ok: false, error: err.userMessage || 'Unexpected server error.', code: err.code || 'ERROR', details: err.details || null };
    if (!err.userMessage) console.error(err && err.stack ? err.stack : err);
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(msg, code, details) {
  var e = new Error(msg); e.userMessage = msg; e.code = code || 'ERROR'; e.details = details || null; throw e;
}

function checkSecret_(given) {
  var expected = PropertiesService.getScriptProperties().getProperty('API_SECRET');
  if (!expected) fail_('Backend is not configured (API_SECRET missing). Run setupSheets().', 'SETUP');
  given = String(given || '');
  var diff = given.length ^ expected.length;
  for (var i = 0; i < expected.length; i++) diff |= (given.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  if (diff !== 0) fail_('Forbidden', 'FORBIDDEN');
}

function route_(req) {
  var p = req.payload || {};
  switch (req.action) {
    case 'ping': return 'pong';
    case 'authLookup': return authLookup_(p);
    case 'authResult': return authResult_(p);
    case 'bootstrap': return bootstrap_(p);
  }
  var user = authorize_(req.user);
  switch (req.action) {
    case 'init': return init_(user);
    case 'createReturn': return createReturn_(user, p);
    case 'updateReturn': return updateReturn_(user, p);
    case 'archiveReturn': return archive_(user, p, true);
    case 'restoreReturn': return archive_(user, p, false);
    case 'getActivity': return getActivity_(user, p);
    case 'saveSettings': return saveSettings_(user, p);
    case 'saveStaff': return saveStaff_(user, p);
    case 'resetPassword': return setPassword_(user, p, true);
    case 'changePassword': return setPassword_(user, p, false);
  }
  fail_('Unknown action', 'VALIDATION');
}

/* ------------------------------------------------------------------ *
 *  Generic helpers
 * ------------------------------------------------------------------ */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name) {
  var s = ss_().getSheetByName(name);
  if (!s) fail_('The "' + name + '" tab is missing. Run setupSheets() once.', 'SETUP');
  return s;
}
function nowStr_() { return Utilities.formatDate(new Date(), TZ, 'dd-MM-yyyy HH:mm:ss'); }
function todayStr_() { return Utilities.formatDate(new Date(), TZ, 'dd-MM-yyyy'); }
function year_() { return Utilities.formatDate(new Date(), TZ, 'yyyy'); }
function pad_(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max || 200);
}
function lock_() {
  var l = LockService.getScriptLock();
  if (!l.tryLock(7000)) fail_('The system is busy right now. Please try again in a few seconds.', 'BUSY');
  return l;
}
function validDate_(s) {
  var m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  if (!m) return false;
  var d = +m[1], mo = +m[2], y = +m[3];
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(y, mo, 0).getDate();
}
function cellStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'dd-MM-yyyy');
  return v == null ? '' : String(v);
}

/* ------------------------------------------------------------------ *
 *  Settings
 * ------------------------------------------------------------------ */
function readSettingsRaw_() {
  var v = sheet_(SHEET_SETTINGS).getDataRange().getValues(), o = {};
  for (var i = 1; i < v.length; i++) if (v[i][0] !== '') o[String(v[i][0])] = cellStr_(v[i][1]);
  return o;
}
function publicSettings_() {
  var raw = readSettingsRaw_(), o = {};
  Object.keys(raw).forEach(function (k) { if (k.indexOf('Seq_') !== 0) o[k] = raw[k]; });
  return o;
}
function setSetting_(key, value) {
  var sh = sheet_(SHEET_SETTINGS), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][0]) === key) { sh.getRange(i + 1, 2).setNumberFormat('@').setValue(String(value)); return; }
  }
  var r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, 2).setNumberFormat('@').setValues([[key, String(value)]]);
}

/* ------------------------------------------------------------------ *
 *  Staff / authentication data
 * ------------------------------------------------------------------ */
function readStaff_() {
  var v = sheet_(SHEET_STAFF).getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) {
    var r = v[i];
    if (!r[0]) continue;
    out.push({
      row: i + 1,
      id: String(r[0]).trim().toLowerCase(),
      name: String(r[1] || r[0]),
      role: String(r[2]).toLowerCase() === 'admin' ? 'admin' : 'staff',
      channels: String(r[3] || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return META.sources.indexOf(x) >= 0; }),
      active: String(r[4]).toUpperCase() === 'TRUE',
      hash: String(r[5] || ''),
      sv: Number(r[6]) || 1,
      failed: Number(r[7]) || 0,
      lockedUntil: Number(r[8]) || 0,
      lastLogin: cellStr_(r[9])
    });
  }
  return out;
}
function writeStaffRow_(s) {
  sheet_(SHEET_STAFF).getRange(s.row, 1, 1, STAFF_HEADERS.length).setNumberFormat('@').setValues([[
    s.id, s.name, s.role, s.channels.join(','), s.active ? 'TRUE' : 'FALSE', s.hash, String(s.sv),
    String(s.failed), String(s.lockedUntil), s.lastLogin || ''
  ]]);
}
function findStaff_(list, id) {
  id = String(id || '').trim().toLowerCase();
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
function authorize_(u) {
  if (!u || !u.id) fail_('Please sign in again.', 'AUTH');
  var s = findStaff_(readStaff_(), u.id);
  if (!s || !s.active) fail_('This account is disabled.', 'AUTH');
  if (String(s.sv) !== String(u.sv)) fail_('Your session has expired. Please sign in again.', 'AUTH');
  return s;
}

function authLookup_(p) {
  var s = findStaff_(readStaff_(), p.id);
  if (!s) return { found: false };
  var now = Date.now();
  return {
    found: true, id: s.id, name: s.name, role: s.role, active: s.active, hash: s.hash, sv: s.sv,
    locked: s.lockedUntil > now, lockedMinutes: Math.max(1, Math.ceil((s.lockedUntil - now) / 60000))
  };
}

function authResult_(p) {
  var lock = lock_();
  try {
    var list = readStaff_(), s = findStaff_(list, p.id);
    if (!s) return { ok: false };
    if (p.success) {
      s.failed = 0; s.lockedUntil = 0; s.lastLogin = nowStr_();
      writeStaffRow_(s);
      return { ok: true, id: s.id, name: s.name, role: s.role, sv: s.sv };
    }
    s.failed += 1;
    var locked = false;
    if (s.failed >= MAX_FAILED) { s.lockedUntil = Date.now() + LOCK_MINUTES * 60000; s.failed = 0; locked = true; }
    writeStaffRow_(s);
    return { ok: false, locked: locked, lockedMinutes: LOCK_MINUTES };
  } finally { lock.releaseLock(); }
}

// One-time account creation. Only sets passwords for accounts that have none yet.
function bootstrap_(p) {
  var lock = lock_();
  try {
    var list = readStaff_(), done = [];
    var hashes = p.hashes || {};
    list.forEach(function (s) {
      if (!s.hash && hashes[s.id]) { s.hash = String(hashes[s.id]); s.failed = 0; s.lockedUntil = 0; writeStaffRow_(s); done.push(s.id); }
    });
    if (!done.length) fail_('Setup is already complete — all accounts already have passwords.', 'FORBIDDEN');
    logActivity_({ id: 'system', name: 'System' }, '-', 'Accounts created', '', '', 'Passwords set for: ' + done.join(', '));
    return { updated: done };
  } finally { lock.releaseLock(); }
}

function setPassword_(user, p, isReset) {
  var lock = lock_();
  try {
    var list = readStaff_();
    var target = user;
    if (isReset) {
      if (user.role !== 'admin') fail_('Only the admin can reset passwords.', 'FORBIDDEN');
      target = findStaff_(list, p.targetId);
      if (!target) fail_('Account not found.', 'VALIDATION');
    } else {
      target = findStaff_(list, user.id);
    }
    if (!/^s1\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(String(p.hash || ''))) fail_('Invalid password data.', 'VALIDATION');
    target.hash = p.hash; target.sv += 1; target.failed = 0; target.lockedUntil = 0;
    writeStaffRow_(target);
    logActivity_(user, '-', isReset ? 'Password reset' : 'Password changed', '', '', 'Account: ' + target.id);
    return { sv: target.sv };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ *
 *  Returns: read / convert
 * ------------------------------------------------------------------ */
function rowToRec_(r, rowNum) {
  var o = { _row: rowNum };
  RETURN_COLS.forEach(function (c, i) { o[c[0]] = cellStr_(r[i]); });
  return o;
}
function readReturns_() {
  var sh = sheet_(SHEET_RETURNS), last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, RETURN_COLS.length).getValues(), out = [];
  for (var i = 0; i < v.length; i++) if (v[i][0] !== '') out.push(rowToRec_(v[i], i + 2));
  return out;
}
function pub_(rec) {
  var o = {};
  RETURN_COLS.forEach(function (c) { if (c[0] !== 'clientRequestId') o[c[0]] = rec[c[0]]; });
  o.archived = rec.archived === 'Yes';
  o.version = Number(rec.version) || 1;
  o.quantity = Number(rec.quantity) || 1;
  return o;
}
function canSee_(user, rec) {
  if (user.role === 'admin') return true;
  return rec.staffId === user.id && rec.archived !== 'Yes';
}
function writeRec_(rec, rowNum) {
  var row = RETURN_COLS.map(function (c) { var v = rec[c[0]]; return v == null ? '' : String(v); });
  var rng = sheet_(SHEET_RETURNS).getRange(rowNum, 1, 1, RETURN_COLS.length);
  rng.setNumberFormat('@');
  rng.setValues([row]);
}
function findRow_(returnId) {
  var sh = sheet_(SHEET_RETURNS), last = sh.getLastRow();
  if (last < 2) return 0;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === returnId) return i + 2;
  return 0;
}
function readOne_(rowNum) {
  var r = sheet_(SHEET_RETURNS).getRange(rowNum, 1, 1, RETURN_COLS.length).getValues()[0];
  return rowToRec_(r, rowNum);
}

/* ------------------------------------------------------------------ *
 *  Validation
 * ------------------------------------------------------------------ */
function normalizeMobile_(s) {
  var d = String(s || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
  return d;
}
function normalizeFields_(input) {
  var out = {};
  Object.keys(input || {}).forEach(function (k) {
    if (EDITABLE.indexOf(k) < 0) return;
    var v = clean_(input[k], LONG_FIELDS[k] || 200);
    if (k === 'customerMobile') v = normalizeMobile_(v);
    if (k === 'quantity' && v !== '') v = String(parseInt(v, 10));
    if (k === 'staffId') v = v.toLowerCase();
    out[k] = v;
  });
  return out;
}
function validate_(rec, keys) {
  var errs = {}, has = function (k) { return keys.indexOf(k) >= 0; };
  var inList = function (v, list) { return list.indexOf(v) >= 0; };
  var urlRe = /^https?:\/\/[^\s]+$/i, numRe = /^\d{1,5}(\.\d{1,2})?$/;
  if (has('requestDate') && !validDate_(rec.requestDate)) errs.requestDate = 'Enter a valid date (DD-MM-YYYY).';
  DATE_FIELDS.slice(1).forEach(function (k) { if (has(k) && rec[k] && !validDate_(rec[k])) errs[k] = 'Enter a valid date (DD-MM-YYYY).'; });
  if (has('source') && !inList(rec.source, META.sources)) errs.source = 'Choose Amazon, Website or Direct.';
  if (has('customerName') && rec.customerName.length < 2) errs.customerName = 'Customer name is required.';
  if (has('customerMobile') && rec.customerMobile && !/^[6-9]\d{9}$/.test(rec.customerMobile)) errs.customerMobile = 'Enter a valid 10-digit Indian mobile number.';
  if ((has('orderId') || has('source')) && (rec.source === 'Amazon' || rec.source === 'Website') && !rec.orderId) errs.orderId = 'Order ID is required for Amazon and Website returns.';
  if (has('batteryModel') && !rec.batteryModel) errs.batteryModel = 'Battery model is required.';
  if (has('voltage') && rec.voltage && !numRe.test(rec.voltage)) errs.voltage = 'Enter a number (e.g. 48).';
  if (has('capacityAh') && rec.capacityAh && !numRe.test(rec.capacityAh)) errs.capacityAh = 'Enter a number (e.g. 30).';
  if (has('quantity')) { var q = Number(rec.quantity); if (!(q >= 1 && q <= 999 && q % 1 === 0)) errs.quantity = 'Quantity must be 1 to 999.'; }
  if (has('returnType') && !inList(rec.returnType, META.returnTypes)) errs.returnType = 'Choose a return type.';
  if (has('status') && !inList(rec.status, META.statuses)) errs.status = 'Choose a valid status.';
  if (has('courierPartner') && rec.courierPartner && !inList(rec.courierPartner, META.couriers)) errs.courierPartner = 'Invalid courier.';
  if (has('outCourierPartner') && rec.outCourierPartner && !inList(rec.outCourierPartner, META.couriers)) errs.outCourierPartner = 'Invalid courier.';
  if (has('batteryCondition') && rec.batteryCondition && !inList(rec.batteryCondition, META.conditions)) errs.batteryCondition = 'Invalid condition.';
  if (has('resolutionType') && rec.resolutionType && !inList(rec.resolutionType, META.resolutionTypes)) errs.resolutionType = 'Invalid resolution type.';
  if (has('resolutionStatus') && rec.resolutionStatus && !inList(rec.resolutionStatus, META.resolutionStatuses)) errs.resolutionStatus = 'Invalid resolution status.';
  ['trackingUrl', 'outTrackingUrl'].forEach(function (k) { if (has(k) && rec[k] && !urlRe.test(rec[k])) errs[k] = 'Must start with http:// or https://'; });
  if (Object.keys(errs).length) fail_('Please fix: ' + Object.keys(errs).map(function (k) { return errs[k]; }).join(' '), 'VALIDATION', errs);
}
function autofill_(rec, prevStatus) {
  if (rec.status !== prevStatus) {
    if (rec.status === 'Received at Company' && !rec.actualReceivingDate) rec.actualReceivingDate = todayStr_();
    if (rec.status === 'Dispatched to Customer' && !rec.dispatchDate) rec.dispatchDate = todayStr_();
  }
}
function findDuplicates_(recs, f) {
  var ids = [];
  recs.forEach(function (r) {
    if (r.archived === 'Yes') return;
    var sameSerial = f.orderId && f.serialNo && r.orderId.toLowerCase() === f.orderId.toLowerCase() && r.serialNo.toLowerCase() === f.serialNo.toLowerCase();
    var sameAwb = f.awb && r.awb && r.awb.toLowerCase() === f.awb.toLowerCase();
    if (sameSerial || sameAwb) ids.push(r.returnId);
  });
  return ids;
}
function nextReturnId_(recs) {
  var key = 'Seq_' + year_(), raw = readSettingsRaw_(), n = Number(raw[key]) || 0, taken = {};
  recs.forEach(function (r) { taken[r.returnId] = true; });
  var id;
  do { n += 1; id = 'RET-' + year_() + '-' + pad_(n, 5); } while (taken[id]);
  setSetting_(key, n);
  return id;
}

/* ------------------------------------------------------------------ *
 *  Activity log
 * ------------------------------------------------------------------ */
function logActivity_(user, returnId, action, prev, next, details) {
  var sh = sheet_(SHEET_LOG), r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, LOG_HEADERS.length).setNumberFormat('@').setValues([[
    returnId, user.name, action, prev || '', next || '', nowStr_(), user.id, clean_(details, 500)
  ]]);
}
function logRowToObj_(r) {
  return { returnId: cellStr_(r[0]), staffName: cellStr_(r[1]), action: cellStr_(r[2]), prev: cellStr_(r[3]), next: cellStr_(r[4]), at: cellStr_(r[5]), staffId: cellStr_(r[6]), details: cellStr_(r[7]) };
}
function readLog_(limit) {
  var sh = sheet_(SHEET_LOG), last = sh.getLastRow();
  if (last < 2) return [];
  var start = Math.max(2, last - limit + 1);
  return sh.getRange(start, 1, last - start + 1, LOG_HEADERS.length).getValues().map(logRowToObj_).reverse();
}

/* ------------------------------------------------------------------ *
 *  Actions
 * ------------------------------------------------------------------ */
function staffForClient_(user, list) {
  return list.map(function (s) {
    var o = { id: s.id, name: s.name, role: s.role, active: s.active, channels: s.channels };
    if (user.role === 'admin') { o.lastLogin = s.lastLogin; o.hasPassword = !!s.hash; o.locked = s.lockedUntil > Date.now(); }
    return o;
  });
}
function userForClient_(s) { return { id: s.id, name: s.name, role: s.role, channels: s.channels }; }
function activityFor_(user, limit) {
  var rows = readLog_(user.role === 'admin' ? limit : 1000);
  if (user.role !== 'admin') rows = rows.filter(function (x) { return x.staffId === user.id; }).slice(0, limit);
  return rows;
}

function init_(user) {
  var recs = readReturns_().filter(function (r) { return canSee_(user, r); });
  return {
    user: userForClient_(user), meta: META, settings: publicSettings_(), staff: staffForClient_(user, readStaff_()),
    returns: recs.map(pub_), activity: activityFor_(user, 60), serverTime: nowStr_()
  };
}

function createReturn_(user, p) {
  var f = normalizeFields_(p.fields);
  var reqId = clean_(p.clientRequestId, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(reqId)) fail_('Missing request id. Please reload the page.', 'VALIDATION');
  var list = readStaff_(), owner = user;
  if (user.role === 'admin') {
    owner = findStaff_(list, f.staffId || user.id);
    if (!owner || !owner.active) fail_('Please choose an active staff member.', 'VALIDATION', { staffId: 'Choose a staff member.' });
  } else if (user.channels.indexOf(f.source) < 0) {
    fail_('You are not assigned to the "' + (f.source || '') + '" channel. Ask the admin to update your channels.', 'FORBIDDEN');
  }
  f.staffId = owner.id;
  f.quantity = f.quantity || '1';
  f.resolutionStatus = f.resolutionStatus || 'Not Started';
  var keys = EDITABLE.slice();
  validate_(f, keys);

  var lock = lock_();
  try {
    var recs = readReturns_();
    for (var i = 0; i < recs.length; i++) {
      if (recs[i].clientRequestId === reqId) return { record: pub_(recs[i]), duplicate: true };
    }
    if (!p.force) {
      var dups = findDuplicates_(recs, f);
      if (dups.length) fail_('Possible duplicate of ' + dups.slice(0, 3).join(', ') + ' (same Order ID + Serial No, or same AWB).', 'DUPLICATE', { ids: dups });
    }
    var now = nowStr_();
    var rec = {};
    RETURN_COLS.forEach(function (c) { rec[c[0]] = ''; });
    EDITABLE.forEach(function (k) { rec[k] = f[k] == null ? '' : f[k]; });
    rec.staffName = owner.name;
    rec.returnId = nextReturnId_(recs);
    rec.clientRequestId = reqId;
    rec.version = '1';
    rec.createdAt = now; rec.createdBy = user.name; rec.updatedAt = now; rec.updatedBy = user.name; rec.statusUpdatedAt = now;
    autofill_(rec, '');
    var rowNum = sheet_(SHEET_RETURNS).getLastRow() + 1;
    writeRec_(rec, rowNum);
    logActivity_(user, rec.returnId, 'Return Created', '', rec.status, rec.source + ' | ' + rec.customerName + ' | ' + rec.batteryModel);
    SpreadsheetApp.flush();
    return { record: pub_(rec) };
  } finally { lock.releaseLock(); }
}

function updateReturn_(user, p) {
  var id = clean_(p.returnId, 40);
  var incoming = normalizeFields_(p.changes);
  var changes = {};
  Object.keys(incoming).forEach(function (k) {
    if (user.role !== 'admin' && ADMIN_ONLY_FIELDS.indexOf(k) >= 0) return; // staff cannot change these; silently ignored
    changes[k] = incoming[k];
  });

  var lock = lock_();
  try {
    var rowNum = findRow_(id);
    if (!rowNum) fail_('Return not found.', 'VALIDATION');
    var rec = readOne_(rowNum);
    if (!canSee_(user, rec)) fail_('You do not have access to this return.', 'FORBIDDEN');
    if (rec.archived === 'Yes') fail_('This return is archived. Restore it before editing.', 'VALIDATION');
    if (Number(p.version) !== Number(rec.version)) {
      fail_('This return was changed by ' + (rec.updatedBy || 'someone else') + ' at ' + rec.updatedAt + '. Please reload the latest data.', 'CONFLICT', { record: pub_(rec) });
    }
    var list = readStaff_(), changedKeys = [];
    Object.keys(changes).forEach(function (k) { if (String(changes[k]) !== String(rec[k])) changedKeys.push(k); });
    if (!changedKeys.length) return { record: pub_(rec), unchanged: true };

    var prevStatus = rec.status, merged = {};
    RETURN_COLS.forEach(function (c) { merged[c[0]] = rec[c[0]]; });
    changedKeys.forEach(function (k) { merged[k] = changes[k]; });
    if (changedKeys.indexOf('staffId') >= 0) {
      var ns = findStaff_(list, merged.staffId);
      if (!ns || !ns.active) fail_('Choose an active staff member.', 'VALIDATION', { staffId: 'Choose a staff member.' });
      merged.staffName = ns.name;
    }
    if (user.role !== 'admin' && changedKeys.indexOf('source') >= 0) fail_('Forbidden', 'FORBIDDEN');
    validate_(merged, changedKeys);
    autofill_(merged, prevStatus);
    var now = nowStr_();
    merged.version = String((Number(rec.version) || 1) + 1);
    merged.updatedAt = now; merged.updatedBy = user.name;
    if (merged.status !== prevStatus) merged.statusUpdatedAt = now;
    writeRec_(merged, rowNum);

    var others = changedKeys.filter(function (k) { return k !== 'status'; }).map(function (k) { return LABEL[k]; });
    if (merged.status !== prevStatus) {
      logActivity_(user, id, 'Status Updated', prevStatus, merged.status, others.length ? 'Also edited: ' + others.join(', ') : '');
    } else {
      logActivity_(user, id, 'Record Updated', merged.status, merged.status, 'Edited: ' + others.join(', '));
    }
    SpreadsheetApp.flush();
    return { record: pub_(merged) };
  } finally { lock.releaseLock(); }
}

function archive_(user, p, archive) {
  if (user.role !== 'admin') fail_('Only the admin can archive or restore returns.', 'FORBIDDEN');
  var id = clean_(p.returnId, 40);
  var lock = lock_();
  try {
    var rowNum = findRow_(id);
    if (!rowNum) fail_('Return not found.', 'VALIDATION');
    var rec = readOne_(rowNum);
    if (p.version != null && Number(p.version) !== Number(rec.version)) {
      fail_('This return was changed by ' + (rec.updatedBy || 'someone else') + '. Please reload the latest data.', 'CONFLICT', { record: pub_(rec) });
    }
    rec.archived = archive ? 'Yes' : '';
    rec.version = String((Number(rec.version) || 1) + 1);
    rec.updatedAt = nowStr_(); rec.updatedBy = user.name;
    writeRec_(rec, rowNum);
    logActivity_(user, id, archive ? 'Archived' : 'Restored', rec.status, rec.status, '');
    SpreadsheetApp.flush();
    return { record: pub_(rec) };
  } finally { lock.releaseLock(); }
}

function getActivity_(user, p) {
  var limit = Math.min(Math.max(Number(p.limit) || 200, 1), 1000);
  if (p.returnId) {
    var id = clean_(p.returnId, 40), rowNum = findRow_(id);
    if (!rowNum || !canSee_(user, readOne_(rowNum))) fail_('You do not have access to this return.', 'FORBIDDEN');
    return { entries: readLog_(3000).filter(function (x) { return x.returnId === id; }).slice(0, 200) };
  }
  var rows = activityFor_(user, limit);
  if (user.role === 'admin' && p.staffId) rows = rows.filter(function (x) { return x.staffId === String(p.staffId); });
  return { entries: rows };
}

function saveSettings_(user, p) {
  if (user.role !== 'admin') fail_('Only the admin can change settings.', 'FORBIDDEN');
  var lock = lock_();
  try {
    var s = p.settings || {}, saved = [];
    Object.keys(s).forEach(function (k) {
      var v = clean_(s[k], 300);
      if (NUMERIC_SETTINGS.indexOf(k) >= 0) {
        if (!/^\d{1,3}$/.test(v) || Number(v) < 1 || Number(v) > 365) fail_(k + ' must be a number between 1 and 365.', 'VALIDATION');
      } else if (k === 'CompanyName' || k === 'CompanyTagline') {
        if (k === 'CompanyName' && v.length < 2) fail_('Company name is required.', 'VALIDATION');
      } else if (k.indexOf('Track_') === 0 && META.couriers.indexOf(k.slice(6)) >= 0) {
        if (v && !/^https?:\/\/[^\s]+$/i.test(v)) fail_('Tracking links must start with http:// or https://', 'VALIDATION');
      } else { return; }
      setSetting_(k, v); saved.push(k);
    });
    if (saved.length) logActivity_(user, '-', 'Settings Updated', '', '', saved.join(', '));
    SpreadsheetApp.flush();
    return { settings: publicSettings_() };
  } finally { lock.releaseLock(); }
}

function saveStaff_(user, p) {
  if (user.role !== 'admin') fail_('Only the admin can manage accounts.', 'FORBIDDEN');
  var name = clean_(p.name, 40);
  if (name.length < 2) fail_('Name must be at least 2 characters.', 'VALIDATION');
  var channels = (p.channels || []).filter(function (c) { return META.sources.indexOf(c) >= 0; });
  var lock = lock_();
  try {
    var list = readStaff_(), s = findStaff_(list, p.id);
    if (!s) fail_('Account not found.', 'VALIDATION');
    var active = !!p.active;
    if (s.id === user.id && !active) fail_('You cannot disable your own account.', 'VALIDATION');
    var nameChanged = s.name !== name;
    if (s.active && !active) s.sv += 1; // kicks the person out immediately
    s.name = name; s.active = active;
    if (s.role !== 'admin') s.channels = channels;
    writeStaffRow_(s);
    if (nameChanged) { // keep the readable Staff Name column in sync
      var sh = sheet_(SHEET_RETURNS), last = sh.getLastRow();
      if (last >= 2) {
        var idRng = sh.getRange(2, COL.staffId + 1, last - 1, 1), nmRng = sh.getRange(2, COL.staffName + 1, last - 1, 1);
        var ids = idRng.getValues(), names = nmRng.getValues(), changed = false;
        for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === s.id && names[i][0] !== name) { names[i][0] = name; changed = true; }
        if (changed) nmRng.setValues(names);
      }
    }
    logActivity_(user, '-', 'Staff Updated', '', '', s.id + ' | ' + name + ' | ' + (s.channels.join('/') || 'no channels') + ' | ' + (active ? 'active' : 'disabled'));
    SpreadsheetApp.flush();
    return { staff: staffForClient_(user, readStaff_()) };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ *
 *  ONE-TIME SETUP — run this from the Apps Script editor
 * ------------------------------------------------------------------ */
function setupSheets() {
  var ss = ss_();
  ss.setSpreadsheetTimeZone(TZ);
  var returnHeaders = RETURN_COLS.map(function (c) { return c[1]; });
  var returns = ensureSheet_(ss, SHEET_RETURNS, returnHeaders, 'Returns');
  ensureSheet_(ss, SHEET_STAFF, STAFF_HEADERS);
  ensureSheet_(ss, SHEET_LOG, LOG_HEADERS);
  var settings = ensureSheet_(ss, SHEET_SETTINGS, ['Key', 'Value']);

  var staff = ss.getSheetByName(SHEET_STAFF);
  if (staff.getLastRow() < 2) {
    var seed = [
      ['admin', 'Admin', 'admin', 'Amazon,Website,Direct', 'TRUE', '', '1', '0', '0', ''],
      ['staff1', 'Staff 1', 'staff', 'Amazon', 'TRUE', '', '1', '0', '0', ''],
      ['staff2', 'Staff 2', 'staff', 'Website', 'TRUE', '', '1', '0', '0', ''],
      ['staff3', 'Staff 3', 'staff', 'Direct', 'TRUE', '', '1', '0', '0', '']
    ];
    staff.getRange(2, 1, seed.length, seed[0].length).setNumberFormat('@').setValues(seed);
  }
  var existing = {};
  settings.getDataRange().getValues().forEach(function (r) { existing[String(r[0])] = true; });
  DEFAULT_SETTINGS.forEach(function (kv) { if (!existing[kv[0]]) setSetting_(kv[0], kv[1]); });

  var def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  returns.setColumnWidths(1, RETURN_COLS.length, 150);
  var widths = [120, 100, 90, 160, 160, 110, 150, 130, 200, 120, 150, 160, 110, 100, 220];
  widths.forEach(function (w, i) { returns.setColumnWidth(i + 1, w); });
  returns.showColumns(1, RETURN_COLS.length);
  returns.hideColumns(VISIBLE_COLS + 1, RETURN_COLS.length - VISIBLE_COLS); // compact view

  var props = PropertiesService.getScriptProperties(), msg;
  if (!props.getProperty('API_SECRET')) {
    var secret = randomToken_(); props.setProperty('API_SECRET', secret);
    msg = '\n\n=== COPY THESE INTO NETLIFY (Site settings > Environment variables) ===\n' +
      'APPS_SCRIPT_SECRET = ' + secret + '\n' +
      'SESSION_SECRET     = ' + randomToken_() + '\n' +
      'SETUP_KEY          = ' + randomToken_().slice(0, 32) + '\n' +
      '=== (APPS_SCRIPT_URL is the Web App URL you get in the next step) ===\n';
  } else {
    msg = '\nTabs are ready. API_SECRET already exists in Script Properties (unchanged).\n' +
      'If you lost it, open Project Settings > Script Properties to view it.\n';
  }
  console.log('Setup finished: tabs created, headers written, default staff and settings added.' + msg);
}

function ensureSheet_(ss, name, headers, tabColor) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  sh.getRange(1, 1, 1, headers.length).setNumberFormat('@').setValues([headers])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#0f1b3d').setWrap(true).setVerticalAlignment('middle');
  sh.setFrozenRows(1);
  // Plain-text format keeps DD-MM-YYYY dates, phone numbers and "+" values exactly as typed.
  sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), headers.length).setNumberFormat('@');
  return sh;
}

function randomToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}
