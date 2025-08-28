import { add, put, del, getAll, getByKey, clearStore } from './db.js';
import { makeSignature } from './signature.js';

/* ---------------- Utilities ---------------- */
const $ = (sel, root=document)=>root.querySelector(sel);
const $$ = (sel, root=document)=>Array.from(root.querySelectorAll(sel));
const fmt = (n)=> Number(n||0).toLocaleString('ar-EG', {minimumFractionDigits:2, maximumFractionDigits:2});
const todayStr = ()=> new Date().toISOString().slice(0,10);
const rowTpl = $('#rowActionsTpl').content;

/* Settings (VAT) */
const defaultSettings = {
  officeName: 'سونا للتوظيف - العين',
  vatNumber: '',
  showVatNumber: true,
  vatRate: 5,
};
function loadSettings(){
  const s = JSON.parse(localStorage.getItem('sona_settings')||'null') || defaultSettings;
  return s;
}
function saveSettings(s){
  localStorage.setItem('sona_settings', JSON.stringify(s));
}

/* Auth */
let currentUser = null;
async function ensureDefaultAdmin(){
  // If no users, create default admin (admin/1234)
  const users = await getAll('users');
  if(users.length === 0){
    const hash = await hashPass('sona');
    await add('users', { username:'sona', display:'سونا', role:'admin', passwordHash: hash, forceReset:false, createdAt: Date.now() });
  }
}
async function hashPass(pw){
  if(window.crypto?.subtle){
    const enc = new TextEncoder().encode(pw);
    const h = await crypto.subtle.digest('SHA-256', enc);
    return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('');
  } else {
    // Weak fallback
    return btoa(pw).split('').reverse().join('');
  }
}
async function login(username, password){
  const users = await getAll('users');
  const u = users.find(u=>u.username===username);
  if(!u) return {ok:false, msg:'مستخدم غير موجود'};
  const hp = await hashPass(password);
  if(hp !== u.passwordHash) return {ok:false, msg:'كلمة مرور غير صحيحة'};
  currentUser = {id:u.id, username:u.username, role:u.role, display:u.display};
  localStorage.setItem('sona_current_user', JSON.stringify(currentUser));
  return {ok:true, user: currentUser, forceReset: u.forceReset};
}
function logout(){
  currentUser = null;
  localStorage.removeItem('sona_current_user');
  location.reload();
}

/* Init */
const authScreen = $('#authScreen');
const appScreen = $('#appScreen');
const views = $$('.view');
const navItems = $$('.nav-item');
$('#btnLogout').addEventListener('click', logout);

function showView(id){
  views.forEach(v=>v.classList.remove('visible'));
  $('#'+id).classList.add('visible');
  navItems.forEach(n=>n.classList.toggle('active', n.dataset.target===id));
}

function showApp(){
  authScreen.classList.remove('visible');
  appScreen.classList.add('visible');
  const u = JSON.parse(localStorage.getItem('sona_current_user')||'null');
  $('#currentUserBadge').textContent = u ? `${u.display} (${u.role==='admin'?'مسؤول':'موظف'})` : '';
  showView('dashboard');
  refreshAll();
}

$('#loginForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const u = $('#username').value.trim();
  const p = $('#password').value;
  const res = await login(u,p);
  if(!res.ok){ alert(res.msg); return; }
  if(res.forceReset){
    const newPw = prompt('يجب تغيير كلمة المرور الآن. أدخل كلمة مرور جديدة:');
    if(newPw && newPw.length>=4){
      const users = await getAll('users');
      const me = users.find(x=>x.username===u);
      me.passwordHash = await hashPass(newPw);
      me.forceReset = false;
      await put('users', me);
      alert('تم التغيير بنجاح.');
    } else {
      alert('لم يتم التغيير. سيتم استخدام كلمة المرور الحالية.');
    }
  }
  showApp();
});

navItems.forEach(n=>n.addEventListener('click', ()=>showView(n.dataset.target)));

/* ----------- Signatures setup ----------- */
const sigs = {};
['t_sig1','t_sig2','t_sig3','p_sigSponsor','p_sigSona'].forEach(id=>{
  const c = $('#'+id);
  // set canvas size responsively
  const resize = ()=>{
    c.width = c.clientWidth; c.height = c.clientHeight;
  };
  window.addEventListener('resize', resize);
  resize();
  sigs[id] = makeSignature(c);
});
$$('[data-clear]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    const sel = btn.getAttribute('data-clear');
    sigs[sel.replace('#','')].clear();
  });
});

/* ----------- Temporary Contracts ----------- */
const tForm = $('#tempContractForm');
$('#btnNewTempContract').addEventListener('click', ()=>{
  tForm.classList.remove('hidden');
  tForm.dataset.editId = '';
  tForm.reset && tForm.reset();
  $('#t_empSalary').value = '';
  ['t_sig1','t_sig2','t_sig3'].forEach(id=>sigs[id].clear());
});
$('#t_btnCancel').addEventListener('click', ()=> tForm.classList.add('hidden'));
$('#t_btnPrint').addEventListener('click', ()=> window.print());

tForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const rec = {
    secondParty: $('#t_secondParty').value.trim(),
    empName: $('#t_empName').value.trim(),
    empJob: $('#t_empJob').value.trim(),
    empSalary: Number($('#t_empSalary').value||0),
    thirdParty: $('#t_thirdParty').value.trim(),
    empPhone: $('#t_empPhone').value.trim(),
    terms: $('#t_terms').value.trim(),
    sig1: sigs['t_sig1'].data(),
    sig2: sigs['t_sig2'].data(),
    sig3: sigs['t_sig3'].data(),
    createdAt: Date.now(),
    createdBy: currentUser?.username||'unknown',
  };
  if(tForm.dataset.editId){
    rec.id = Number(tForm.dataset.editId);
    await put('tempContracts', rec);
  }else{
    await add('tempContracts', rec);
  }
  tForm.classList.add('hidden');
  await renderTempTable();
  alert('تم حفظ العقد المؤقت.');
});

async function renderTempTable(){
  const rows = await getAll('tempContracts');
  const tbody = $('#t_table tbody');
  tbody.innerHTML='';
  rows.sort((a,b)=>b.createdAt-a.createdAt).forEach((r,i)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.id}</td>
      <td>${r.secondParty||'-'}</td>
      <td>${r.empName||'-'}</td>
      <td>${fmt(r.empSalary)}</td>
      <td>${new Date(r.createdAt).toLocaleDateString('ar-EG')}</td>
      <td></td>`;
    const cell = tr.lastElementChild;
    const actions = rowTpl.cloneNode(true);
    actions.querySelector('.act-edit').addEventListener('click', ()=>editTemp(r));
    actions.querySelector('.act-del').addEventListener('click', async()=>{
      if(confirm('حذف هذا السجل؟')){ await del('tempContracts', r.id); renderTempTable(); }
    });
    actions.querySelector('.act-print').addEventListener('click', ()=>window.print());
    cell.appendChild(actions);
    tbody.appendChild(tr);
  });
}
function editTemp(r){
  tForm.classList.remove('hidden');
  tForm.dataset.editId = r.id;
  $('#t_secondParty').value = r.secondParty||'';
  $('#t_empName').value = r.empName||'';
  $('#t_empJob').value = r.empJob||'';
  $('#t_empSalary').value = r.empSalary||0;
  $('#t_thirdParty').value = r.thirdParty||'';
  $('#t_empPhone').value = r.empPhone||'';
  $('#t_terms').value = r.terms||'';
  ['t_sig1','t_sig2','t_sig3'].forEach(id=>{
    sigs[id].clear();
    // Cannot redraw easily; leave blank or future: draw image back
  });
}

/* ----------- Permanent Contracts ----------- */
const pForm = $('#permContractForm');
$('#btnNewPermContract').addEventListener('click', ()=>{
  pForm.classList.remove('hidden');
  pForm.dataset.editId='';
  pForm.reset && pForm.reset();
  $('#p_hasGuarantee').checked=false;
  $('#p_guaranteeDays').disabled=true;
  ['p_sigSponsor','p_sigSona'].forEach(id=>sigs[id].clear());
});
$('#p_btnCancel').addEventListener('click', ()=> pForm.classList.add('hidden'));
$('#p_btnPrint').addEventListener('click', ()=> window.print());
$('#p_hasGuarantee').addEventListener('change', (e)=>{
  $('#p_guaranteeDays').disabled = !e.target.checked;
});

async function fileToBase64(file){
  if(!file) return '';
  return new Promise((resolve, reject)=>{
    const fr = new FileReader();
    fr.onload = ()=>resolve(fr.result);
    fr.onerror = ()=>reject(fr.error);
    fr.readAsDataURL(file);
  });
}

pForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const rec = {
    amount: Number($('#p_amount').value||0),
    start: $('#p_start').value,
    end: $('#p_end').value,
    hasGuarantee: $('#p_hasGuarantee').checked,
    guaranteeDays: Number($('#p_guaranteeDays').value||0),
    sponsorName: $('#p_sponsorName').value.trim(),
    sponsorPhone: $('#p_sponsorPhone').value.trim(),
    sponsorNationality: $('#p_sponsorNationality').value.trim(),
    sponsorAddress: $('#p_sponsorAddress').value.trim(),
    sponsorIdImg: await fileToBase64($('#p_sponsorId').files[0]),
    sponsorPassportImg: await fileToBase64($('#p_sponsorPassport').files[0]),
    empPhone: $('#p_empPhone').value.trim(),
    empName: $('#p_empName').value.trim(),
    empJob: $('#p_empJob').value.trim(),
    empSalary: Number($('#p_empSalary').value||0),
    empPassportImg: await fileToBase64($('#p_empPassport').files[0]),
    empIdImg: await fileToBase64($('#p_empId').files[0]),
    terms: $('#p_terms').value.trim(),
    sigSponsor: sigs['p_sigSponsor'].data(),
    sigSona: sigs['p_sigSona'].data(),
    createdAt: Date.now(),
    createdBy: currentUser?.username||'unknown',
  };
  if(pForm.dataset.editId){
    rec.id = Number(pForm.dataset.editId);
    await put('permContracts', rec);
  } else {
    await add('permContracts', rec);
  }
  pForm.classList.add('hidden');
  await renderPermTable();
  alert('تم حفظ العقد الدائم.');
});

async function renderPermTable(){
  const rows = await getAll('permContracts');
  const tbody = $('#p_table tbody');
  tbody.innerHTML='';
  rows.sort((a,b)=>b.createdAt-a.createdAt).forEach((r,i)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.id}</td>
      <td>${r.sponsorName || '-'}</td>
      <td>${r.empName || '-'}</td>
      <td>${fmt(r.amount)}</td>
      <td>${r.start || '-'} - ${r.end || '-'}</td>
      <td></td>`;
    const cell = tr.lastElementChild;
    const actions = rowTpl.cloneNode(true);
    actions.querySelector('.act-edit').addEventListener('click', ()=>editPerm(r));
    actions.querySelector('.act-del').addEventListener('click', async()=>{
      if(confirm('حذف هذا السجل؟')){ await del('permContracts', r.id); renderPermTable(); }
    });
    actions.querySelector('.act-print').addEventListener('click', ()=>window.print());
    cell.appendChild(actions);
    tbody.appendChild(tr);
  });
}
function editPerm(r){
  pForm.classList.remove('hidden');
  pForm.dataset.editId = r.id;
  $('#p_amount').value = r.amount||0;
  $('#p_start').value = r.start||'';
  $('#p_end').value = r.end||'';
  $('#p_hasGuarantee').checked = !!r.hasGuarantee;
  $('#p_guaranteeDays').disabled = !r.hasGuarantee;
  $('#p_guaranteeDays').value = r.guaranteeDays||0;
  $('#p_sponsorName').value = r.sponsorName||'';
  $('#p_sponsorPhone').value = r.sponsorPhone||'';
  $('#p_sponsorNationality').value = r.sponsorNationality||'';
  $('#p_sponsorAddress').value = r.sponsorAddress||'';
  $('#p_empPhone').value = r.empPhone||'';
  $('#p_empName').value = r.empName||'';
  $('#p_empJob').value = r.empJob||'';
  $('#p_empSalary').value = r.empSalary||0;
  $('#p_terms').value = r.terms||'';
  ['p_sigSponsor','p_sigSona'].forEach(id=>sigs[id].clear());
  // Not redrawing signatures/doc images for simplicity
}

/* ----------- Payments + VAT 5% ----------- */
const payForm = $('#paymentForm');
$('#btnNewPayment').addEventListener('click', async()=>{
  payForm.classList.remove('hidden');
  payForm.dataset.editId='';
  $('#pay_date').value = todayStr();
  await fillEmployeesSelect($('#pay_employee'));
  $('#pay_amount').value='';
  $('#pay_vat').value='';
  $('#pay_total').value='';
  $('#pay_desc').value='';
  $('#pay_paid').checked = true;
});
$('#pay_btnCancel').addEventListener('click', ()=> payForm.classList.add('hidden'));
$('#pay_amount').addEventListener('input', updateVatTotal);

function updateVatTotal(){
  const settings = loadSettings();
  const amount = Number($('#pay_amount').value||0);
  const vat = amount * (settings.vatRate/100);
  const total = amount + vat;
  $('#pay_vat').value = vat.toFixed(2);
  $('#pay_total').value = total.toFixed(2);
}

payForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const rec = {
    date: $('#pay_date').value,
    employee: $('#pay_employee').value,
    method: $('#pay_method').value,
    desc: $('#pay_desc').value.trim(),
    amount: Number($('#pay_amount').value||0),
    vat: Number($('#pay_vat').value||0),
    total: Number($('#pay_total').value||0),
    paid: $('#pay_paid').checked,
    createdAt: Date.now(),
    createdBy: currentUser?.username||'unknown',
  };
  if(payForm.dataset.editId){
    rec.id = Number(payForm.dataset.editId);
    await put('payments', rec);
  } else {
    await add('payments', rec);
  }
  payForm.classList.add('hidden');
  await renderPaymentsTable();
  alert('تم حفظ الدفعة.');
});

async function renderPaymentsTable(){
  const rows = await getAll('payments');
  const tbody = $('#pay_table tbody');
  tbody.innerHTML='';
  rows.sort((a,b)=>b.createdAt-a.createdAt).forEach(r=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.id}</td>
      <td>${r.date || ''}</td>
      <td>${r.employee || ''}</td>
      <td>${r.method || ''}</td>
      <td>${r.desc || ''}</td>
      <td>${fmt(r.amount)}</td>
      <td>${fmt(r.vat)}</td>
      <td>${fmt(r.total)}</td>
      <td>${r.paid ? 'مدفوع' : 'غير مدفوع'}</td>
      <td></td>`;
    const cell = tr.lastElementChild;
    const actions = rowTpl.cloneNode(true);
    actions.querySelector('.act-edit').addEventListener('click', ()=>editPayment(r));
    actions.querySelector('.act-del').addEventListener('click', async()=>{
      if(confirm('حذف هذا السجل؟')){ await del('payments', r.id); renderPaymentsTable(); }
    });
    actions.querySelector('.act-print').addEventListener('click', ()=>window.print());
    cell.appendChild(actions);
    tbody.appendChild(tr);
  });
}

function editPayment(r){
  payForm.classList.remove('hidden');
  payForm.dataset.editId = r.id;
  $('#pay_date').value = r.date || todayStr();
  fillEmployeesSelect($('#pay_employee')).then(()=> $('#pay_employee').value = r.employee || '');
  $('#pay_method').value = r.method || 'نقداً';
  $('#pay_desc').value = r.desc || '';
  $('#pay_amount').value = r.amount?.toString() || '';
  updateVatTotal();
  $('#pay_paid').checked = !!r.paid;
}

/* ----------- Reports ----------- */
$('#btnRunReport').addEventListener('click', runReport);
$('#btnPrintReport').addEventListener('click', ()=>window.print());

async function runReport(){
  const rows = await getAll('payments');
  const from = $('#r_from').value ? new Date($('#r_from').value) : null;
  const to = $('#r_to').value ? new Date($('#r_to').value) : null;
  const emp = $('#r_employee').value;
  const method = $('#r_method').value;

  const filtered = rows.filter(r=>{
    const d = new Date(r.date);
    const okDate = (!from || d>=from) && (!to || d<=to);
    const okEmp = !emp || r.employee===emp;
    const okM = !method || r.method===method;
    return okDate && okEmp && okM;
  });
  const sum = filtered.reduce((a,b)=>a + (b.amount||0), 0);
  const total = filtered.reduce((a,b)=>a + (b.total||0), 0);

  $('#r_count').textContent = filtered.length;
  $('#r_sum').textContent = fmt(sum);
  $('#r_total').textContent = fmt(total);

  const tbody = $('#r_table tbody');
  tbody.innerHTML='';
  filtered.sort((a,b)=> new Date(b.date)-new Date(a.date)).forEach(r=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.id}</td>
      <td>${r.date||''}</td>
      <td>${r.employee||''}</td>
      <td>${r.method||''}</td>
      <td>${r.desc||''}</td>
      <td>${fmt(r.amount)}</td>
      <td>${fmt(r.vat)}</td>
      <td>${fmt(r.total)}</td>`;
    tbody.appendChild(tr);
  });
}

/* ----------- Users ----------- */
const uForm = $('#userForm');
$('#btnNewUser').addEventListener('click', ()=>{
  uForm.classList.remove('hidden'); uForm.dataset.editId=''; uForm.reset && uForm.reset();
});
$('#u_btnCancel').addEventListener('click', ()=> uForm.classList.add('hidden'));

uForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const rec = {
    username: $('#u_username').value.trim(),
    display: $('#u_display').value.trim(),
    role: $('#u_role').value,
    passwordHash: await hashPass($('#u_password').value),
    forceReset: $('#u_forceReset').checked,
    createdAt: Date.now(),
  };
  if(uForm.dataset.editId){
    rec.id = Number(uForm.dataset.editId);
    await put('users', rec);
  } else {
    await add('users', rec);
  }
  uForm.classList.add('hidden');
  await renderUsersTable();
  alert('تم حفظ المستخدم.');
});

async function renderUsersTable(){
  const rows = await getAll('users');
  const tbody = $('#u_table tbody');
  tbody.innerHTML='';
  rows.sort((a,b)=>a.id-b.id).forEach(r=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.id}</td>
      <td>${r.username}</td>
      <td>${r.display}</td>
      <td>${r.role==='admin'?'مسؤول':'موظف'}</td>
      <td></td>`;
    const cell = tr.lastElementChild;
    const actions = rowTpl.cloneNode(true);
    actions.querySelector('.act-edit').addEventListener('click', ()=>editUser(r));
    actions.querySelector('.act-del').addEventListener('click', async()=>{
      if(r.username==='sona' && r.id===1){ alert('لا يمكن حذف المدير الافتراضي.'); return; }
      if(confirm('حذف هذا المستخدم؟')){ await del('users', r.id); renderUsersTable(); }
    });
    actions.querySelector('.act-print').remove(); // not applicable
    cell.appendChild(actions);
    tbody.appendChild(tr);
  });
}
function editUser(r){
  uForm.classList.remove('hidden');
  uForm.dataset.editId = r.id;
  $('#u_username').value = r.username;
  $('#u_display').value = r.display;
  $('#u_role').value = r.role;
  $('#u_password').value = '';
  $('#u_forceReset').checked = !!r.forceReset;
}

/* ----------- Settings ----------- */
const sForm = $('#settingsForm');
sForm.addEventListener('submit', (e)=>{
  e.preventDefault();
  const s = {
    officeName: $('#s_officeName').value.trim(),
    vatNumber: $('#s_vatNumber').value.trim(),
    showVatNumber: $('#s_showVat').checked,
    vatRate: Number($('#s_vatRate').value||5)
  };
  saveSettings(s);
  alert('تم حفظ الإعدادات.');
});

async function fillEmployeesSelect(sel){
  const users = await getAll('users');
  sel.innerHTML = users.map(u=> `<option value="${u.display}">${u.display}</option>`).join('');
}

/* ----------- Dashboard Refresh ----------- */
async function refreshDashboard(){
  const payments = await getAll('payments');
  const today = new Date().toISOString().slice(0,10);
  const salesToday = payments.filter(p=>p.date===today).reduce((a,b)=>a+(b.total||0),0);
  const tCons = await getAll('tempContracts');
  const pCons = await getAll('permContracts');
  const users = await getAll('users');

  $('#statSalesToday').textContent = fmt(salesToday);
  $('#statContractsToday').textContent = tCons.filter(r=>new Date(r.createdAt).toDateString()===new Date().toDateString()).length
                                       + pCons.filter(r=>new Date(r.createdAt).toDateString()===new Date().toDateString()).length;
  $('#statUsers').textContent = users.length;
}

async function refreshAll(){
  await renderTempTable();
  await renderPermTable();
  await renderPaymentsTable();
  await renderUsersTable();
  await fillEmployeesSelect($('#r_employee'));
  await refreshDashboard();

  // Load settings into form
  const s = loadSettings();
  $('#s_officeName').value = s.officeName;
  $('#s_vatNumber').value = s.vatNumber;
  $('#s_showVat').checked = s.showVatNumber;
  $('#s_vatRate').value = s.vatRate;
}


/* Reset Local DB button */
const resetBtn = $('#btnResetDB');
if(resetBtn){
  resetBtn.addEventListener('click', async ()=>{
    if(!confirm('سيتم مسح جميع البيانات المحلية (العقود/الدفعات/المستخدمين). هل أنت متأكد؟')) return;
    await clearStore('tempContracts');
    await clearStore('permContracts');
    await clearStore('payments');
    await clearStore('users');
    localStorage.removeItem('sona_current_user');
    // Also reset settings to defaults
    localStorage.removeItem('sona_settings');
    alert('تمت إعادة الضبط. سيتم إعادة تحميل الصفحة الآن.');
    location.reload();
  });
}

/* ----------- App boot ----------- */
(async function boot(){
  await ensureDefaultAdmin();
  const s = loadSettings(); saveSettings(s); // ensure default saved
  const savedUser = JSON.parse(localStorage.getItem('sona_current_user')||'null');
  if(savedUser){ currentUser = savedUser; showApp(); } else { authScreen.classList.add('visible'); }
})();
