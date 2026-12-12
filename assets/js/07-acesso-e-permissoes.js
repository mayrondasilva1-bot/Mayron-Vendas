/* ==================== AUTENTICAÇÃO, PERMISSÕES E FUNCIONÁRIOS ==================== */
const ACCOUNTS_LOCAL_KEY = 'mayron_vendas_accounts_v1';
const SESSION_LOCAL_KEY = 'mayron_vendas_session_v1';
const SESSION_TEMP_KEY  = 'mayron_vendas_session_temp_v1';
const OWNER_EMAIL_CANONICAL = 'mayron.dasilva.05@gmail.com';
const OWNER_FULL_NAME = 'Mayron Viturino da Silva';
const OWNER_PHONE_DEFAULT = '(92) 98428-1938';

let accountsCache = [];
let activeSession = null;

function toFirstAndLastName(fullName){
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if(!parts.length) return 'Usuário';
  if(parts.length === 1) return parts[0];
  return parts[0] + ' ' + parts[parts.length - 1];
}

function getInitials(nameStr){
  const parts = String(nameStr || '').trim().split(/\s+/).filter(Boolean);
  if(!parts.length) return 'MV';
  if(parts.length === 1) return parts[0].slice(0,2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderSessionAvatarUI(){
  const avEl = $('sessionUserAvatar');
  if(!avEl) return;
  const fresh = getFreshAccountForActiveSession();
  const photo = (fresh && fresh.photo) || (activeSession && activeSession.photo) || '';
  const display = activeSession?.displayName || activeSession?.fullName || 'Mayron';
  if(photo){
    avEl.innerHTML = `<img src="${photo}" alt="${escHtml(display)}">`;
    avEl.style.cursor = 'pointer';
    avEl.onclick = () => openImg(photo);
  }else{
    avEl.textContent = getInitials(display);
    avEl.style.cursor = 'default';
    avEl.onclick = null;
  }
}

function formatPhoneInput(input){
  let d = String(input.value || '').replace(/\D/g, '').slice(0, 11);
  if(d.length === 0){ input.value = ''; return; }
  if(d.length <= 2){ input.value = '(' + d; return; }
  if(d.length <= 7){ input.value = '(' + d.slice(0,2) + ') ' + d.slice(2); return; }
  input.value = '(' + d.slice(0,2) + ') ' + d.slice(2,7) + '-' + d.slice(7);
}

function isValidBrMobilePhone(val){
  const d = String(val || '').replace(/\D/g, '');
  return d.length === 11 && d[2] === '9';
}

function evaluatePasswordStrength(pwd){
  const s = String(pwd || '');
  if(!s) return { label: 'Força da senha: aguarde digitação', color: 'muted' };
  let score = 0;
  if(s.length >= 6) score++;
  if(s.length >= 8) score++;
  if(/[A-Z]/.test(s) && /[a-z]/.test(s)) score++;
  if(/\d/.test(s)) score++;
  if(/[^A-Za-z0-9]/.test(s)) score++;

  if(score <= 2) return { label: 'Força da senha: Fraca (use letras, números ou símbolo)', color: 'c-bad' };
  if(score <= 3) return { label: 'Força da senha: Média', color: 'c-warn' };
  return { label: 'Força da senha: Forte', color: 'c-good' };
}

function updatePasswordStrengthUI(){
  const el = $('signupStrengthMsg');
  const inp = $('signupPassword');
  if(!el || !inp) return;
  const res = evaluatePasswordStrength(inp.value);
  el.textContent = res.label;
  el.className = 'auth-strength ' + res.color;
}

function hashPasswordSimple(pwd){
  const str = 'mv_salt_2026::' + String(pwd || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for(let i=0;i<str.length;i++){
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (ch + i);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8,'0') + (h2 >>> 0).toString(16).padStart(8,'0');
}

function normalizeAccountsWithOwnerProtection(list){
  const arr = Array.isArray(list) ? list.filter(Boolean).map(a=>({...a})) : [];
  let owner = arr.find(a => a.role === 'owner' || String(a.email||'').toLowerCase() === OWNER_EMAIL_CANONICAL);
  if(!owner){
    owner = {
      accountId: generateAccountId(),
      fullName: OWNER_FULL_NAME,
      displayName: toFirstAndLastName(OWNER_FULL_NAME),
      email: OWNER_EMAIL_CANONICAL,
      birthDate: '',
      phone: OWNER_PHONE_DEFAULT,
      photo: '',
      passwordHash: hashPasswordSimple('Mayron@2026'),
      role: 'owner',
      status: 'approved',
      allowedTabs: [...ALL_TAB_KEYS],
      createdAt: new Date(getAdjustedNowMs()).toISOString()
    };
    arr.unshift(owner);
  }else{
    if(!owner.accountId) owner.accountId = generateAccountId();
    owner.role = 'owner';
    owner.status = 'approved';
    owner.fullName = owner.fullName || OWNER_FULL_NAME;
    owner.displayName = toFirstAndLastName(owner.fullName);
    owner.photo = owner.photo || '';
    owner.allowedTabs = [...ALL_TAB_KEYS];
  }
  return arr.map(a=>{
    if(!a.accountId) a.accountId = generateAccountId();
    a.photo = a.photo || '';
    return a;
  });
}

function loadAccountsFromStorage(){
  let parsed = [];
  let hadValidLocal = false;
  try{
    const raw = localStorage.getItem(ACCOUNTS_LOCAL_KEY);
    if(raw){
      const tmp = JSON.parse(raw);
      if(Array.isArray(tmp)){
        parsed = tmp;
        hadValidLocal = tmp.length > 0;
      }
    }
  }catch{
    parsed = [];
  }
  if(!hadValidLocal){
    try{
      const sessRaw = localStorage.getItem(SESSION_LOCAL_KEY) || sessionStorage.getItem(SESSION_TEMP_KEY);
      if(sessRaw){
        const sObj = JSON.parse(sessRaw);
        if(sObj && sObj.email){
          parsed = [{
            accountId: sObj.accountId || generateAccountId(),
            fullName: sObj.fullName || sObj.displayName || OWNER_FULL_NAME,
            displayName: toFirstAndLastName(sObj.fullName || sObj.displayName || OWNER_FULL_NAME),
            email: sObj.email,
            photo: sObj.photo || '',
            role: sObj.role || 'custom',
            status: 'approved',
            allowedTabs: Array.isArray(sObj.allowedTabs) && sObj.allowedTabs.length ? sObj.allowedTabs : ['calc']
          }];
        }
      }
    }catch{}
  }
  accountsCache = normalizeAccountsWithOwnerProtection(parsed);
  try{ localStorage.setItem(ACCOUNTS_LOCAL_KEY, JSON.stringify(accountsCache)); }catch{}
}

async function saveAccountsToStorage(){
  accountsCache = normalizeAccountsWithOwnerProtection(accountsCache);
  try{ localStorage.setItem(ACCOUNTS_LOCAL_KEY, JSON.stringify(accountsCache)); }catch{}
  if(fbDb && fbConnected){
    try{
      const mapObj = {};
      accountsCache.forEach(acc => {
        const key = (acc.accountId || acc.email || '').replace(/[.#$/[\]]/g, '_');
        if(key) mapObj[key] = acc;
      });
      await fbDb.ref('mayron_vendas/accounts').set(mapObj);
    }catch{}
  }
}

function setAuthMode(mode){
  $('modeLoginBtn').classList.toggle('active', mode === 'login');
  $('modeSignupBtn').classList.toggle('active', mode === 'signup');
  $('loginForm').classList.toggle('hidden', mode !== 'login');
  $('signupForm').classList.toggle('hidden', mode !== 'signup');
  $('forgotForm').classList.toggle('hidden', mode !== 'forgot');
  if(mode === 'login'){
    $('authSubtitle').textContent = 'Faça login para acessar o sistema ou crie sua conta para solicitar autorização de uso.';
  }else if(mode === 'signup'){
    $('authSubtitle').textContent = 'Preencha seus dados. Após cadastrar, aguarde a autorização do administrador.';
    $('signupBannerMsg').classList.add('hidden');
  }else{
    $('authSubtitle').textContent = 'Confirme seu e-mail, data de nascimento e contato cadastrados para redefinir sua senha.';
  }
}

function showLoginBanner(msg, isInfo){
  const el = $('loginBannerMsg');
  if(!el) return;
  if(!msg){
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.className = 'auth-status-banner' + (isInfo ? ' info' : '');
}

function applySessionToUI(sessionObj){
  activeSession = sessionObj || null;
  if(!activeSession){
    document.body.classList.add('auth-locked');
    $('authGate').classList.remove('hidden');
    return;
  }
  document.body.classList.remove('auth-locked');
  $('authGate').classList.add('hidden');

  const shortName = toFirstAndLastName(activeSession.displayName || activeSession.fullName || 'Usuário');
  $('sessionUserDisplay').textContent = shortName;
  $('sessionRoleBadge').textContent = activeSession.role === 'owner' ? 'Dono' : (activeSession.role === 'full' ? 'Acesso Total' : 'Funcionário');
  renderSessionAvatarUI();
  updateActorBadgeUI();

  const canManagePerm = canManagePermissions();
  const canManageEmp  = canManageEmployees();
  $('tabBtnPermissions').classList.toggle('hidden', !canManagePerm);
  $('tabBtnEmployees').classList.toggle('hidden', !canManageEmp);

  const allowed = getAllowedTabsForCurrentUser();
  document.querySelectorAll('#navTabs .tab').forEach(btn=>{
    const tk = btn.dataset.tab;
    if(tk === 'permissions') btn.classList.toggle('hidden', !canManagePerm);
    else if(tk === 'employees') btn.classList.toggle('hidden', !canManageEmp);
    else btn.classList.toggle('hidden', !allowed.includes(tk));
  });

  if(!allowed.includes(currentActiveTab)){
    currentActiveTab = allowed[0] || 'calc';
  }
  activateTab(currentActiveTab);
}

function getFreshAccountForActiveSession(){
  if(!activeSession) return null;
  return accountsCache.find(a =>
    (activeSession.accountId && a.accountId === activeSession.accountId) ||
    String(a.email||'').toLowerCase() === String(activeSession.email||'').toLowerCase()
  ) || null;
}

function enforceActiveSessionAccess(){
  if(!activeSession) return;
  const fresh = getFreshAccountForActiveSession();
  if(!fresh){
    if(!navigator.onLine || !fbConnected){
      return;
    }
    return;
  }
  if(fresh.status === 'removed' || fresh.status === 'rejected'){
    clearStoredSessions();
    applySessionToUI(null);
    showLoginBanner('Seu acesso foi removido ou negado pelo administrador.', false);
    return;
  }
  if(fresh.status !== 'approved'){
    clearStoredSessions();
    applySessionToUI(null);
    showLoginBanner('Sua conta ainda está aguardando aprovação do administrador.', true);
    return;
  }
  activeSession = {
    accountId: fresh.accountId,
    email: fresh.email,
    fullName: fresh.fullName,
    displayName: toFirstAndLastName(fresh.fullName),
    photo: fresh.photo || '',
    role: fresh.role,
    allowedTabs: Array.isArray(fresh.allowedTabs) ? [...fresh.allowedTabs] : ['calc']
  };
  try{
    if(localStorage.getItem(SESSION_LOCAL_KEY)) localStorage.setItem(SESSION_LOCAL_KEY, JSON.stringify(activeSession));
    if(sessionStorage.getItem(SESSION_TEMP_KEY)) sessionStorage.setItem(SESSION_TEMP_KEY, JSON.stringify(activeSession));
  }catch{}
  applySessionToUI(activeSession);
}

function getAllowedTabsForCurrentUser(){
  if(!activeSession) return [];
  if(activeSession.role === 'owner' || activeSession.role === 'full') return [...ALL_TAB_KEYS];
  const fresh = getFreshAccountForActiveSession();
  const base = fresh && Array.isArray(fresh.allowedTabs) ? fresh.allowedTabs : (activeSession.allowedTabs || ['calc']);
  return [...new Set(base.filter(k => ALL_TAB_KEYS.includes(k)))];
}

function canAccessTab(tabKey){
  if(!activeSession) return false;
  return getAllowedTabsForCurrentUser().includes(tabKey);
}

function canManagePermissions(){
  if(!activeSession) return false;
  if(activeSession.role === 'owner' || activeSession.role === 'full') return true;
  return getAllowedTabsForCurrentUser().includes('permissions');
}

function canManageEmployees(){
  if(!activeSession) return false;
  if(activeSession.role === 'owner' || activeSession.role === 'full') return true;
  return getAllowedTabsForCurrentUser().includes('employees');
}

function canEditEmployeePhoto(targetEmail){
  if(!activeSession) return false;
  if(canManagePermissions()) return true;
  const selfEmail = String(activeSession.email || '').toLowerCase();
  const tgtEmail = String(decodeURIComponent(targetEmail || '')).toLowerCase();
  return !!(selfEmail && tgtEmail && selfEmail === tgtEmail);
}

function clearStoredSessions(){
  try{ localStorage.removeItem(SESSION_LOCAL_KEY); }catch{}
  try{ sessionStorage.removeItem(SESSION_TEMP_KEY); }catch{}
}

function restoreSessionIfAny(){
  loadAccountsFromStorage();
  let saved = null;
  try{
    const l = localStorage.getItem(SESSION_LOCAL_KEY);
    const s = sessionStorage.getItem(SESSION_TEMP_KEY);
    saved = l ? JSON.parse(l) : (s ? JSON.parse(s) : null);
  }catch{ saved = null; }

  if(!saved || !saved.email){
    applySessionToUI(null);
    return;
  }
  let acc = accountsCache.find(a =>
    (saved.accountId && a.accountId === saved.accountId) ||
    String(a.email||'').toLowerCase() === String(saved.email||'').toLowerCase()
  );
  if(!acc && saved.email){
    acc = {
      accountId: saved.accountId || generateAccountId(),
      fullName: saved.fullName || saved.displayName || 'Usuário',
      displayName: toFirstAndLastName(saved.fullName || saved.displayName || 'Usuário'),
      email: saved.email,
      photo: saved.photo || '',
      role: saved.role || 'custom',
      status: 'approved',
      allowedTabs: Array.isArray(saved.allowedTabs) && saved.allowedTabs.length ? saved.allowedTabs : ['calc']
    };
    accountsCache.push(acc);
    accountsCache = normalizeAccountsWithOwnerProtection(accountsCache);
    try{ localStorage.setItem(ACCOUNTS_LOCAL_KEY, JSON.stringify(accountsCache)); }catch{}
  }
  if(!acc || acc.status !== 'approved'){
    clearStoredSessions();
    applySessionToUI(null);
    return;
  }
  activeSession = {
    accountId: acc.accountId,
    email: acc.email,
    fullName: acc.fullName,
    displayName: toFirstAndLastName(acc.fullName),
    photo: acc.photo || '',
    role: acc.role,
    allowedTabs: Array.isArray(acc.allowedTabs) ? [...acc.allowedTabs] : ['calc']
  };
  applySessionToUI(activeSession);
}

async function handleLoginSubmit(ev){
  ev.preventDefault();
  showLoginBanner('', false);
  loadAccountsFromStorage();

  const email = String($('loginEmail').value || '').trim().toLowerCase();
  const pwd = String($('loginPassword').value || '');
  const stay = !!$('loginStayConnected').checked;

  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email);
  if(!acc){
    showLoginBanner('E-mail ou senha inválidos. Se ainda não tem conta, clique em "Criar conta".', false);
    return;
  }
  if(acc.status === 'pending'){
    showLoginBanner('Sua conta foi criada, mas ainda está aguardando aprovação do administrador.', true);
    return;
  }
  if(acc.status === 'rejected' || acc.status === 'removed'){
    showLoginBanner('Seu acesso foi bloqueado ou removido pelo administrador.', false);
    return;
  }
  if(acc.passwordHash !== hashPasswordSimple(pwd)){
    showLoginBanner('E-mail ou senha inválidos.', false);
    return;
  }

  const sess = {
    accountId: acc.accountId,
    email: acc.email,
    fullName: acc.fullName,
    displayName: toFirstAndLastName(acc.fullName),
    photo: acc.photo || '',
    role: acc.role,
    allowedTabs: Array.isArray(acc.allowedTabs) ? [...acc.allowedTabs] : ['calc']
  };
  clearStoredSessions();
  try{
    if(stay) localStorage.setItem(SESSION_LOCAL_KEY, JSON.stringify(sess));
    else sessionStorage.setItem(SESSION_TEMP_KEY, JSON.stringify(sess));
  }catch{}

  applySessionToUI(sess);
  $('loginPassword').value = '';
  await appendAuditLog('Autenticação','auth',`Usuário ${sess.displayName} (${sess.email}) realizou login no sistema.`, `ID da conta: ${sess.accountId}`);
  toast('Bem-vindo, ' + sess.displayName + '!');
}

async function handleSignupSubmit(ev){
  ev.preventDefault();
  loadAccountsFromStorage();

  const fullName = String($('signupFullName').value || '').trim().replace(/\s+/g, ' ');
  const email = String($('signupEmail').value || '').trim().toLowerCase();
  const birthDate = String($('signupBirthDate').value || '').trim();
  const phone = String($('signupPhone').value || '').trim();
  const pwd = String($('signupPassword').value || '');

  if(fullName.split(' ').length < 2){
    alert('Digite seu nome completo (nome e sobrenome).');
    return;
  }
  if(!birthDate){
    alert('Informe sua data de nascimento.');
    return;
  }
  if(!isValidBrMobilePhone(phone)){
    alert('Informe um número de contato válido no formato (DD) 9XXXX-XXXX.');
    return;
  }
  if(pwd.length < 6){
    alert('A senha deve ter pelo menos 6 caracteres.');
    return;
  }

  const existing = accountsCache.find(a => String(a.email||'').toLowerCase() === email);
  if(existing){
    if(existing.status === 'pending'){
      $('signupBannerMsg').textContent = 'Este e-mail já possui uma solicitação pendente de aprovação.';
      $('signupBannerMsg').classList.remove('hidden');
      return;
    }
    if(existing.status === 'approved'){
      alert('Este e-mail já possui conta cadastrada. Faça login na aba "Entrar".');
      setAuthMode('login');
      $('loginEmail').value = email;
      return;
    }
    existing.fullName = fullName;
    existing.displayName = toFirstAndLastName(fullName);
    existing.birthDate = birthDate;
    existing.phone = phone;
    existing.passwordHash = hashPasswordSimple(pwd);
    existing.status = 'pending';
    existing.role = 'custom';
    existing.allowedTabs = ['calc'];
    existing.updatedAt = new Date(getAdjustedNowMs()).toISOString();
  }else{
    accountsCache.push({
      accountId: generateAccountId(),
      fullName,
      displayName: toFirstAndLastName(fullName),
      email,
      birthDate,
      phone,
      photo: '',
      passwordHash: hashPasswordSimple(pwd),
      role: 'custom',
      status: 'pending',
      allowedTabs: ['calc'],
      createdAt: new Date(getAdjustedNowMs()).toISOString()
    });
  }

  await saveAccountsToStorage();
  const createdAcc = accountsCache.find(a => String(a.email||'').toLowerCase() === email);
  await appendAuditLog('Permissões','auth',`Nova solicitação de acesso criada por ${toFirstAndLastName(fullName)} (${email}) — aguardando aprovação.`, createdAcc ? `ID da conta: ${createdAcc.accountId}` : '');

  $('signupForm').reset();
  updatePasswordStrengthUI();
  setAuthMode('login');
  $('loginEmail').value = email;
  showLoginBanner('Conta criada! Aguarde a aprovação do administrador para entrar.', true);
  toast('Cadastro enviado para aprovação!');
}

async function handleForgotSubmit(ev){
  ev.preventDefault();
  loadAccountsFromStorage();

  const email = String($('forgotEmail').value || '').trim().toLowerCase();
  const birthDate = String($('forgotBirthDate').value || '').trim();
  const phone = String($('forgotPhone').value || '').trim();
  const newPwd = String($('forgotNewPassword').value || '');

  if(newPwd.length < 6){
    alert('A nova senha deve ter pelo menos 6 caracteres.');
    return;
  }

  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email);
  if(!acc){
    alert('Não encontramos nenhuma conta com este e-mail.');
    return;
  }

  const samePhone = String(acc.phone||'').replace(/\D/g,'') === phone.replace(/\D/g,'');
  const sameBirth = !acc.birthDate || acc.birthDate === birthDate;

  if(!samePhone || !sameBirth){
    alert('Os dados informados (data de nascimento ou número de contato) não conferem com o cadastro.');
    return;
  }

  acc.passwordHash = hashPasswordSimple(newPwd);
  acc.updatedAt = new Date(getAdjustedNowMs()).toISOString();
  await saveAccountsToStorage();
  await appendAuditLog('Autenticação','auth',`Senha redefinida para a conta ${toFirstAndLastName(acc.fullName)} (${acc.email}).`, `ID da conta: ${acc.accountId}`);

  $('forgotForm').reset();
  setAuthMode('login');
  $('loginEmail').value = email;
  showLoginBanner('Senha redefinida com sucesso! Entre com sua nova senha.', true);
  toast('Senha redefinida!');
}

async function logoutCurrentUser(){
  const who = activeSession ? (activeSession.displayName || activeSession.email) : '';
  const whoId = activeSession?.accountId || '';
  clearStoredSessions();
  applySessionToUI(null);
  showLoginBanner('', false);
  setAuthMode('login');
  if(who){
    await appendAuditLog('Autenticação','auth',`Usuário ${who} saiu do sistema.`, whoId ? `ID da conta: ${whoId}` : '');
  }
  toast('Você saiu da conta.');
}

function renderPermissionsTab(){
  const pendingAll = accountsCache.filter(a => a.status === 'pending');
  const approvedAll = accountsCache.filter(a => a.status === 'approved');

  if($('bPendingUsers')) $('bPendingUsers').textContent = pendingAll.length;
  if($('permPendingCount')) $('permPendingCount').textContent = pendingAll.length;
  if($('permApprovedCount')) $('permApprovedCount').textContent = approvedAll.length;

  const listEl = $('pendingRequestsList');
  if(!listEl) return;

  const q = ($('permSearch')?.value || '').toLocaleLowerCase('pt-BR').trim();
  const filtered = pendingAll.filter(a => {
    const hay = [a.fullName||'', a.email||'', a.phone||'', a.accountId||''].join(' ').toLocaleLowerCase('pt-BR');
    return hay.includes(q);
  });

  if(!filtered.length){
    listEl.innerHTML = '<div class="empty">Nenhuma solicitação de acesso pendente no momento.</div>';
    return;
  }

  listEl.innerHTML = filtered.map(acc => {
    const safeKey = encodeURIComponent(acc.email);
    const defaultChecks = ['calc','purchases','stock','sales','deliveries'];
    return `
      <div class="staff-card">
        <div class="staff-header">
          <div>
            <div class="staff-name">${escHtml(acc.fullName || acc.email)} <span class="note">· ID: ${escHtml(acc.accountId || '—')}</span></div>
            <div class="note">E-mail: <strong>${escHtml(acc.email)}</strong> · Contato: <strong>${escHtml(acc.phone || '—')}</strong></div>
            <div class="note">Nascimento: <strong>${escHtml(formatDateBR(acc.birthDate))}</strong> · Solicitado em: <strong>${escHtml(formatManausDateTime(acc.createdAt))}</strong></div>
          </div>
          <span class="pill warn">⏳ Aguardando aprovação</span>
        </div>

        <div class="sub-title" style="margin-top:4px">Liberar abas ao aprovar</div>
        <div class="perm-grid" id="reqPerms-${safeKey}">
          ${SYSTEM_TABS.map(t => {
            const checked = defaultChecks.includes(t.key) ? 'checked' : '';
            return `<label class="perm-check"><input type="checkbox" value="${t.key}" ${checked}> <span>${escHtml(t.label)}</span></label>`;
          }).join('')}
        </div>

        <div class="card-actions" style="margin-top:12px">
          <button type="button" class="copy-btn" onclick="approveAccountRequest('${safeKey}')">✓ Aprovar e liberar abas</button>
          <button type="button" class="danger-btn" onclick="rejectAccountRequest('${safeKey}')">✕ Negar acesso</button>
        </div>
      </div>
    `;
  }).join('');
}

async function approveAccountRequest(encodedEmail){
  if(!canManagePermissions()) return alert('Apenas o Dono ou quem tem permissão pode aprovar contas.');
  const email = decodeURIComponent(encodedEmail);
  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email.toLowerCase());
  if(!acc) return;

  const box = document.getElementById('reqPerms-' + encodeURIComponent(acc.email));
  const selectedTabs = box
    ? [...box.querySelectorAll('input[type="checkbox"]:checked')].map(i => i.value)
    : ['calc'];

  acc.status = 'approved';
  acc.role = 'custom';
  acc.allowedTabs = selectedTabs.length ? selectedTabs : ['calc'];
  acc.approvedAt = new Date(getAdjustedNowMs()).toISOString();
  acc.approvedBy = getCurrentActor();

  await saveAccountsToStorage();
  await appendAuditLog('Permissões','auth',`Aprovou a conta de ${toFirstAndLastName(acc.fullName)} (${acc.email}) com ${acc.allowedTabs.length} aba(s) liberada(s).`, `ID da conta: ${acc.accountId}`);
  renderPermissionsTab();
  renderEmployeesTab();
  toast('Conta aprovada e movida para Funcionários!');
}

async function rejectAccountRequest(encodedEmail){
  if(!canManagePermissions()) return alert('Apenas o Dono ou quem tem permissão pode negar solicitações.');
  const email = decodeURIComponent(encodedEmail);
  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email.toLowerCase());
  if(!acc) return;
  if(!confirm(`Negar a solicitação de acesso de "${acc.fullName}" (${acc.email})?`)) return;

  acc.status = 'rejected';
  acc.updatedAt = new Date(getAdjustedNowMs()).toISOString();
  await saveAccountsToStorage();
  await appendAuditLog('Permissões','delete',`Negou a solicitação de acesso de ${toFirstAndLastName(acc.fullName)} (${acc.email}).`, `ID da conta: ${acc.accountId}`);
  renderPermissionsTab();
  toast('Solicitação negada.');
}

