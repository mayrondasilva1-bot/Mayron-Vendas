function onPurchaseProductChange(){
  const id=Number($('purProduct').value);
  const p=catalog.find(x=>Number(x.id)===id);
  if(!p){
    $('purPreviewBox').classList.add('hidden');
    calcPurchasePreview();
    return;
  }
  $('purUnitCost').value=p.cost;
  $('purSalePrice').value=p.chosen;
  $('purPreviewBox').classList.remove('hidden');
  $('purPreviewBox').innerHTML=`
    <div class="cart-row">
      <div class="cart-thumb">${p.photo?'<img src="'+p.photo+'">':'Foto'}</div>
      <div>
        <strong>${escHtml(p.name)}</strong> ${p.color?'('+escHtml(p.color)+')':''}<br>
        <span class="note">SKU: ${escHtml(p.sku)} · Categoria: ${escHtml(p.category)}${p.packaging?' · '+escHtml(p.packaging):''}</span>
      </div>
    </div>`;
  const purThumb = $('purPreviewBox').querySelector('.cart-thumb');
  if(purThumb && p.photo){
    purThumb.style.cursor = 'pointer';
    purThumb.addEventListener('click', ()=>openImg(p.photo));
  }
  calcPurchasePreview();
}

function calcPurchasePreview(){
  const q=Math.max(1,v('purQty'));
  const uc=v('purUnitCost');
  const sp=v('purSalePrice');
  const totalCost=q*uc;
  const totalRev=q*sp;
  const grossProfit=totalRev-totalCost;
  const arrived=$('purArrivalDate').value.trim()!=='';
  const hasWarranty = $('purWarrantyStatus') ? $('purWarrantyStatus').value === 'yes' : false;
  const warrantyMonths = $('purWarrantyMonths') ? Number($('purWarrantyMonths').value) || 1 : 1;
  const warrantyTxt = formatWarrantySummary(hasWarranty, warrantyMonths);
  $('purCalcBox').innerHTML=`
    <div class="rows">
      <div class="row"><span>Garantia do fornecedor</span><strong class="${hasWarranty?'c-good':'muted'}">${escHtml(warrantyTxt)}</strong></div>
      <div class="row"><span>Investimento total (${q} unid.)</span><strong>${fmt(totalCost)}</strong></div>
      <div class="row"><span>Retorno bruto previsto</span><strong>${fmt(totalRev)}</strong></div>
      <div class="row"><span>Lucro bruto estimado do lote</span><strong class="${grossProfit<0?'c-bad':'c-good'}">${fmt(grossProfit)}</strong></div>
      <div class="row"><span>Destino automático</span><strong class="${arrived?'c-good':'c-warn'}">${arrived?'Entra direto no Estoque':'Fica Em Trânsito até chegar'}</strong></div>
    </div>`;
}

['purQty','purUnitCost','purSalePrice'].forEach(id=>$(id).addEventListener('input',calcPurchasePreview));
$('purArrivalDate').addEventListener('change',calcPurchasePreview);
$('purProduct').addEventListener('change',onPurchaseProductChange);
if($('purWarrantyStatus')) $('purWarrantyStatus').addEventListener('change',()=>{syncPurchaseWarrantyUI();calcPurchasePreview();});
if($('purWarrantyMonths')) $('purWarrantyMonths').addEventListener('change',calcPurchasePreview);

$('savePurchase').onclick=async()=>{
  if(!canAccessTab('purchases')) return alert('Você não tem permissão para esta aba.');
  const prodId=Number($('purProduct').value);
  if(!prodId) return alert('Cadastre e selecione um produto primeiro na aba 1.');
  const purProd = catalog.find(c=>Number(c.id)===Number(prodId));
  if(purProd && purProd.noRestock){
    return alert('Este produto está marcado como "Não repor" no catálogo. Para comprar novamente, reabra a reposição dele no catálogo.');
  }
  const qty=Math.max(1,Math.floor(v('purQty')));
  const unitCost=v('purUnitCost');
  const salePrice=v('purSalePrice');
  const orderDate=$('purOrderDate').value || todayStr();
  const arrivalDate=$('purArrivalDate').value;
  const tracking=$('purTracking').value.trim();
  const hasWarranty = $('purWarrantyStatus') ? $('purWarrantyStatus').value === 'yes' : false;
  const warrantyMonths = hasWarranty && $('purWarrantyMonths') ? (parseInt($('purWarrantyMonths').value, 10) || 1) : 0;
  const warrantyLabel = formatWarrantySummary(hasWarranty, warrantyMonths);

  const purRec = {
    productId:prodId,
    qty,
    unitCost,
    salePrice,
    orderDate,
    arrivalDate,
    tracking,
    hasWarranty,
    warrantyMonths,
    warrantyLabel,
    created:new Date(getAdjustedNowMs()).toISOString()
  };
  ensureRecordCloudId('purchases', purRec);
  const addedId = await req('purchases','readwrite',s=>s.add(purRec));
  purRec.id = addedId;
  await pushRecordToFirebase('purchases', purRec);
  await appendAuditLog('Compras', 'create', {
    entity: 'Compras',
    action: arrivalDate ? 'registrou compra recebida (no estoque)' : 'registrou compra em trânsito',
    target: purProd ? (purProd.name + (purProd.color ? ' (' + purProd.color + ')' : '')) : ('Produto #' + prodId),
    sku: purProd?.sku || '',
    qty: qty + ' un.',
    values: `Custo unit.: ${fmt(unitCost)} · Total: ${fmt(qty*unitCost)} · Venda prevista: ${fmt(salePrice)} · Garantia: ${warrantyLabel}`,
    extraLines: [
      `Pedido: ${formatDateBR(orderDate)} · Chegada: ${arrivalDate ? formatDateBR(arrivalDate) : 'Em trânsito'}`,
      tracking ? `Rastreio/Loja: ${tracking}` : ''
    ].filter(Boolean)
  });

  $('purQty').value=1;
  $('purArrivalDate').value='';
  $('purTracking').value='';
  if($('purWarrantyStatus')) $('purWarrantyStatus').value='none';
  if($('purWarrantyMonths')) $('purWarrantyMonths').value='1';
  syncPurchaseWarrantyUI();
  calcPurchasePreview();
  await refreshAll();
  toast(arrivalDate?'Compra registrada e enviada ao Estoque!':'Compra registrada como Em Trânsito!');
};

$('clearPurchase').onclick=()=>{
  $('purQty').value=1;$('purOrderDate').value=todayStr();$('purArrivalDate').value='';$('purTracking').value='';
  if($('purWarrantyStatus')) $('purWarrantyStatus').value='none';
  if($('purWarrantyMonths')) $('purWarrantyMonths').value='1';
  syncPurchaseWarrantyUI();
  calcPurchasePreview();
};

async function markPurchaseArrived(id){
  if(!canAccessTab('purchases')) return alert('Você não tem permissão para esta aba.');
  const p=purchases.find(x=>x.id===id);if(!p)return;
  p.arrivalDate=todayStr();
  ensureRecordCloudId('purchases', p);
  await req('purchases','readwrite',s=>s.put(p));
  await pushRecordToFirebase('purchases', p);
  const arrProd = catalog.find(c=>Number(c.id)===Number(p.productId));
  await appendAuditLog('Compras / Estoque', 'update', {
    entity: 'Compras / Estoque',
    action: 'confirmou chegada de compra no estoque',
    target: arrProd ? (arrProd.name + (arrProd.color ? ' (' + arrProd.color + ')' : '')) : ('Produto #' + p.productId),
    sku: arrProd?.sku || '',
    qty: (p.qty||0) + ' un.',
    values: `Custo unit.: ${fmt(p.unitCost)} · Total: ${fmt((p.qty||0)*(p.unitCost||0))}`
  });
  await refreshAll();
  toast('Chegada confirmada! Itens adicionados ao Estoque.');
}

async function deletePurchase(id){
  if(!canAccessTab('purchases')) return alert('Você não tem permissão para esta aba.');
  if(!confirm('Excluir este registro de compra?')) return;
  const delPur = purchases.find(x=>Number(x.id)===Number(id));
  const delPurProd = delPur ? catalog.find(c=>Number(c.id)===Number(delPur.productId)) : null;
  await req('purchases','readwrite',s=>s.delete(id));
  await removeRecordFromFirebase('purchases', id);
  await appendAuditLog('Compras', 'delete', {
    entity: 'Compras',
    action: 'excluiu registro de compra',
    target: delPurProd ? (delPurProd.name + (delPurProd.color ? ' (' + delPurProd.color + ')' : '')) : ('Compra #' + id),
    sku: delPurProd?.sku || '',
    qty: delPur ? ((delPur.qty||0) + ' un.') : ''
  });
  await refreshAll();
  toast('Compra excluída.');
}

$('purSearch').oninput=renderPurchases;
$('purFilterStatus').onchange=renderPurchases;

function renderPurchases(){
  $('bPurchases').textContent=purchases.length;
  const prevPurVal = $('purProduct').value;
  const availableForBuy = catalog.filter(p => !p.noRestock);
  $('purProduct').innerHTML=availableForBuy.length
    ? availableForBuy.map(p=>`<option value="${p.id}">[${escHtml(p.sku)}] ${escHtml(p.name)} ${p.color?'('+escHtml(p.color)+')':''}</option>`).join('')
    : '<option value="">Nenhum produto disponível para compra</option>';
  if(prevPurVal && $('purProduct').querySelector(`option[value="${prevPurVal}"]`)){
    $('purProduct').value = prevPurVal;
  }
  const curPurProd = catalog.find(p => Number(p.id) === Number($('purProduct').value));
  if(curPurProd && $('purPreviewBox') && !$('purPreviewBox').classList.contains('hidden')){
    const titleEl = $('purPreviewBox').querySelector('.cart-row strong');
    if(titleEl){
      titleEl.textContent = curPurProd.name;
    }
  }

  const q=$('purSearch').value.toLocaleLowerCase('pt-BR').trim();
  const stFilter=$('purFilterStatus').value;

  const list=purchases.filter(p=>{
    const prod=catalog.find(c=>c.id===Number(p.productId));
    const arrived=!!(p.arrivalDate && p.arrivalDate.trim()!=='');
    if(stFilter==='transit' && arrived) return false;
    if(stFilter==='arrived' && !arrived) return false;
    const wLabel = p.warrantyLabel || formatWarrantySummary(!!p.hasWarranty, p.warrantyMonths);
    const hay=[prod?.name||'',prod?.sku||'',prod?.color||'',p.tracking||'',wLabel].join(' ').toLocaleLowerCase('pt-BR');
    return hay.includes(q);
  }).sort((a,b)=>(b.created||'').localeCompare(a.created||''));

  if(!list.length){
    $('purchaseList').innerHTML='<div class="empty">Nenhuma compra encontrada neste filtro.</div>';
    return;
  }

  $('purchaseList').innerHTML='';
  list.forEach(p=>{
    const prod=catalog.find(c=>c.id===Number(p.productId));
    const arrived=!!(p.arrivalDate && p.arrivalDate.trim()!=='');
    const unitProfit=(Number(p.salePrice)||0)-(Number(p.unitCost)||0);
    const wInfo = getWarrantyRemainingInfo(p);
    const hasWarranty = wInfo.hasWarranty;
    const wLabel = wInfo.label;
    const el=document.createElement('div');
    el.className='item-card';
    el.innerHTML=`
      <div class="thumb">${prod?.photo?'<img src="'+prod.photo+'">':'Sem foto'}</div>
      <div class="item-body">
        <h3>${prod?escHtml(prod.name):'Produto removido'} ${prod?.color?'· '+escHtml(prod.color):''}</h3>
        <div class="stack-line">Quantidade comprada: <strong>${p.qty} un.</strong> · Custo unit.: <strong>${fmt(p.unitCost)}</strong> (Total: ${fmt(p.qty*p.unitCost)})</div>
        <div class="stack-line">Venda prevista: <strong>${fmt(p.salePrice)}</strong> · Lucro bruto unit.: <strong class="${unitProfit<0?'c-bad':'c-good'}">${fmt(unitProfit)}</strong></div>
        <div class="stack-line">Pedido em: <strong>${formatDateBR(p.orderDate)}</strong> · Chegada: <strong>${arrived?formatDateBR(p.arrivalDate):'Aguardando (garantia não iniciada)'}</strong></div>
        <div class="stack-line">Garantia: <strong>${escHtml(wLabel)}</strong> · <span class="${wInfo.badgeClass==='bad'?'c-bad':(wInfo.badgeClass==='warn'?'c-warn':(wInfo.badgeClass==='good'?'c-good':''))}">${escHtml(wInfo.statusText)}</span></div>
        ${p.tracking?'<div class="stack-line">Rastreio/Loja: <strong>'+escHtml(p.tracking)+'</strong></div>':''}
        <div class="pills">
          <span class="pill ${arrived?'good':'warn'}">${arrived?'Recebido no Estoque':'Em trânsito'}</span>
          <span class="pill ${hasWarranty?(wInfo.badgeClass||'cyan'):''}">${escHtml(hasWarranty ? (arrived ? wInfo.statusText : wLabel + ' · Aguarda chegada') : wLabel)}</span>
        </div>
        <div class="card-actions">
          ${!arrived?'<button type="button" class="copy-btn" onclick="markPurchaseArrived('+p.id+')">Confirmar Chegada Hoje</button>':''}
          <button type="button" class="danger-btn" onclick="deletePurchase(${p.id})">Excluir Compra</button>
        </div>
      </div>`;
    const thumbEl = el.querySelector('.thumb');
    if(thumbEl && prod?.photo){
      thumbEl.addEventListener('click', ()=>openImg(prod.photo));
    }
    $('purchaseList').append(el);
  });
}

$('stSearch').oninput=renderStock;
$('stFilter').onchange=renderStock;

function renderStock(){
  let totalUnits=0,totalCost=0,totalPotential=0;
  const rows=catalog.map(prod=>{
    const st=getProductStats(prod.id);
    totalUnits+=st.inStock;
    totalCost+=st.inStock*st.avgCost;
    totalPotential+=st.inStock*st.salePrice;
    return {prod,st};
  });

  $('bStock').textContent=totalUnits;
  $('stTotalUnits').textContent=totalUnits+' un.';
  $('stTotalCost').textContent=fmt(totalCost);
  $('stTotalPotential').textContent=fmt(totalPotential);

  const zeroItems=rows.filter(({prod,st})=>st.inStock===0 && !prod.noRestock);
  if(zeroItems.length>0 && $('stockZeroAlertBox')){
    const isExpanded=!!window._stockZeroExpanded;
    const countText=`${zeroItems.length} ${zeroItems.length===1?'produto':'produtos'}`;
    $('stockZeroAlertBox').innerHTML=`
      <div class="stock-zero-banner">
        <div class="stock-zero-head">
          <div class="stock-zero-title-wrap">
            <span class="stock-zero-title">⚠️ Alerta de Estoque ⚠️</span>
            <span class="stock-zero-count-pill">${escHtml(countText)}</span>
          </div>
          <button type="button" class="stock-zero-toggle ${isExpanded?'open':''}" aria-label="Expandir ou recolher" onclick="toggleStockZeroAlert()">
            <span class="chev">⌄</span>
          </button>
        </div>
        <div class="stock-zero-body ${isExpanded?'':'hidden'}" id="stockZeroAlertBody">
          <div class="stock-zero-chips">
            ${zeroItems.map(({prod,st})=>`
              <span class="zero-chip">
                <span>${escHtml(prod.name)}${prod.color?' ('+escHtml(prod.color)+')':''}${st.boughtTransit>0?' · <em>'+st.boughtTransit+' em trânsito</em>':''}</span>
                ${canAccessTab('purchases') ? `<button type="button" onclick="goBuyProduct(${prod.id})">+ Repor</button>` : ''}
              </span>
            `).join('')}
          </div>
        </div>
      </div>`;
  }else if($('stockZeroAlertBox')){
    $('stockZeroAlertBox').innerHTML='';
  }

  const availableCats=[...new Set(
    rows
      .filter(({st})=>st.inStock>0)
      .map(({prod})=>(prod.category||'Geral').trim())
      .filter(Boolean)
  )];
  if(!window._stockSelectedCat || (window._stockSelectedCat!=='ALL' && !availableCats.includes(window._stockSelectedCat))){
    window._stockSelectedCat='ALL';
  }
  if($('stCategoryChips')){
    const chipsHtml=[
      `<button type="button" class="cat-chip-btn ${window._stockSelectedCat==='ALL'?'active':''}" onclick="selectStockCategory('ALL')">Todas</button>`,
      ...availableCats.map(cat=>`<button type="button" class="cat-chip-btn ${window._stockSelectedCat===cat?'active':''}" onclick="selectStockCategory('${encodeURIComponent(cat)}')">${escHtml(cat)}</button>`)
    ].join('');
    $('stCategoryChips').innerHTML=chipsHtml;
  }

  const q=$('stSearch').value.toLocaleLowerCase('pt-BR').trim();
  const flt=$('stFilter').value;

  const filtered=rows.filter(({prod,st})=>{
    if(flt==='available' && st.inStock<=0) return false;
    if(flt==='sold_out' && !(st.boughtArrived>0 && st.inStock===0)) return false;
    if(flt==='transit' && st.boughtTransit<=0) return false;
    if(window._stockSelectedCat && window._stockSelectedCat!=='ALL'){
      const pCat=(prod.category||'Geral').trim();
      if(pCat!==window._stockSelectedCat) return false;
    }
    const hay=[prod.sku,prod.name,prod.color,prod.category].join(' ').toLocaleLowerCase('pt-BR');
    return hay.includes(q);
  });

  if(!filtered.length){
    $('stockList').innerHTML='<div class="empty">Nenhum produto nesta visualização de estoque.</div>';
    return;
  }

  $('stockList').innerHTML='';
  filtered.forEach(({prod,st})=>{
    const el=document.createElement('div');
    el.className='item-card';
    el.innerHTML=`
      <div class="thumb">${prod.photo?'<img src="'+prod.photo+'">':'Sem foto'}</div>
      <div class="item-body">
        <h3>${escHtml(prod.name)} ${prod.color?'· '+escHtml(prod.color):''}</h3>
        <div class="stack-line">SKU: <strong>${escHtml(prod.sku)}</strong> · Categoria: <strong>${escHtml(prod.category||'Geral')}</strong></div>
        <div class="stack-line">Custo médio: <strong>${fmt(st.avgCost)}</strong></div>
        <div class="stack-line">Preço de venda: <strong>${fmt(st.salePrice)}</strong></div>
        <div class="pills">
          <span class="pill ${st.inStock>0?'good':'bad'}">Em estoque: ${st.inStock} un.</span>
          <span class="pill">Recebidos: ${st.boughtArrived}</span>
          <span class="pill">Vendidos: ${st.soldQty}</span>
          ${prod.noRestock?'<span class="pill bad">Não repor</span>':''}
          ${st.boughtTransit>0?'<span class="pill warn">Em trânsito: '+st.boughtTransit+'</span>':''}
        </div>
        ${(st.inStock>0 && canAccessTab('sales'))?`<div class="card-actions"><button type="button" class="copy-btn" onclick="quickSellProduct(${prod.id})">Vender este item</button></div>`:''}
      </div>`;
    const thumbEl = el.querySelector('.thumb');
    if(thumbEl && prod.photo){
      thumbEl.addEventListener('click', ()=>openImg(prod.photo));
    }
    $('stockList').append(el);
  });
}

function quickSellProduct(prodId){
  if(!canAccessTab('sales')) return alert('Você não tem permissão para acessar Vendas.');
  manualReceivedEdited=false;
  activateTab('sales');
  if($('saleItemSelect').querySelector('option[value="'+String(prodId)+'"]')){
    $('saleItemSelect').value=String(prodId);
    onSaleSelectChange();
  }
  if(getFulfillment()==='delivery' && !saleCart.length){
    $('saleExtraCost').value=getStandardDeliveryCost().toFixed(2);
  }
  calcSaleSummary();
  scrollTo({top:0,behavior:'smooth'});
}

