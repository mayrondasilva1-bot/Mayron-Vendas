const empConfirmState = {};
const empCardExpandState = {};

let cropState = {
  active: false,
  mode: 'employee',
  targetEmail: '',
  rawSrc: '',
  imgW: 0,
  imgH: 0,
  scale: 1,
  minScale: 1,
  tx: 0,
  ty: 0,
  dragging: false,
  startX: 0,
  startY: 0,
  startTx: 0,
  startTy: 0
};

function toggleEmpCollapsible(cardKey, sectionName){
  if(!empCardExpandState[cardKey]){
    empCardExpandState[cardKey] = { info: false, perms: false };
  }
  empCardExpandState[cardKey][sectionName] = !empCardExpandState[cardKey][sectionName];
  const bodyEl = document.getElementById(`empSec-${sectionName}-${cardKey}`);
  const headEl = document.getElementById(`empHead-${sectionName}-${cardKey}`);
  if(bodyEl) bodyEl.classList.toggle('hidden', !empCardExpandState[cardKey][sectionName]);
  if(headEl) headEl.classList.toggle('open', !!empCardExpandState[cardKey][sectionName]);
}

function requestEmpActionConfirm(cardKey, actionType, payload){
  empConfirmState[cardKey] = { actionType, payload: payload || null };
  renderEmployeesTab();
}

function cancelEmpActionConfirm(cardKey){
  delete empConfirmState[cardKey];
  renderEmployeesTab();
}

async function executeEmpConfirmedAction(cardKey){
  const st = empConfirmState[cardKey];
  delete empConfirmState[cardKey];
  if(!st) return;
  if(st.actionType === 'save'){
    await saveEmployeePermissions(st.payload);
  }else if(st.actionType === 'remove'){
    await removeEmployeeAccess(st.payload);
  }
}

function triggerEmployeePhotoUpload(encodedEmail){
  const email = decodeURIComponent(encodedEmail);
  if(!canEditEmployeePhoto(email)){
    return alert('Você não tem permissão para alterar a foto deste funcionário.');
  }
  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email.toLowerCase());
  if(!acc) return;

  const existingInput = document.getElementById('empPhotoFileInput');
  if(existingInput) existingInput.remove();

  const inp = document.createElement('input');
  inp.type = 'file';
  inp.id = 'empPhotoFileInput';
  inp.accept = 'image/*';
  inp.className = 'hidden';
  inp.onchange = e => {
    const file = e.target.files && e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      openCropModalWithSrc(reader.result, {
        mode: 'employee',
        targetEmail: acc.email,
        title: 'Ajustar Foto do Funcionário',
        label: `Funcionário: ${acc.fullName || acc.email} · Arraste e dê zoom.`
      });
    };
    reader.readAsDataURL(file);
  };
  document.body.appendChild(inp);
  inp.click();
}

function openCropModalWithSrc(src, opts){
  const opt = opts || {};
  const mode = opt.mode || 'employee';
  const stage = $('empCropStage');
  const img = $('empCropImg');
  if(!stage || !img || !src) return;

  const isCatalog = mode === 'catalog';
  if($('empCropModalTitle')) $('empCropModalTitle').textContent = opt.title || (isCatalog ? 'Ajustar Foto do Produto' : 'Ajustar Foto do Funcionário');
  if($('empCropTargetLabel')) $('empCropTargetLabel').textContent = opt.label || 'Arraste a foto e use o zoom para enquadrar no recorte.';

  if(isCatalog){
    stage.style.width = '280px';
    stage.style.height = '210px';
    stage.style.borderRadius = '14px';
  }else{
    stage.style.width = '240px';
    stage.style.height = '240px';
    stage.style.borderRadius = '16px';
  }

  cropState = {
    active: true,
    mode,
    targetEmail: opt.targetEmail || '',
    rawSrc: src,
    imgW: 0,
    imgH: 0,
    scale: 1,
    minScale: 1,
    tx: 0,
    ty: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    startTx: 0,
    startTy: 0
  };

  const probe = new Image();
  probe.onload = () => {
    cropState.imgW = probe.naturalWidth || 240;
    cropState.imgH = probe.naturalHeight || 240;
    const stageW = stage.clientWidth || (isCatalog ? 280 : 240);
    const stageH = stage.clientHeight || (isCatalog ? 210 : 240);
    const fitScale = Math.max(stageW / cropState.imgW, stageH / cropState.imgH);
    cropState.minScale = fitScale > 0 ? fitScale : 1;
    cropState.scale = cropState.minScale;
    cropState.tx = 0;
    cropState.ty = 0;

    const slider = $('empCropZoomRange');
    if(slider){
      slider.min = cropState.minScale.toFixed(4);
      slider.max = (cropState.minScale * 3.5).toFixed(4);
      slider.step = Math.max(0.0005, cropState.minScale * 0.02).toFixed(4);
      slider.value = cropState.scale.toFixed(4);
    }
    if($('empCropZoomVal')) $('empCropZoomVal').textContent = '100%';

    img.style.transformOrigin = 'center center';
    img.style.width = cropState.imgW + 'px';
    img.style.height = cropState.imgH + 'px';
    img.src = src;
    applyEmpCropTransform();
    $('empCropModal').classList.remove('hidden');
  };
  probe.src = src;
}

function clampCropOffsets(){
  const stage = $('empCropStage');
  const stageW = stage ? (stage.clientWidth || 240) : 240;
  const stageH = stage ? (stage.clientHeight || 240) : 240;
  const scale = Number(cropState.scale) || 1;
  const dispW = (Number(cropState.imgW) || stageW) * scale;
  const dispH = (Number(cropState.imgH) || stageH) * scale;
  const maxX = Math.max(0, (dispW - stageW) / 2);
  const maxY = Math.max(0, (dispH - stageH) / 2);
  cropState.tx = Math.max(-maxX, Math.min(maxX, Number(cropState.tx) || 0));
  cropState.ty = Math.max(-maxY, Math.min(maxY, Number(cropState.ty) || 0));
}

function applyEmpCropTransform(){
  const img = $('empCropImg');
  if(!img || !cropState) return;
  const minS = Number(cropState.minScale) || 1;
  const maxS = minS * 3.5;
  cropState.scale = Math.min(maxS, Math.max(minS, Number(cropState.scale) || minS));
  clampCropOffsets();

  img.style.position = 'absolute';
  img.style.left = '50%';
  img.style.top = '50%';
  img.style.maxWidth = 'none';
  img.style.maxHeight = 'none';
  img.style.margin = '0';
  img.style.transformOrigin = 'center center';
  img.style.transform = `translate(-50%, -50%) translate(${cropState.tx}px, ${cropState.ty}px) scale(${cropState.scale})`;

  const zoomPct = Math.round((cropState.scale / minS) * 100);
  if($('empCropZoomVal')) $('empCropZoomVal').textContent = `${zoomPct}%`;
}

function onEmpCropZoomChange(val){
  const num = parseFloat(val);
  if(!Number.isFinite(num)) return;
  const minS = Number(cropState.minScale) || 1;
  const maxS = minS * 3.5;
  cropState.scale = Math.min(maxS, Math.max(minS, num));
  applyEmpCropTransform();
}

function closeEmpCropModal(){
  cropState.active = false;
  cropState.dragging = false;
  const modal = $('empCropModal');
  if(modal) modal.classList.add('hidden');
}

async function confirmEmpCroppedPhoto(){
  if(!cropState.active || !cropState.rawSrc) return;
  const isCatalog = cropState.mode === 'catalog';
  const stage = $('empCropStage');
  const stageW = stage ? (stage.clientWidth || (isCatalog ? 280 : 240)) : (isCatalog ? 280 : 240);
  const stageH = stage ? (stage.clientHeight || (isCatalog ? 210 : 240)) : (isCatalog ? 210 : 240);

  const outW = isCatalog ? 600 : 320;
  const outH = isCatalog ? 450 : 320;

  const probe = new Image();
  probe.onload = async () => {
    const imgW = probe.naturalWidth || cropState.imgW || stageW;
    const imgH = probe.naturalHeight || cropState.imgH || stageH;
    cropState.imgW = imgW;
    cropState.imgH = imgH;

    const minS = Math.max(stageW / imgW, stageH / imgH) || 1;
    cropState.minScale = minS;
    const scale = Math.min(minS * 3.5, Math.max(minS, Number(cropState.scale) || minS));
    cropState.scale = scale;

    clampCropOffsets();

    const tx = Number(cropState.tx) || 0;
    const ty = Number(cropState.ty) || 0;

    const centerX = (imgW / 2) - (tx / scale);
    const centerY = (imgH / 2) - (ty / scale);
    const srcW = Math.min(imgW, stageW / scale);
    const srcH = Math.min(imgH, stageH / scale);

    const sx = Math.max(0, Math.min(imgW - srcW, centerX - srcW / 2));
    const sy = Math.max(0, Math.min(imgH - srcH, centerY - srcH / 2));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(probe, sx, sy, srcW, srcH, 0, 0, outW, outH);
    const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.86);

    if(isCatalog){
      closeEmpCropModal();
      showPhoto(croppedDataUrl);
      toast('Foto recortada e aplicada na prévia!');
      return;
    }

    const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === String(cropState.targetEmail||'').toLowerCase());
    closeEmpCropModal();
    if(!acc) return;

    acc.photo = croppedDataUrl;
    acc.updatedAt = new Date(getAdjustedNowMs()).toISOString();
    await saveAccountsToStorage();
    enforceActiveSessionAccess();
    await appendAuditLog('Funcionários','update',`Atualizou a foto de perfil de ${toFirstAndLastName(acc.fullName)} (${acc.email}).`, `ID da conta: ${acc.accountId}`);
    renderEmployeesTab();
    renderSessionAvatarUI();
    toast('Foto do funcionário atualizada!');
  };
  probe.src = cropState.rawSrc;
}

(function bindCropStageEvents(){
  const stage = document.getElementById('empCropStage');
  if(!stage) return;

  stage.addEventListener('pointerdown', (e) => {
    if(!cropState.active) return;
    cropState.dragging = true;
    cropState.startX = e.clientX;
    cropState.startY = e.clientY;
    cropState.startTx = cropState.tx;
    cropState.startTy = cropState.ty;
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if(!cropState.active || !cropState.dragging) return;
    cropState.tx = cropState.startTx + (e.clientX - cropState.startX);
    cropState.ty = cropState.startTy + (e.clientY - cropState.startY);
    applyEmpCropTransform();
  });

  const endDrag = () => { cropState.dragging = false; };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.addEventListener('wheel', (e) => {
    if(!cropState.active) return;
    e.preventDefault();
    const step = (e.deltaY < 0 ? 1 : -1) * (cropState.minScale * 0.12);
    const next = Math.max(cropState.minScale, Math.min(cropState.minScale * 3.5, cropState.scale + step));
    cropState.scale = next;
    const slider = document.getElementById('empCropZoomRange');
    if(slider) slider.value = next.toFixed(3);
    const pct = Math.round((next / (cropState.minScale || 1)) * 100);
    const zv = document.getElementById('empCropZoomVal');
    if(zv) zv.textContent = pct + '%';
    applyEmpCropTransform();
  }, { passive: false });
})();

function renderEmployeesTab(){
  const approvedList = accountsCache.filter(a => a.status === 'approved');
  const nonOwnerApproved = approvedList.filter(a => a.role !== 'owner');
  if($('bEmployees')) $('bEmployees').textContent = nonOwnerApproved.length;

  const listEl = $('employeesList');
  if(!listEl) return;

  const q = ($('empSearch')?.value || '').toLocaleLowerCase('pt-BR').trim();
  const roleF = $('empRoleFilter')?.value || 'all';

  const filtered = approvedList.filter(a => {
    const r = a.role || 'custom';
    if(roleF !== 'all' && r !== roleF) return false;
    const roleLabel = r === 'owner' ? 'dono' : (r === 'full' ? 'acesso total' : 'funcionário');
    const hay = [a.fullName||'', a.email||'', a.phone||'', a.accountId||'', roleLabel].join(' ').toLocaleLowerCase('pt-BR');
    return hay.includes(q);
  });

  if(!filtered.length){
    listEl.innerHTML = '<div class="empty">Nenhum cadastro encontrado neste filtro.</div>';
    return;
  }

  listEl.innerHTML = filtered.map((acc, idx) => {
    const isOwner = acc.role === 'owner' || String(acc.email||'').toLowerCase() === OWNER_EMAIL_CANONICAL;
    const isFull = !isOwner && acc.role === 'full';
    const currentTabs = isOwner || isFull ? ALL_TAB_KEYS : (Array.isArray(acc.allowedTabs) ? acc.allowedTabs : ['calc']);
    const safeKey = encodeURIComponent(acc.email);
    const cardKey = 'emp_' + idx + '_' + String(acc.email || '').replace(/[^a-zA-Z0-9]/g, '_');

    if(!empCardExpandState[cardKey]){
      empCardExpandState[cardKey] = { info: false, perms: false };
    }
    const infoOpen = !!empCardExpandState[cardKey].info;
    const permsOpen = !!empCardExpandState[cardKey].perms;
    const pendingConfirm = empConfirmState[cardKey] || null;
    const canEditPhoto = canEditEmployeePhoto(acc.email);

    const rolePill = isOwner
      ? '<span class="pill accent">👑 Dono · Acesso Permanente</span>'
      : (isFull
          ? '<span class="pill good">★ Acesso Total</span>'
          : '<span class="pill cyan">Funcionário · ' + currentTabs.length + ' aba(s)</span>');

    return `
      <div class="staff-card">
        <div class="staff-top-row">
          <div class="emp-photo-box">
            <div class="emp-photo-frame" ${acc.photo ? `onclick="openImg('${acc.photo}')"` : (canEditPhoto ? `onclick="triggerEmployeePhotoUpload('${safeKey}')"` : '')}>
              ${acc.photo ? `<img src="${acc.photo}" alt="${escHtml(acc.fullName || acc.email)}">` : `<span>${canEditPhoto ? 'Sem foto' : 'Sem foto'}</span>`}
            </div>
            ${canEditPhoto ? `<button type="button" class="secondary emp-photo-btn" onclick="triggerEmployeePhotoUpload('${safeKey}')">${acc.photo ? 'Alterar foto' : 'Adicionar foto'}</button>` : ''}
          </div>

          <div style="min-width:0;flex:1">
            <div class="staff-header" style="border-bottom:0;padding-bottom:4px;margin-bottom:4px">
              <div>
                <div class="staff-name">${escHtml(acc.fullName || acc.email)}</div>
                <div class="note">E-mail: <strong>${escHtml(acc.email)}</strong> · ID: <strong>${escHtml(acc.accountId || '—')}</strong></div>
              </div>
              ${rolePill}
            </div>

            <button type="button" class="emp-collapsible-head ${infoOpen ? 'open' : ''}" id="empHead-info-${cardKey}" onclick="toggleEmpCollapsible('${cardKey}','info')">
              <span>Informações cadastrais</span>
              <span class="chev">⌄</span>
            </button>
            <div id="empSec-info-${cardKey}" class="${infoOpen ? '' : 'hidden'}" style="padding:8px 4px 2px">
              <div class="note">Contato: <strong>${escHtml(acc.phone || '—')}</strong> · Nascimento: <strong>${escHtml(formatDateBR(acc.birthDate))}</strong></div>
              <div class="note">ID da conta: <strong>${escHtml(acc.accountId || '—')}</strong> · Autorizado em: <strong>${escHtml(formatManausDateTime(acc.approvedAt || acc.createdAt))}</strong></div>
            </div>

            ${!isOwner ? `
              <button type="button" class="emp-collapsible-head ${permsOpen ? 'open' : ''}" id="empHead-perms-${cardKey}" onclick="toggleEmpCollapsible('${cardKey}','perms')">
                <span>Permissões e abas liberadas</span>
                <span class="chev">⌄</span>
              </button>
              <div id="empSec-perms-${cardKey}" class="${permsOpen ? '' : 'hidden'}" style="padding-top:8px">
                <div class="field" style="margin-bottom:8px">
                  <label>Nível de acesso</label>
                  <select id="empRoleSel-${safeKey}" onchange="onEmpRoleSelectChange('${safeKey}')">
                    <option value="custom" ${!isFull ? 'selected' : ''}>Funcionário (abas selecionadas)</option>
                    <option value="full" ${isFull ? 'selected' : ''}>Acesso Total (todas as abas + permissões/funcionários)</option>
                  </select>
                </div>

                <div class="perm-grid" id="empTabsGrid-${safeKey}">
                  ${SYSTEM_TABS.map(t => {
                    const checked = currentTabs.includes(t.key) ? 'checked' : '';
                    const disabled = isFull ? 'disabled checked' : '';
                    return `<label class="perm-check"><input type="checkbox" value="${t.key}" ${checked} ${disabled}> <span>${escHtml(t.label)}</span></label>`;
                  }).join('')}
                </div>

                <div class="card-actions" style="margin-top:12px">
                  ${pendingConfirm && pendingConfirm.actionType === 'save' ? `
                    <div class="emp-confirm-bar">
                      <span class="note" style="color:#fef08a;font-weight:700">Salvar permissões?</span>
                      <button type="button" class="emp-cancel-x-btn" title="Cancelar" onclick="cancelEmpActionConfirm('${cardKey}')">✕</button>
                      <button type="button" class="emp-confirm-ok-btn" onclick="executeEmpConfirmedAction('${cardKey}')">Confirmar</button>
                    </div>
                  ` : `
                    <button type="button" class="copy-btn" onclick="requestEmpActionConfirm('${cardKey}','save','${safeKey}')">Salvar permissões</button>
                  `}

                  ${pendingConfirm && pendingConfirm.actionType === 'remove' ? `
                    <div class="emp-confirm-bar">
                      <span class="note" style="color:#fecdd3;font-weight:700">Remover acesso?</span>
                      <button type="button" class="emp-cancel-x-btn" title="Cancelar" onclick="cancelEmpActionConfirm('${cardKey}')">✕</button>
                      <button type="button" class="emp-confirm-ok-btn" onclick="executeEmpConfirmedAction('${cardKey}')">Confirmar</button>
                    </div>
                  ` : `
                    <button type="button" class="danger-btn" onclick="requestEmpActionConfirm('${cardKey}','remove','${safeKey}')">Excluir funcionário</button>
                  `}
                </div>
              </div>
            ` : `
              <div class="note" style="margin-top:8px">Conta principal do Dono protegida contra bloqueio, rebaixamento ou exclusão.</div>
            `}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function onEmpRoleSelectChange(encodedEmail){
  const sel = document.getElementById('empRoleSel-' + encodedEmail);
  const grid = document.getElementById('empTabsGrid-' + encodedEmail);
  if(!sel || !grid) return;
  const isFull = sel.value === 'full';
  grid.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    if(isFull){
      cb.checked = true;
      cb.disabled = true;
    }else{
      cb.disabled = false;
    }
  });
}

async function saveEmployeePermissions(encodedEmail){
  if(!canManageEmployees()) return alert('Você não tem permissão para alterar funcionários.');
  const email = decodeURIComponent(encodedEmail);
  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email.toLowerCase());
  if(!acc || acc.role === 'owner') return;

  const sel = document.getElementById('empRoleSel-' + encodeURIComponent(acc.email));
  const grid = document.getElementById('empTabsGrid-' + encodeURIComponent(acc.email));
  const newRole = sel && sel.value === 'full' ? 'full' : 'custom';
  const checkedTabs = grid
    ? [...grid.querySelectorAll('input[type="checkbox"]:checked')].map(cb => cb.value)
    : ['calc'];

  acc.role = newRole;
  acc.allowedTabs = newRole === 'full' ? [...ALL_TAB_KEYS] : (checkedTabs.length ? checkedTabs : ['calc']);
  acc.updatedAt = new Date(getAdjustedNowMs()).toISOString();

  await saveAccountsToStorage();
  enforceActiveSessionAccess();
  await appendAuditLog('Funcionários','auth',`Atualizou permissões de ${toFirstAndLastName(acc.fullName)} (${acc.email}) para ${newRole === 'full' ? 'Acesso Total' : acc.allowedTabs.length + ' aba(s)'}.`, `ID da conta: ${acc.accountId}`);
  renderEmployeesTab();
  toast('Permissões do funcionário salvas!');
}

async function removeEmployeeAccess(encodedEmail){
  if(!canManageEmployees()) return alert('Você não tem permissão para excluir funcionários.');
  const email = decodeURIComponent(encodedEmail);
  const acc = accountsCache.find(a => String(a.email||'').toLowerCase() === email.toLowerCase());
  if(!acc) return;
  if(acc.role === 'owner' || String(acc.email||'').toLowerCase() === OWNER_EMAIL_CANONICAL){
    return alert('A conta do Dono não pode ser excluída.');
  }

  acc.status = 'removed';
  acc.allowedTabs = [];
  acc.removedAt = new Date(getAdjustedNowMs()).toISOString();

  await saveAccountsToStorage();
  enforceActiveSessionAccess();
  await appendAuditLog('Funcionários','delete',`Excluiu o funcionário ${toFirstAndLastName(acc.fullName)} (${acc.email}) e bloqueou o login.`, `ID da conta: ${acc.accountId}`);
  renderEmployeesTab();
  renderPermissionsTab();
  toast('Funcionário excluído e acesso bloqueado!');
}

if($('permSearch')) $('permSearch').oninput = renderPermissionsTab;
if($('empSearch')) $('empSearch').oninput = renderEmployeesTab;
if($('empRoleFilter')) $('empRoleFilter').onchange = renderEmployeesTab;


