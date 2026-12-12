function onSaleSelectChange(){
  const id=Number($('saleItemSelect').value);
  if(!id)return;
  const st=getProductStats(id);
  $('saleItemPrice').value=st.salePrice.toFixed(2);
  $('saleItemQty').value=1;
  $('saleItemQty').max=st.inStock;
}
$('saleItemSelect').onchange=onSaleSelectChange;

$('addCartItem').onclick=()=>{
  const prodId=Number($('saleItemSelect').value);
  if(!prodId) return alert('Não há produtos disponíveis em estoque para selecionar.');
  const prod=catalog.find(c=>c.id===prodId);
  const st=getProductStats(prodId);
  const qty=Math.max(1,Math.floor(v('saleItemQty')));
  const price=v('saleItemPrice');

  const alreadyInCart=saleCart.filter(x=>x.productId===prodId).reduce((a,b)=>a+b.qty,0);
  if(alreadyInCart+qty > st.inStock){
    const rest=Math.max(0, st.inStock - alreadyInCart);
    return alert('Estoque insuficiente! Você só tem '+st.inStock+' unidade(s) disponível(is) e já adicionou '+alreadyInCart+' no pedido (restam '+rest+' disponível(is)).');
  }

  const existing=saleCart.find(x=>x.productId===prodId && x.unitPrice===price);
  if(existing){
    existing.qty+=qty;
    existing.unitCost=st.avgCost;
  }else{
    saleCart.push({
      productId:prodId,
      sku:prod.sku,
      name:prod.name,
      color:prod.color||'',
      notes:prod.notes||'',
      photo:prod.photo||'',
      qty,
      unitPrice:price,
      unitCost:st.avgCost
    });
  }
  if(getFulfillment() === 'delivery'){
    $('saleExtraCost').value = getStandardDeliveryCost().toFixed(2);
  }
  renderSaleCart();
  toast('Item adicionado ao pedido!');
};

function removeCartIndex(idx){
  saleCart.splice(idx,1);
  renderSaleCart();
}

function getCartSubtotal(){
  return saleCart.reduce((acc,it)=>acc+(it.qty*it.unitPrice),0);
}

function getPreviewSubtotal(){
  if(saleCart.length > 0) return getCartSubtotal();
  const q=Math.max(0,v('saleItemQty'));
  const p=Math.max(0,v('saleItemPrice'));
  return q*p;
}

function cleanPayLabel(pm){
  return String(pm||'—').replace(/\s*\([^)]*%[^)]*\)/g,'').trim() || '—';
}

function getCardFeeRate(payMethod){
  const s = String(payMethod||'');
  const low = s.toLocaleLowerCase('pt-BR');
  const installment=low.match(/([0-9]{1,2})\s*x/);
  if(installment){
    const n=Number(installment[1]);
    const t=tapTerms(`installment:${n}`);
    return n>=3 ? (t.customerSurcharge/(100+t.customerSurcharge))*100 : t.sellerRate;
  }
  if(low.includes('débito') || low.includes('debito')) return 0.89;
  if(low.includes('à vista') || low.includes('a vista') || low.includes('1x')) return 3.09;
  return 0;
}

function getSaleCustomerTotal(base,payMethod){
  const low=String(payMethod||'').toLocaleLowerCase('pt-BR');
  const m=low.match(/([0-9]{1,2})\s*x/);
  if(m&&Number(m[1])>=3) return tapCustomerTotal(base,`installment:${m[1]}`);
  return base;
}

function renderSaleCart(){
  syncSaleCartCosts();
  if(!saleCart.length){
    $('saleCartList').innerHTML='<div class="note">Nenhum item adicionado ao pedido ainda.</div>';
  }else{
    $('saleCartList').innerHTML=saleCart.map((it,idx)=>{
      const lineTotal=it.qty*it.unitPrice;
      return `
        <div class="cart-row">
          <div class="cart-thumb">${it.photo?'<img src="'+it.photo+'">':'Foto'}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div>
              <strong>${it.qty}x ${escHtml(it.name)}</strong> ${it.color?'('+escHtml(it.color)+')':''}<br>
              <span class="note">Unit.: ${fmt(it.unitPrice)} · Subtotal: <strong>${fmt(lineTotal)}</strong></span>
            </div>
            <button type="button" class="danger-btn" style="padding:6px 10px;font-size:12px;min-height:34px" onclick="removeCartIndex(${idx})">Remover</button>
          </div>
        </div>`;
    }).join('');
    $('saleCartList').querySelectorAll('.cart-row').forEach((rowEl, idx)=>{
      const thumb = rowEl.querySelector('.cart-thumb');
      const photo = saleCart[idx]?.photo || '';
      if(thumb && photo){
        thumb.style.cursor = 'pointer';
        thumb.addEventListener('click', ()=>openImg(photo));
      }
    });
  }

  const sub=getPreviewSubtotal();
  $('saleSubtotal').value=fmt(sub);
  $('saleSubtotalHint').textContent=saleCart.length>0
    ? `Subtotal de ${saleCart.reduce((a,b)=>a+b.qty,0)} item(ns) no pedido.`
    : 'Prévia automática do item selecionado (clique em + Adicionar item para montar o pedido).';

  if(!manualReceivedEdited){
    $('saleReceivedTotal').value=sub.toFixed(2);
  }
  calcSaleSummary();
}

function calcSaleSummary(){
  const sub=getPreviewSubtotal();
  if(!manualReceivedEdited) $('saleReceivedTotal').value=getSaleCustomerTotal(sub,$('salePayMethod').value).toFixed(2);
  const received=v('saleReceivedTotal');
  const isPickup=getFulfillment()==='pickup';
  const extraCost=isPickup?0:v('saleExtraCost');
  const payMethod=$('salePayMethod').value;
  const feeRate=getCardFeeRate(payMethod);
  const feeAmount=received*(feeRate/100);
  const netBeforeCosts=received-feeAmount;
  const itemsCost=saleCart.length>0
    ? saleCart.reduce((acc,it)=>acc+(it.qty*(getProductStats(it.productId).avgCost)),0)
    : (getProductStats(Number($('saleItemSelect').value)).avgCost * Math.max(0,v('saleItemQty')));
  const netProfit=received-feeAmount-itemsCost-extraCost;

  const discountPct = (sub > 0 && netBeforeCosts < sub) ? ((sub - netBeforeCosts) / sub) * 100 : 0;
  const extraGainPct = (sub > 0 && netBeforeCosts > sub) ? ((netBeforeCosts - sub) / sub) * 100 : 0;

  let diffLabel='0,00% (Sem desconto)';
  let diffCls='';
  if(netBeforeCosts > sub + 0.009){
    diffLabel='+ '+pc(extraGainPct)+' (Acima do subtotal)';
    diffCls='c-good';
  }else if(netBeforeCosts < sub - 0.009){
    diffLabel=pc(discountPct)+' de desconto';
    diffCls='c-warn';
  }

  $('saleSummaryBox').innerHTML=`
    <div class="rows">
      <div class="row"><span>Retirada / Entrega</span><strong>${isPickup?'Com retirada':'Entrega (R$ 9,00)'}</strong></div>
      <div class="row"><span>Pagamento</span><strong>${escHtml(payMethod)}</strong></div>
      <div class="row"><span>Subtotal dos itens</span><strong>${fmt(sub)}</strong></div>
      <div class="row"><span>Valor pago pelo cliente</span><strong>${fmt(received)}</strong></div>
      <div class="row"><span>Desconto dado</span><strong class="${diffCls}">${diffLabel}</strong></div>
      ${feeRate>0?`<div class="row"><span>Taxa estimada (${escHtml(payMethod)})</span><strong class="c-warn">− ${fmt(feeAmount)}</strong></div>`:''}
      <div class="row"><span>Custo dos produtos${isPickup?'':' + entrega (R$ 9,00)'}</span><strong class="c-warn">− ${fmt(itemsCost+extraCost)}</strong></div>
      <div class="row"><span>Lucro líquido desta venda</span><strong class="${netProfit<0?'c-bad':'c-good'}">${fmt(netProfit)}</strong></div>
    </div>`;
}

$('saleItemQty').addEventListener('input',()=>{
  if(getFulfillment() === 'delivery' && !saleCart.length){
    $('saleExtraCost').value = getStandardDeliveryCost().toFixed(2);
  }
  if(!saleCart.length && !manualReceivedEdited) renderSaleCart(); else calcSaleSummary();
});
$('saleItemPrice').addEventListener('input',()=>{if(!saleCart.length && !manualReceivedEdited) renderSaleCart(); else calcSaleSummary();});
$('salePayMethod').addEventListener('change',()=>{manualReceivedEdited=false;calcSaleSummary();});
$('saleReceivedTotal').addEventListener('input',()=>{manualReceivedEdited=true;calcSaleSummary();});
$('saleExtraCost').addEventListener('input',calcSaleSummary);
document.querySelectorAll('[name=fulfillment]').forEach(el=>el.addEventListener('change',syncFulfillmentUI));

$('saveSale').onclick=async()=>{
  if(!canAccessTab('sales')) return alert('Você não tem permissão para esta aba.');
  if(!saleCart.length){
    const prodId=Number($('saleItemSelect').value);
    const prod=catalog.find(c=>c.id===prodId);
    const st=getProductStats(prodId);
    const qty=Math.max(1,Math.floor(v('saleItemQty')));
    const price=v('saleItemPrice');
    if(!prod || st.inStock<=0) return alert('Adicione pelo menos 1 item disponível do estoque ao pedido.');
    if(qty > st.inStock) return alert('Estoque insuficiente! Você só tem '+st.inStock+' unidade(s) disponível(is).');
    saleCart.push({
      productId:prodId,
      sku:prod.sku,
      name:prod.name,
      color:prod.color||'',
      notes:prod.notes||'',
      photo:prod.photo||'',
      qty,
      unitPrice:price,
      unitCost:st.avgCost
    });
    renderSaleCart();
  }
  syncSaleCartCosts();
  const client=$('saleClient').value.trim() || 'Cliente Balcão / WhatsApp';
  const date=$('saleDate').value || todayStr();
  const payMethod=$('salePayMethod').value;
  const fulfillment=getFulfillment();
  const isPickup=fulfillment==='pickup';
  const subtotal=getCartSubtotal();
  const receivedTotal=v('saleReceivedTotal');
  const extraCost=isPickup?0:v('saleExtraCost');
  const feeRate=getCardFeeRate(payMethod);
  const feeAmount=receivedTotal*(feeRate/100);
  const netBeforeCosts=receivedTotal-feeAmount;
  const itemsCost=saleCart.reduce((acc,it)=>acc+(it.qty*it.unitCost),0);
  const tip=Math.max(0,netBeforeCosts-subtotal);
  const discount=Math.max(0,subtotal-netBeforeCosts);
  const discountPct=subtotal>0 && discount>0 ? (discount/subtotal)*100 : 0;
  const netProfit=receivedTotal-feeAmount-itemsCost-extraCost;

  const saleRec = {
    client,
    date,
    payMethod,
    fulfillment,
    items:[...saleCart],
    subtotal,
    receivedTotal,
    extraCost,
    itemsCost,
    tip,
    discount,
    discountPct,
    netProfit,
    notes:$('saleNotes').value.trim(),
    status:'active',
    deliveryStatus:isPickup?'delivered':'pending',
    deliveredAt:isPickup?nowLocalDateTimeStr():'',
    deliveryNote:isPickup?'Retirado no local pelo cliente':'',
    created:new Date(getAdjustedNowMs()).toISOString()
  };
  ensureRecordCloudId('sales', saleRec);
  const addedId = await req('sales','readwrite',s=>s.add(saleRec));
  saleRec.id = addedId;
  await pushRecordToFirebase('sales', saleRec);
  await appendAuditLog('Vendas', 'create', {
    entity: 'Vendas',
    action: 'registrou venda',
    client: client,
    values: `Subtotal: ${fmt(subtotal)} · Pago: ${fmt(receivedTotal)} · Lucro líquido: ${fmt(netProfit)} · Pagamento: ${payMethod} · Modalidade: ${isPickup ? 'Retirada' : 'Entrega'}`,
    items: (saleRec.items || []).map(it => ({ name: it.name, color: it.color, sku: it.sku, qty: it.qty, unitPrice: it.unitPrice, unitCost: it.unitCost })),
    extraLines: saleRec.notes ? ['Observação: ' + saleRec.notes] : []
  });

  clearSaleForm(true);
  await refreshAll();
  toast(isPickup?'Venda registrada como Retirada!':'Venda registrada! Enviada para Entregas.');
};

function clearSaleForm(silent){
  saleCart=[];
  manualReceivedEdited=false;
  $('saleClient').value='';
  $('saleDate').value=todayStr();
  $('saleExtraCost').value='0';
  $('saleNotes').value='';
  document.querySelector('[name=fulfillment][value=delivery]').checked=true;
  syncFulfillmentUI();
  renderSaleCart();
  if(!silent) toast('Pedido limpo.');
}
$('clearSale').onclick=()=>clearSaleForm(false);

async function cancelSale(id){
  if(!canAccessTab('sales')) return alert('Você não tem permissão para esta aba.');
  const s=sales.find(x=>x.id===id);if(!s)return;
  if(!confirm('Cancelar o pedido de "'+s.client+'"? Os itens voltarão automaticamente para o estoque e o pedido sairá da aba de Entregas.')) return;
  s.status='cancelled';
  ensureRecordCloudId('sales', s);
  await req('sales','readwrite',st=>st.put(s));
  await pushRecordToFirebase('sales', s);
  await appendAuditLog('Vendas', 'delete', {
    entity: 'Vendas',
    action: 'cancelou venda e devolveu itens ao estoque',
    client: s.client,
    values: `Valor: ${fmt(s.receivedTotal)}`,
    items: (s.items || []).map(it => ({ name: it.name, color: it.color, sku: it.sku, qty: it.qty, unitPrice: it.unitPrice, unitCost: it.unitCost }))
  });
  await refreshAll();
  toast('Venda cancelada! Estoque devolvido e removida das Entregas.');
}

async function deleteSale(id){
  if(!canAccessTab('sales')) return alert('Você não tem permissão para esta aba.');
  if(!confirm('Excluir este registro de venda permanentemente?')) return;
  const delS = sales.find(x=>Number(x.id)===Number(id));
  await req('sales','readwrite',st=>st.delete(id));
  await removeRecordFromFirebase('sales', id);
  await appendAuditLog('Vendas', 'delete', {
    entity: 'Vendas',
    action: 'excluiu registro de venda',
    client: delS?.client || ('Venda #' + id),
    values: delS ? `Valor: ${fmt(delS.receivedTotal)}` : '',
    items: (delS?.items || []).map(it => ({ name: it.name, color: it.color, sku: it.sku, qty: it.qty, unitPrice: it.unitPrice, unitCost: it.unitCost }))
  });
  await refreshAll();
  toast('Registro de venda excluído.');
}

$('saleSearch').oninput=renderSales;
$('saleStatusFilter').onchange=renderSales;

function renderSales(){
  const activeSales=sales.filter(s=>s.status!=='cancelled');
  $('bSales').textContent=activeSales.length;

  const prevSaleSelVal = $('saleItemSelect').value;
  const available=catalog.map(p=>({p,st:getProductStats(p.id)})).filter(x=>x.st.inStock>0);
  $('saleItemSelect').innerHTML=available.length
    ? available.map(({p,st})=>`<option value="${p.id}">[${escHtml(p.sku)}] ${escHtml(p.name)} ${p.color?'('+escHtml(p.color)+')':''} — Disp.: ${st.inStock} un.</option>`).join('')
    : '<option value="">Nenhum item disponível em estoque</option>';
  if(prevSaleSelVal && $('saleItemSelect').querySelector(`option[value="${prevSaleSelVal}"]`)){
    $('saleItemSelect').value = prevSaleSelVal;
  }
  const curSaleProdId = Number($('saleItemSelect').value);
  if(curSaleProdId){
    const curSt = getProductStats(curSaleProdId);
    $('saleItemQty').max = curSt.inStock;
    if(Number($('saleItemQty').value) > curSt.inStock && curSt.inStock > 0){
      $('saleItemQty').value = curSt.inStock;
    }
    if(!v('saleItemPrice') && curSt.salePrice > 0){
      $('saleItemPrice').value = curSt.salePrice.toFixed(2);
    }
  }

  const q=$('saleSearch').value.toLocaleLowerCase('pt-BR').trim();
  const stF=$('saleStatusFilter').value;

  const list=sales.filter(s=>{
    const isCancelled=s.status==='cancelled';
    const isDelivered=(s.deliveryStatus==='delivered');
    if(stF==='completed' && (isCancelled || !isDelivered)) return false;
    if(stF==='pending_delivery' && (isCancelled || isDelivered)) return false;
    if(stF==='cancelled' && !isCancelled) return false;
    const itemNames=(s.items||[]).map(i=>i.name+' '+i.sku).join(' ');
    const hay=[s.client,itemNames,s.notes||''].join(' ').toLocaleLowerCase('pt-BR');
    return hay.includes(q);
  }).sort((a,b)=>(b.created||'').localeCompare(a.created||''));

  if(!list.length){
    $('salesList').innerHTML='<div class="empty">Nenhuma venda registrada neste filtro.</div>';
    return;
  }

  $('salesList').innerHTML='';
  list.forEach(s=>{
    const isCancelled=s.status==='cancelled';
    const isDelivered=(s.deliveryStatus==='delivered');
    const firstPhoto=(s.items||[]).find(i=>i.photo)?.photo||'';
    const itemsHtml=(s.items||[]).map(i=>`${i.qty}x ${escHtml(i.name)}${i.color?' ('+escHtml(i.color)+')':''} — ${fmt(i.qty*i.unitPrice)}`).join('<br>');

    let statusPill='';
    if(isCancelled){
      statusPill='<span class="pill bad">Cancelada · Estoque devolvido</span>';
    }else if(isDelivered){
      statusPill='<span class="pill good">Entregue e vendido</span>';
    }else{
      statusPill='<span class="pill warn">Status de entrega: Pendente</span>';
    }

    const el=document.createElement('div');
    el.className='item-card';
    el.innerHTML=`
      <div class="thumb">${firstPhoto?'<img src="'+firstPhoto+'">':'Pedido'}</div>
      <div class="item-body">
        <h3>${escHtml(s.client)} · <span class="note">${formatDateBR(s.date)}</span></h3>
        <div class="stack-line">${itemsHtml}</div>
        <div class="stack-line" style="margin-top:6px">Forma de pagamento: <strong>${escHtml(cleanPayLabel(s.payMethod))}</strong></div>
        <div class="stack-line">Pago pelo cliente: <strong>${fmt(s.receivedTotal)}</strong></div>
        <div class="stack-line">Lucro líquido: <strong class="${isCancelled?'muted':(s.netProfit<0?'c-bad':'c-good')}">${isCancelled?'Anulado (devolvido ao estoque)':fmt(s.netProfit)}</strong></div>
        <div class="pills">
          ${statusPill}
          ${(!isCancelled && s.tip>0)?'<span class="pill cyan">Gorjeta/Extra: +'+fmt(s.tip)+'</span>':''}
        </div>
        <div class="card-actions">
          ${!isCancelled?'<button type="button" class="copy-btn" onclick="openReceiptModal('+s.id+')">🧾 Ver Recibo</button>':''}
          ${(!isCancelled && !isDelivered && canAccessTab('deliveries'))?'<button type="button" class="copy-btn" onclick="openDeliveryModal('+s.id+')">Marcar como Entregue</button>':''}
          ${!isCancelled?'<button type="button" class="danger-btn" onclick="cancelSale('+s.id+')">Cancelar Venda</button>':''}
          <button type="button" class="danger-btn" onclick="deleteSale(${s.id})">Excluir Registro</button>
        </div>
      </div>`;
    const thumbEl = el.querySelector('.thumb');
    if(thumbEl && firstPhoto){
      thumbEl.addEventListener('click', ()=>openImg(firstPhoto));
    }
    $('salesList').append(el);
  });
}

