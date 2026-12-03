// Local self-test: runs Code.gs against an in-memory fake Google Sheet and api.js against that backend.
// Usage: node scripts/test-backend.js
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const sheets = {};
function mkSheet(name){ const s={name,data:[[]],getLastRow(){return this.data.filter(r=>r.some(c=>c!==''&&c!==undefined)).length?this.data.length:0;},
  getMaxRows(){return 1000},getMaxColumns(){return 50},insertColumnsAfter(){},setFrozenRows(){},setColumnWidths(){},setColumnWidth(){},showColumns(){},hideColumns(){},
  getDataRange(){return rng(this,1,1,this.data.length,Math.max(...this.data.map(r=>r.length),1));},
  getRange(r,c,nr,nc){return rng(this,r,c,nr||1,nc||1);}}; sheets[name]=s; return s;}
function rng(s,r,c,nr,nc){const o={setNumberFormat(){return o},setFontWeight(){return o},setFontColor(){return o},setBackground(){return o},setWrap(){return o},setVerticalAlignment(){return o},
 getValues(){const out=[];for(let i=0;i<nr;i++){const row=[];for(let j=0;j<nc;j++){const v=(s.data[r-1+i]||[])[c-1+j];row.push(v===undefined?'':v)}out.push(row)}return out},
 setValues(v){v.forEach((row,i)=>{while(s.data.length<r+i)s.data.push([]);const t=s.data[r-1+i];row.forEach((x,j)=>{t[c-1+j]=x})});return o},
 setValue(v){return o.setValues([[v]])}};return o;}
const props={};
const ctx={console,
 SpreadsheetApp:{getActiveSpreadsheet:()=>({setSpreadsheetTimeZone(){},getSheetByName:n=>sheets[n]||null,insertSheet:n=>mkSheet(n),getSheets:()=>Object.values(sheets),deleteSheet(){}}),flush(){}},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 Utilities:{formatDate:(d,tz,f)=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(d).reduce((a,x)=>(a[x.type]=x.value,a),{});
   return f.replace('dd',p.day).replace('MM',p.month).replace('yyyy',p.year).replace('HH',p.hour).replace('mm',p.minute).replace('ss',p.second)},
   getUuid:()=>require('crypto').randomUUID()},
 ContentService:{createTextOutput:t=>({t,setMimeType(){return this}}),MimeType:{JSON:1}}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
vm.runInContext('setupSheets()',ctx);
const secret=props.API_SECRET; assert(secret&&secret.length>=60);
const call=(action,payload,user)=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({secret,action,payload,user})}}).t);
const appsFetch=async(url,opts)=>({text:async()=>JSON.stringify(call(...(b=>[b.action,b.payload,b.user])(JSON.parse(opts.body))))});
// wrong secret
assert.strictEqual(JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({secret:'x',action:'ping'})}}).t).code,'FORBIDDEN');

process.env.APPS_SCRIPT_URL='http://x'; process.env.APPS_SCRIPT_SECRET=secret; process.env.SESSION_SECRET='s'.repeat(40); process.env.SETUP_KEY='k'.repeat(20);
global.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);b.secret===secret||(()=>{throw 0})();return {text:async()=>JSON.stringify(call(b.action,b.payload,b.user))}};
const api=require('../netlify/functions/api.js');
let cookie='';
const H=(extra)=>({'x-requested-with':'bms','content-type':'application/json',host:'site.test',origin:'https://site.test',cookie,...extra});
const hit=async(action,payload,over)=>{const r=await api.handler({httpMethod:'POST',headers:H(over),body:JSON.stringify({action,payload})});const j=JSON.parse(r.body);const sc=r.headers['Set-Cookie'];if(sc)cookie=sc.split(';')[0];return{status:r.statusCode,...j};};
(async()=>{
 const t=(n)=>console.log('  ✓',n);
 // CSRF / headers
 let r=await api.handler({httpMethod:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.strictEqual(r.statusCode,403);t('rejects requests without CSRF header');
 r=await hit('init',{});assert.strictEqual(r.status,401);t('data requires login');
 // setup
 r=await hit('bootstrap',{setupKey:'wrong',passwords:{admin:'Admin1234'}});assert.strictEqual(r.status,403);t('setup key enforced');
 r=await hit('bootstrap',{setupKey:'k'.repeat(20),passwords:{admin:'short'}});assert.strictEqual(r.status,400);t('weak password rejected');
 r=await hit('bootstrap',{setupKey:'k'.repeat(20),passwords:{admin:'Admin1234',staff1:'Staff1pass1',staff2:'Staff2pass2',staff3:'Staff3pass3'}});assert(r.ok);t('accounts created');
 r=await hit('bootstrap',{setupKey:'k'.repeat(20),passwords:{admin:'Other1234'}});assert.strictEqual(r.status,403);t('setup cannot be re-run');
 assert(!JSON.stringify(sheets.Staff.data).includes('Admin1234'));t('only hashes stored in sheet');
 // login
 r=await hit('login',{username:'admin',password:'nope1234'});assert.strictEqual(r.status,401);
 r=await hit('login',{username:'ghost',password:'nope1234'});assert.strictEqual(r.status,401);t('bad logins rejected');
 for(let i=0;i<5;i++)r=await hit('login',{username:'staff3',password:'bad'+i});assert.strictEqual(r.status,429);
 r=await hit('login',{username:'staff3',password:'Staff3pass3'});assert.strictEqual(r.status,429);t('account locks after 5 failures');
 // staff1 session
 cookie='';r=await hit('login',{username:'staff1',password:'Staff1pass1'});assert(r.ok);const staff1=cookie;
 r=await hit('init',{});assert(r.ok&&r.data.user.role==='staff'&&r.data.returns.length===0);t('staff login + init');
 const f={requestDate:'02-12-2026',orderId:'404-1',customerName:'Ravi',batteryModel:'48V30',source:'Amazon',returnType:'RTO',status:'Return Requested',quantity:'1',customerMobile:'+91 98765 43210',serialNo:'S1',awb:'A1'};
 r=await hit('createReturn',{fields:f,clientRequestId:'req-0001-aaaa'});assert(r.ok,JSON.stringify(r));const id=r.data.record.returnId;assert(/^RET-2026-00001$|^RET-\d{4}-00001$/.test(id));assert.strictEqual(r.data.record.customerMobile,'9876543210');t('create return '+id);
 r=await hit('createReturn',{fields:f,clientRequestId:'req-0001-aaaa'});assert(r.ok&&r.data.duplicate&&r.data.record.returnId===id);t('double-submit creates no duplicate');
 assert.strictEqual(sheets.Returns.data.length,2);
 r=await hit('createReturn',{fields:f,clientRequestId:'req-0002-bbbb'});assert.strictEqual(r.code,'DUPLICATE');t('content duplicate warned');
 r=await hit('createReturn',{fields:{...f,source:'Website',serialNo:'S9',awb:'A9'},clientRequestId:'req-0003-cccc'});assert.strictEqual(r.code,'FORBIDDEN');t('staff blocked from unassigned channel');
 r=await hit('createReturn',{fields:{...f,serialNo:'S2',awb:'A2',customerName:'',voltage:'abc'},clientRequestId:'req-0004-dddd'});assert.strictEqual(r.code,'VALIDATION');t('validation errors returned');
 // update + concurrency
 r=await hit('updateReturn',{returnId:id,version:1,changes:{status:'Received at Company'}});assert(r.ok&&r.data.record.version===2&&r.data.record.actualReceivingDate);t('status update, version bump, auto receive date');
 r=await hit('updateReturn',{returnId:id,version:1,changes:{status:'Testing Pending'}});assert.strictEqual(r.code,'CONFLICT');t('stale edit rejected (no silent overwrite)');
 r=await hit('updateReturn',{returnId:id,version:2,changes:{source:'Website',batteryCondition:'Swollen Battery'}});assert(r.ok&&r.data.record.source==='Amazon'&&r.data.record.batteryCondition==='Swollen Battery');t('staff cannot change channel');
 r=await hit('archiveReturn',{returnId:id});assert.strictEqual(r.status,403);t('staff cannot archive');
 // staff2 cannot see staff1 record
 cookie='';await hit('login',{username:'staff2',password:'Staff2pass2'});r=await hit('init',{});assert.strictEqual(r.data.returns.length,0);
 r=await hit('updateReturn',{returnId:id,version:3,changes:{remarks:'x'}});assert.strictEqual(r.status,403);t('staff cannot see/edit others\' records');
 // admin
 cookie='';await hit('login',{username:'admin',password:'Admin1234'});r=await hit('init',{});assert.strictEqual(r.data.returns.length,1);assert(r.data.staff[0].hasPassword!==undefined);
 r=await hit('archiveReturn',{returnId:id,version:3});assert(r.ok&&r.data.record.archived);
 const aflag=await hit('init',{});assert(aflag.data.returns[0].archived);
 r=await hit('restoreReturn',{returnId:id});assert(r.ok&&!r.data.record.archived);t('admin archive/restore (never deleted)');
 r=await hit('saveSettings',{settings:{OverdueDays:'10',CompanyName:'ACME',Evil:'x'}});assert(r.ok&&r.data.settings.OverdueDays==='10'&&!r.data.settings.Evil);
 r=await hit('saveSettings',{settings:{OverdueDays:'0'}});assert.strictEqual(r.status,400);t('settings saved + validated');
 r=await hit('saveStaff',{id:'staff1',name:'Ramesh',channels:['Amazon','Direct'],active:true});assert(r.ok);assert.strictEqual(sheets.Returns.data[1][ctx.COL.staffName],'Ramesh');t('rename staff syncs Returns sheet');
 r=await hit('getActivity',{limit:50});assert(r.data.entries.length>=5&&r.data.entries[0].at);t('activity log written');
 // password change / reset / session invalidation
 r=await hit('resetPassword',{targetId:'staff2',newPassword:'NewPass123'});assert(r.ok);
 const adminCookie=cookie;cookie='';r=await hit('login',{username:'staff2',password:'Staff2pass2'});assert.strictEqual(r.status,401);r=await hit('login',{username:'staff2',password:'NewPass123'});assert(r.ok);t('admin password reset works');
 r=await hit('changePassword',{oldPassword:'wrong111',newPassword:'Another123'});assert.strictEqual(r.status,400);r=await hit('changePassword',{oldPassword:'NewPass123',newPassword:'Another123'});assert(r.ok);r=await hit('init',{});assert(r.ok);t('own password change keeps session');
 cookie=adminCookie;await hit('saveStaff',{id:'staff1',name:'Ramesh',channels:['Amazon'],active:false});cookie=staff1;r=await hit('init',{});assert.strictEqual(r.status,401);t('disabled user is kicked out immediately');
 cookie=adminCookie;r=await hit('saveStaff',{id:'admin',name:'Admin',channels:[],active:false});assert.strictEqual(r.status,400);t('admin cannot lock self out');
 // tampered cookie
 cookie='bms_session=abc.def';r=await hit('init',{});assert.strictEqual(r.status,401);t('forged cookie rejected');
 console.log('\nALL BACKEND TESTS PASSED');
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
