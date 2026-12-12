const EYE_OPEN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_CLOSED_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

function setEyeButtonState(btn, isVisible){
  if(!btn) return;
  btn.innerHTML = isVisible ? EYE_CLOSED_SVG : EYE_OPEN_SVG;
  btn.setAttribute('aria-pressed', isVisible ? 'true' : 'false');
  btn.setAttribute('aria-label', isVisible ? 'Ocultar senha' : 'Mostrar senha');
  btn.setAttribute('title', isVisible ? 'Ocultar senha' : 'Mostrar senha');
}

function togglePasswordField(inputId, btn){
  const inp = document.getElementById(inputId);
  if(!inp) return;
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  setEyeButtonState(btn, show);
  inp.focus();
}

function initPasswordEyeButtons(){
  document.querySelectorAll('.pwd-toggle-btn').forEach(btn=>{
    const targetId = btn.dataset.target;
    const inp = targetId ? document.getElementById(targetId) : null;
    setEyeButtonState(btn, !!(inp && inp.type === 'text'));
  });
}

const $=id=>document.getElementById(id),
      fmt=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),
      pc=n=>Number(n||0).toFixed(2).replace('.',',')+'%',
      v=id=>{
  const el=$(id);
  if(!el) return 0;
  const raw=String(el.value||'').replace(',','.').trim();
  const n=parseFloat(raw);
  return Number.isFinite(n)?n:0;
},
      todayStr=()=>new Date().toISOString().slice(0,10);

// Taxas da Point Tap enviadas pelo proprietário (recebimento na hora).
const TAP_INSTALLMENT_FEES = [0,0,5.79,6.09,7.99,8.09,8.19,9.49,9.68,10.37,11.05,12.27,12.38,13.44,14.51,15.53,16.63,17.71,18.99];
const TAP_CUSTOMER_SURCHARGES = [0,0,9.64,11.23,11.36,14.31,14.32,16.72,16.73,19.69,20.65,20.66,22.11,23.04,24.45,25.83,27.20,28.58,29.99];
function tapTerms(value){
  const raw=String(value||'');
  if(raw.startsWith('installment:')){
    const count=Math.max(2,Math.min(18,Number(raw.split(':')[1])||2));
    const sellerRate=count<=2 ? (1-(1-3.09/100)*(1-TAP_INSTALLMENT_FEES[count]/100))*100 : 0;
    return {kind:'installment',count,sellerRate,customerSurcharge:TAP_CUSTOMER_SURCHARGES[count]||0};
  }
  const rate=Number(raw)||0;
  return {kind:'flat',count:0,sellerRate:rate,customerSurcharge:rate<100?rate/(100-rate)*100:0};
}
function tapCustomerTotal(base,value){
  const t=tapTerms(value);
  return t.kind==='installment' ? base*(1+t.customerSurcharge/100) : (t.sellerRate>0&&t.sellerRate<100 ? base/(1-t.sellerRate/100) : base);
}
function tapFeeFromGross(gross,value){
  const t=tapTerms(value);
  if(t.kind==='installment'&&t.count>=3){
    const surcharge=t.customerSurcharge;
    return surcharge>0 ? gross*surcharge/(100+surcharge) : 0;
  }
  return gross*t.sellerRate/100;
}

function nowLocalDateTimeStr(){
  const ms = typeof getAdjustedNowMs === 'function' ? getAdjustedNowMs() : Date.now();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Manaus',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date(ms));
  const m = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}T${m.hour}:${m.minute}`;
}

function formatDateTimeBR(dtStr){
  if(!dtStr) return '';
  if(dtStr.includes('T')){
    const [datePart,timePart]=dtStr.split('T');
    const [y,m,d]=datePart.split('-');
    return `${d}/${m}/${y} às ${timePart.slice(0,5)}`;
  }
  const [y,m,d]=dtStr.split('-');
  return `${d}/${m}/${y}`;
}

function formatDateBR(dStr){
  if(!dStr) return '—';
  const [y,m,d]=dStr.split('-');
  return y&&m&&d ? `${d}/${m}/${y}` : dStr;
}

const SYSTEM_TABS = [
  { key: 'calc', label: '1. Precificações & Catálogo' },
  { key: 'purchases', label: '2. Compras' },
  { key: 'stock', label: '3. Estoque' },
  { key: 'sales', label: '4. Vendas' },
  { key: 'deliveries', label: '5. Entregas' },
  { key: 'dashboard', label: '6. Painel & Backup' },
  { key: 'audit', label: '7. Histórico & Logs' },
  { key: 'permissions', label: '8. Permissões' },
  { key: 'employees', label: '9. Funcionários' },
  { key: 'kits', label: '10. Cálculo de Kits' }
];
const ALL_TAB_KEYS = SYSTEM_TABS.map(t => t.key);

let db,photoData='',editProdId=null,editedPrice=false,currentDeliverySaleId=null,manualReceivedEdited=false;
let catalog=[],purchases=[],sales=[],saleCart=[];
let currentActiveTab = 'calc';
let noRestockModalProdId = null;

function syncPurchaseWarrantyUI(){
  const statusEl = $('purWarrantyStatus');
  const monthsField = $('purWarrantyMonthsField');
  const monthsSel = $('purWarrantyMonths');
  if(!statusEl || !monthsField) return;
  const hasWarranty = statusEl.value === 'yes';
  monthsField.classList.toggle('hidden', !hasWarranty);
  if(hasWarranty && monthsSel && !monthsSel.value){
    monthsSel.value = '1';
  }
}

function getWarrantyRemainingInfo(p){
  const hasWarranty = p.hasWarranty !== undefined ? !!p.hasWarranty : (Number(p.warrantyMonths) > 0);
  const months = Math.max(1, parseInt(p.warrantyMonths, 10) || 1);
  const baseLabel = p.warrantyLabel || formatWarrantySummary(hasWarranty, months);
  if(!hasWarranty){
    return {
      hasWarranty: false,
      label: 'Sem garantia',
      statusText: 'Sem garantia cadastrada',
      badgeClass: '',
      daysRemaining: null
    };
  }
  const arrivedStr = String(p.arrivalDate || '').trim();
  if(!arrivedStr){
    return {
      hasWarranty: true,
      label: baseLabel,
      statusText: `Garantia de ${months} ${months===1?'mês':'meses'} ainda não iniciada (aguardando chegada confirmada)`,
      badgeClass: 'warn',
      daysRemaining: null
    };
  }
  const parts = arrivedStr.split('-').map(Number);
  if(parts.length !== 3 || parts.some(n => !Number.isFinite(n))){
    return {
      hasWarranty: true,
      label: baseLabel,
      statusText: `${baseLabel} · Iniciada na chegada (${formatDateBR(arrivedStr)})`,
      badgeClass: 'cyan',
      daysRemaining: null
    };
  }
  const startDate = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  const endDate = new Date(parts[0], parts[1] - 1 + months, parts[2], 23, 59, 59, 999);
  const nowAdjusted = new Date(getAdjustedNowMs());
  const todayStart = new Date(nowAdjusted.getFullYear(), nowAdjusted.getMonth(), nowAdjusted.getDate(), 0, 0, 0, 0);
  const diffDays = Math.ceil((endDate.getTime() - todayStart.getTime()) / 86400000);
  const endFmt = `${String(endDate.getDate()).padStart(2,'0')}/${String(endDate.getMonth()+1).padStart(2,'0')}/${endDate.getFullYear()}`;

  if(diffDays > 0){
    const remTxt = diffDays === 1 ? 'Resta 1 dia de garantia' : `Restam ${diffDays} dias de garantia`;
    return {
      hasWarranty: true,
      label: baseLabel,
      statusText: `${remTxt} (até ${endFmt}, a partir da chegada em ${formatDateBR(arrivedStr)})`,
      badgeClass: diffDays <= 10 ? 'warn' : 'good',
      daysRemaining: diffDays
    };
  }
  return {
    hasWarranty: true,
    label: baseLabel,
    statusText: `Garantia encerrada em ${endFmt} (iniciada na chegada em ${formatDateBR(arrivedStr)})`,
    badgeClass: 'bad',
    daysRemaining: 0
  };
}

function formatWarrantySummary(hasWarranty, warrantyMonths){
  if(!hasWarranty) return 'Sem garantia';
  const m = Number(warrantyMonths) || 1;
  return `${m} ${m === 1 ? 'mês' : 'meses'} de garantia`;
}

const getFulfillment=()=>document.querySelector('[name=fulfillment]:checked')?.value || 'delivery';

function getStandardDeliveryCost(){
  return 9;
}

function syncFulfillmentUI(){
  const isPickup = getFulfillment() === 'pickup';
  if(isPickup){
    $('saleExtraCost').value = '0';
    $('saleNotesLabel').textContent = 'Observação da retirada (opcional)';
    $('saleNotes').placeholder = 'Ex.: Retira hoje às 18h, horário combinado...';
    $('saveSale').textContent = 'Registrar Venda (Com Retirada)';
  }else{
    $('saleExtraCost').value = getStandardDeliveryCost().toFixed(2);
    $('saleNotesLabel').textContent = 'Endereço / Observação da entrega (opcional)';
    $('saleNotes').placeholder = 'Ex.: Bairro Centro · Rua das Flores, 123...';
    $('saveSale').textContent = 'Registrar Venda (Entrega)';
  }
  calcSaleSummary();
}

function toast(msg){
  const t=$('toast');
  t.textContent=msg;
  t.classList.add('show');
  clearTimeout(t._tm);
  t._tm=setTimeout(()=>t.classList.remove('show'),2800);
}

async function copyTextSafe(txt, msg){
  try{await navigator.clipboard.writeText(txt);toast(msg||'Copiado!');}
  catch{prompt('Copie o texto:',txt);}
}

let imgZoomScale = 1;
let imgZoomTx = 0;
let imgZoomTy = 0;

function resetImageZoom(){
  imgZoomScale = 1;
  imgZoomTx = 0;
  imgZoomTy = 0;
  const img = $('imgModalSrc');
  if(img){
    img.style.transformOrigin = 'center center';
    img.style.transform = '';
  }
}

function applyImageZoomTransform(){
  const img = $('imgModalSrc');
  if(!img) return;
  if(imgZoomScale <= 1.001){
    resetImageZoom();
    return;
  }
  img.style.transform = `translate(${imgZoomTx}px, ${imgZoomTy}px) scale(${imgZoomScale})`;
}

function closeImgModal(){
  resetImageZoom();
  const modal = $('imgModal');
  if(modal) modal.classList.add('hidden');
}

function openImg(src){
  if(!src)return;
  resetImageZoom();
  $('imgModalSrc').src=src;
  $('imgModal').classList.remove('hidden');
}

function bindImageModalZoom(){
  const modal = $('imgModal');
  const img = $('imgModalSrc');
  if(!modal || !img || modal._zoomBound) return;
  modal._zoomBound = true;

  modal.addEventListener('click', (e)=>{
    if(e.target !== img) closeImgModal();
  });

  img.addEventListener('click', (e)=>{
    e.stopPropagation();
  });

  img.addEventListener('mouseleave', ()=>{
    resetImageZoom();
  });

  img.addEventListener('wheel', (e)=>{
    if(modal.classList.contains('hidden') || !img.src) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = img.getBoundingClientRect();
    if(!rect.width || !rect.height) return;

    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;
    const originX = Math.max(0, Math.min(100, (pointerX / rect.width) * 100));
    const originY = Math.max(0, Math.min(100, (pointerY / rect.height) * 100));

    const prevScale = imgZoomScale;
    const step = e.deltaY < 0 ? 0.25 : -0.25;
    const nextScale = Math.max(1, Math.min(4, +(prevScale + step).toFixed(2)));

    if(nextScale <= 1){
      resetImageZoom();
      return;
    }

    const centerOffsetX = pointerX - rect.width / 2;
    const centerOffsetY = pointerY - rect.height / 2;
    const scaleDelta = nextScale - prevScale;

    imgZoomTx = +(imgZoomTx - centerOffsetX * scaleDelta * 0.35).toFixed(1);
    imgZoomTy = +(imgZoomTy - centerOffsetY * scaleDelta * 0.35).toFixed(1);
    imgZoomScale = nextScale;

    img.style.transformOrigin = `${originX.toFixed(1)}% ${originY.toFixed(1)}%`;
    applyImageZoomTransform();
  }, { passive: false });
}

function openDB(){
  return new Promise((ok,no)=>{
    let r=indexedDB.open('mayron_vendas_erp_db',1);
    r.onupgradeneeded=()=>{
      const d=r.result;
      if(!d.objectStoreNames.contains('catalog')) d.createObjectStore('catalog',{keyPath:'id',autoIncrement:true});
      if(!d.objectStoreNames.contains('purchases')) d.createObjectStore('purchases',{keyPath:'id',autoIncrement:true});
      if(!d.objectStoreNames.contains('sales')) d.createObjectStore('sales',{keyPath:'id',autoIncrement:true});
    };
    r.onsuccess=()=>{db=r.result;ok()};
    r.onerror=()=>no(r.error);
  });
}

function req(store,mode,fn){
  return new Promise((ok,no)=>{
    let tx=db.transaction(store,mode),r=fn(tx.objectStore(store));
    tx.oncomplete=()=>ok(r.result);
    tx.onerror=()=>no(tx.error);
  });
}

function activateTab(tab){
  const allowed = getAllowedTabsForCurrentUser();
  if(allowed.length && !allowed.includes(tab)){
    tab = allowed[0];
  }
  currentActiveTab = tab;
  document.querySelectorAll('#navTabs .tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  ALL_TAB_KEYS.forEach(t=>{
    const sec = $('tab-'+t);
    if(sec) sec.classList.toggle('hidden', t!==tab || !allowed.includes(t));
  });
  $('stickyBar').classList.toggle('hidden', tab!=='calc' || !allowed.includes('calc'));
  refreshAll();
}

document.querySelectorAll('#navTabs .tab').forEach(btn=>{
  btn.onclick=()=>activateTab(btn.dataset.tab);
});

