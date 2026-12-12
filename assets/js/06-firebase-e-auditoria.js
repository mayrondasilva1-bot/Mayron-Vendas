/* ==================== FIREBASE REALTIME, MANAUS TIMEZONE & IDs ÚNICOS ==================== */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDWQzyN4ovbDWnA5RSJ7dBih8ojHeOxjiU",
  authDomain: "mayron-vendas.firebaseapp.com",
  databaseURL: "https://mayron-vendas-default-rtdb.firebaseio.com",
  projectId: "mayron-vendas",
  storageBucket: "mayron-vendas.firebasestorage.app",
  messagingSenderId: "565802969631",
  appId: "1:565802969631:web:ac67ffd2ce436d7c5a032a",
  measurementId: "G-XPVDYSXN0G"
};

const MANAUS_TIMEZONE = 'America/Manaus';
let serverTimeOffsetMs = 0;

function getAdjustedNowMs(){
  return Date.now() + (Number.isFinite(serverTimeOffsetMs) ? serverTimeOffsetMs : 0);
}

function formatManausDateTime(input){
  const ms = typeof input === 'number' ? input : (input instanceof Date ? input.getTime() : Date.parse(String(input || '')));
  if(!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: MANAUS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(d);
  const map = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return `${map.day}/${map.month}/${map.year} às ${map.hour}:${map.minute}:${map.second}`;
}

function generateRandomId(prefix){
  const p = String(prefix || 'ID').toUpperCase();
  const ts = getAdjustedNowMs().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${p}-${ts}-${rand}`;
}

function generateAccountId(){
  return generateRandomId('USR');
}

function ensureRecordCloudId(storeName, record){
  if(!record || typeof record !== 'object') return '';
  if(record.cloudId && String(record.cloudId).trim() !== '') return String(record.cloudId).trim();
  const prefix = storeName === 'catalog' ? 'PRD' : (storeName === 'purchases' ? 'PUR' : (storeName === 'sales' ? 'SAL' : 'REC'));
  record.cloudId = generateRandomId(prefix);
  return record.cloudId;
}

const ACTOR_STORAGE_KEY = 'mayron_vendas_actor_name';
let auditLogs = [];
let fbDb = null;
let fbConnected = false;

function getCurrentOperatorSessionInfo(){
  const fresh = (typeof getFreshAccountForActiveSession === 'function') ? getFreshAccountForActiveSession() : null;
  const fullName = (fresh && fresh.fullName) || activeSession?.fullName || activeSession?.displayName || (localStorage.getItem(ACTOR_STORAGE_KEY) || '').trim() || 'Mayron Silva';
  const accountId = (fresh && fresh.accountId) || activeSession?.accountId || '';
  const email = (fresh && fresh.email) || activeSession?.email || '';
  return {
    actor: toFirstAndLastName(fullName),
    fullName,
    accountId,
    email
  };
}

function getCurrentActor(){
  return getCurrentOperatorSessionInfo().actor;
}

function getAuditChangeTypeLabel(actionType){
  if(actionType === 'create') return 'Adicionou / Criou';
  if(actionType === 'delete') return 'Excluiu / Cancelou';
  if(actionType === 'deliver') return 'Concluiu entrega';
  if(actionType === 'auth') return 'Acesso / Permissão';
  return 'Modificou / Alterou';
}

function buildCentralizedAuditDescription(category, actionType, description, details){
  if(typeof description === 'object' && description !== null){
    const p = description;
    const op = getCurrentOperatorSessionInfo();
    const opTag = op.accountId ? `Operador: ${op.actor} (ID: ${op.accountId})` : `Operador: ${op.actor}`;
    const entity = p.entity || category || 'Sistema';
    const action = p.action || actionType || 'alterou';
    const changeKind = getAuditChangeTypeLabel(actionType);
    const detailLines = [];

    if(p.summary){
      detailLines.push(`Tipo: ${changeKind}`);
      detailLines.push(String(p.summary).trim());
    }else{
      detailLines.push(`Tipo: ${changeKind}`);
      detailLines.push(`Ação: ${entity} — ${action}`);
      if(p.target) detailLines.push(`Item: ${p.target}`);
      if(p.sku) detailLines.push(`SKU: ${p.sku}`);
      if(p.qty !== undefined && p.qty !== null && p.qty !== '') detailLines.push(`Qtd: ${p.qty}`);
      if(p.client) detailLines.push(`Cliente: ${p.client}`);
      if(p.employee) detailLines.push(`Funcionário: ${p.employee}`);
      if(p.permission) detailLines.push(`Permissão: ${p.permission}`);
      if(p.values){
        String(p.values).split('·').map(s=>s.trim()).filter(Boolean).forEach(seg=>{
          detailLines.push(seg);
        });
      }
    }

    if(Array.isArray(p.items) && p.items.length){
      detailLines.push('Itens:');
      p.items.forEach((it, idx) => {
        const iName = it.name || 'Item';
        const iColor = it.color ? ` (${it.color})` : '';
        const iSku = it.sku ? ` [${it.sku}]` : '';
        const iQty = (it.qty !== undefined) ? ` · ${it.qty} un.` : '';
        const iUnit = (it.unitPrice !== undefined) ? ` · Unit.: ${fmt(it.unitPrice)}` : '';
        const iCost = (it.unitCost !== undefined) ? ` · Custo: ${fmt(it.unitCost)}` : '';
        const iTotal = (it.total !== undefined) ? ` · Total: ${fmt(it.total)}` : ((it.qty !== undefined && it.unitPrice !== undefined) ? ` · Total: ${fmt((Number(it.qty)||0)*(Number(it.unitPrice)||0))}` : '');
        detailLines.push(`${idx+1}. ${iName}${iColor}${iSku}${iQty}${iUnit}${iCost}${iTotal}`);
      });
    }

    if(p.extraLines && Array.isArray(p.extraLines) && p.extraLines.length){
      p.extraLines.filter(Boolean).forEach(ex => {
        String(ex).split('·').map(s=>s.trim()).filter(Boolean).forEach(part=>{
          detailLines.push(part);
        });
      });
    }

    const baseText = detailLines.filter(Boolean).join('\n');
    const detailText = p.details ? `${opTag} · ${p.details}` : opTag;
    return { text: baseText, details: detailText };
  }
  return {
    text: String(description || 'Alteração registrada no sistema.').trim(),
    details: String(details || '').trim()
  };
}

function updateActorBadgeUI(){
  const el = $('auditCurrentActorLabel');
  if(el) el.textContent = getCurrentActor();
}

function loadLocalAuditLogs(){
  try{
    const raw = localStorage.getItem('mayron_vendas_audit_logs');
    const arr = raw ? JSON.parse(raw) : [];
    auditLogs = Array.isArray(arr) ? arr : [];
  }catch{
    auditLogs = [];
  }
}

function saveLocalAuditLogs(){
  try{
    localStorage.setItem('mayron_vendas_audit_logs', JSON.stringify(auditLogs.slice(0, 1000)));
  }catch{}
}

let _lastLogOrderKey = 0;

function nextAuditOrderKey(){
  const nowMs = getAdjustedNowMs();
  const baseKey = nowMs > _lastLogOrderKey ? nowMs : (_lastLogOrderKey + 1);
  _lastLogOrderKey = baseKey;
  return baseKey;
}

function resolveAuditSortKey(entry){
  if(!entry || typeof entry !== 'object') return 0;
  const parsedTs = entry.timestamp ? Date.parse(entry.timestamp) : NaN;
  const rawOrder = Number(entry.orderKey);
  if(Number.isFinite(rawOrder) && rawOrder > 0){
    if(Number.isFinite(parsedTs) && parsedTs > 0 && Math.abs(parsedTs - rawOrder) > 60000){
      return parsedTs;
    }
    return rawOrder;
  }
  return Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : 0;
}

async function appendAuditLog(category, actionType, description, details){
  const nowMs = getAdjustedNowMs();
  const nowIso = new Date(nowMs).toISOString();
  const orderKey = nextAuditOrderKey();
  const opInfo = getCurrentOperatorSessionInfo();
  const built = buildCentralizedAuditDescription(category, actionType, description, details);
  const rawDesc = built.text;
  const isLoginEvent = (actionType === 'auth') && (/realizou login/i.test(rawDesc) || /saiu do sistema/i.test(rawDesc));
  const entry = {
    id: 'LOG-' + orderKey + '-' + Math.random().toString(36).slice(2, 6),
    actor: opInfo.actor,
    actorEmail: opInfo.email || activeSession?.email || '',
    actorId: opInfo.accountId || activeSession?.accountId || '',
    category: category || 'Sistema',
    actionType: actionType || 'update',
    eventKind: isLoginEvent ? 'login' : 'modification',
    description: rawDesc,
    details: built.details || '',
    timestamp: nowIso,
    orderKey
  };

  auditLogs = [entry, ...auditLogs].sort((a,b) => resolveAuditSortKey(b) - resolveAuditSortKey(a));
  saveLocalAuditLogs();

  if(fbDb && fbConnected){
    try{
      await fbDb.ref('mayron_vendas/audit_logs/' + entry.id).set(entry);
    }catch{}
  }

  renderAuditLogs();
}

function formatAuditDateTime(isoStr){
  return formatManausDateTime(isoStr);
}

function actionBadgeHtml(actionType){
  if(actionType === 'auth') return '<span class="pill accent">🔐 Acesso / Permissão</span>';
  if(actionType === 'create') return '<span class="pill good">+ Adição / Criação</span>';
  if(actionType === 'delete') return '<span class="pill bad">🗑 Exclusão / Cancelamento</span>';
  if(actionType === 'deliver') return '<span class="pill warn">✓ Entrega</span>';
  return '<span class="pill cyan">✎ Alteração</span>';
}

function toggleAuditDesc(logId, btn){
  const fullEl = $('auditDesc-' + logId);
  const sumEl = $('auditSummary-' + logId);
  if(!fullEl) return;
  const isExpanded = !fullEl.classList.contains('hidden');
  if(isExpanded){
    fullEl.classList.add('hidden');
    if(sumEl) sumEl.classList.remove('hidden');
    btn.classList.remove('open');
  }else{
    fullEl.classList.remove('hidden');
    if(sumEl) sumEl.classList.add('hidden');
    btn.classList.add('open');
  }
  const lbl = btn.querySelector('span:first-child');
  if(lbl) lbl.textContent = !isExpanded ? 'Recolher descrição' : 'Ampliar descrição';
}

function renderAuditLogs(){
  const badge = $('bAudit');
  const listEl = $('auditList');
  if(!listEl) return;
  if(badge) badge.textContent = auditLogs.length;

  const q = ($('auditSearch')?.value || '').toLocaleLowerCase('pt-BR').trim();
  const actFilter = $('auditActionFilter')?.value || 'all';

  const ordered = [...auditLogs]
    .filter(item => {
      const isLogin = item.eventKind === 'login' || (item.actionType === 'auth' && /realizou login|saiu do sistema/i.test(String(item.description || '')));
      if(actFilter === 'login_only' && !isLogin) return false;
      if(actFilter !== 'all' && actFilter !== 'login_only' && item.actionType !== actFilter) return false;
      const hay = [item.actor, item.actorEmail || '', item.actorId || '', item.category, item.description, item.details || ''].join(' ').toLocaleLowerCase('pt-BR');
      return hay.includes(q);
    })
    .sort((a, b) => {
      const ka = resolveAuditSortKey(a);
      const kb = resolveAuditSortKey(b);
      if(kb !== ka) return kb - ka;
      return String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
    });

  if(!ordered.length){
    listEl.innerHTML = '<div class="empty">Nenhuma alteração encontrada neste filtro.</div>';
    return;
  }

listEl.innerHTML = ordered.map((item, idx) => {
    const seqNum = ordered.length - idx;
    const rawFull = String(item.description || '');
    const rawLines = rawFull.split('\n').map(l => l.trim()).filter(Boolean);
    const kindLabel = getAuditChangeTypeLabel(item.actionType);
    const itemLine = rawLines.find(l => l.startsWith('Item:') || l.startsWith('Item / Registro:')) || rawLines.find(l => l.startsWith('Ação:') || l.startsWith('Módulo / Ação:')) || '';
    const shortTarget = itemLine ? itemLine.replace(/^(Item:|Item \/ Registro:|Ação:|Módulo \/ Ação:)\s*/i, '').slice(0, 68) : '';
    const summaryLine = shortTarget
      ? `${kindLabel} · ${item.category || 'Sistema'}: ${shortTarget}`
      : (rawLines[0] || rawFull).slice(0, 82);

    const expandedLines = [];
    rawLines.forEach(l => {
      if(/^(Ação:|Módulo \/ Ação:|Tipo:|Tipo de alteração:|Itens:)/i.test(l) && rawLines.length > 1) return;
      if(l.includes(' · ') && !l.startsWith('1.') && !l.startsWith('2.')){
        l.split(' · ').map(s=>s.trim()).filter(Boolean).forEach(part => expandedLines.push(part));
      }else{
        expandedLines.push(l);
      }
    });
    const fullText = expandedLines.length ? expandedLines.join('\n') : rawFull;
    const hasMore = fullText.length > 0 && (expandedLines.length > 1 || rawFull.length > 75);
    const safeDomId = String(item.id || idx).replace(/[^a-zA-Z0-9_-]/g, '_');
    const idTag = item.actorId ? ` · ID: ${item.actorId}` : '';
    return `
      <div class="audit-card act-${escHtml(item.actionType || 'update')}">
        <div class="audit-top">
          <div>
            <span class="audit-who">Alteração por ${escHtml(item.actor || 'Mayron Silva')}</span>
            <span class="note"> · #${seqNum} · ${escHtml(item.category || 'Geral')}${escHtml(idTag)}</span>
          </div>
          <span class="audit-when">${escHtml(formatAuditDateTime(item.timestamp))}</span>
        </div>
        <div class="audit-desc" id="auditSummary-${safeDomId}">${escHtml(summaryLine)}</div>
        <div class="audit-desc hidden" id="auditDesc-${safeDomId}">${escHtml(fullText)}</div>
        ${hasMore ? `
          <button type="button" class="desc-toggle-btn" onclick="toggleAuditDesc('${safeDomId}', this)">
            <span>Ampliar descrição</span> <span class="chev">⌄</span>
          </button>
        ` : ''}
        ${item.details ? `<div class="audit-meta">${escHtml(item.details)}</div>` : ''}
        <div class="pills">${actionBadgeHtml(item.actionType)}</div>
      </div>
    `;
  }).join('');
}

function initFirebaseRealtimeSync(){
  const stEl = $('auditSyncStatus');
  if(!FIREBASE_CONFIG.apiKey || !FIREBASE_CONFIG.databaseURL){
    if(stEl) stEl.textContent = 'Modo local ativo';
    return;
  }
  try{
    if(!window.firebase){
      const s = document.createElement('script');
      s.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js';
      s.onload = () => {
        const s2 = document.createElement('script');
        s2.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js';
        s2.onload = startFirebaseListeners;
        document.head.appendChild(s2);
      };
      document.head.appendChild(s);
    }else{
      startFirebaseListeners();
    }
  }catch{
    if(stEl) stEl.textContent = 'Falha ao carregar SDK do Firebase — operando localmente';
  }
}

function startFirebaseListeners(){
  const stEl = $('auditSyncStatus');
  try{
    if(!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    fbDb = firebase.database();
    fbConnected = true;
    if(stEl) stEl.textContent = '🟢 Firebase Realtime conectado (Manaus - AM)';

    fbDb.ref('.info/serverTimeOffset').on('value', (snap) => {
      const offsetVal = Number(snap.val());
      serverTimeOffsetMs = Number.isFinite(offsetVal) ? offsetVal : 0;
    });

    ['catalog','purchases','sales'].forEach(storeName => {
      fbDb.ref('mayron_vendas/' + storeName).on('value', async (snap) => {
        const val = snap.val();
        if(!val) return;
        const rows = Object.values(val);
        for(const row of rows){
          if(row && row.id !== undefined){
            ensureRecordCloudId(storeName, row);
            await req(storeName, 'readwrite', s => s.put(row));
          }
        }
        await refreshAll();
      });
    });

    fbDb.ref('mayron_vendas/audit_logs').on('value', (snap) => {
      const val = snap.val();
      if(!val) return;
      const remoteLogs = Object.values(val);
      const mergedMap = new Map();
      [...remoteLogs, ...auditLogs].forEach(l => {
        if(l && l.id) mergedMap.set(l.id, l);
      });
      auditLogs = [...mergedMap.values()].sort((a,b) => resolveAuditSortKey(b) - resolveAuditSortKey(a));
      saveLocalAuditLogs();
      renderAuditLogs();
    });

    fbDb.ref('mayron_vendas/accounts').on('value', (snap) => {
      const val = snap.val();
      if(val && typeof val === 'object'){
        const remoteAccs = Object.values(val).filter(Boolean);
        if(remoteAccs.length > 0){
          accountsCache = normalizeAccountsWithOwnerProtection(remoteAccs);
          try{ localStorage.setItem(ACCOUNTS_LOCAL_KEY, JSON.stringify(accountsCache)); }catch{}
          enforceActiveSessionAccess();
        }
        renderPermissionsTab();
        renderEmployeesTab();
      }
    });
  }catch{
    if(stEl) stEl.textContent = 'Modo local ativo (verifique as credenciais do Firebase)';
  }
}

async function pushRecordToFirebase(storeName, record){
  if(fbDb && fbConnected && record && record.id !== undefined){
    try{
      const cloudKey = ensureRecordCloudId(storeName, record);
      await fbDb.ref('mayron_vendas/' + storeName + '/' + cloudKey).set(record);
    }catch{}
  }
}

async function removeRecordFromFirebase(storeName, id){
  if(fbDb && fbConnected && id !== undefined){
    try{
      const localList = storeName === 'catalog' ? catalog : (storeName === 'purchases' ? purchases : sales);
      const found = (localList || []).find(item => Number(item.id) === Number(id));
      const cloudKey = found?.cloudId;
      if(cloudKey){
        await fbDb.ref('mayron_vendas/' + storeName + '/' + cloudKey).remove();
      }
      await fbDb.ref('mayron_vendas/' + storeName + '/' + id).remove();
    }catch{}
  }
}

