function toggleDeliveryDesc(key, btn){
  const body = $('descBody-' + key);
  if(!body) return;
  const isHidden = body.classList.toggle('hidden');
  btn.classList.toggle('open', !isHidden);
}

function openDeliveryModal(saleId){
  if(!canAccessTab('deliveries')) return alert('Você não tem permissão para esta aba.');
  const s=sales.find(x=>x.id===saleId);
  if(!s)return;
  currentDeliverySaleId=saleId;
  $('delivModalClient').textContent='Cliente: '+s.client+' · Compra de '+formatDateBR(s.date);
  $('delivModalDateTime').value=s.deliveredAt || nowLocalDateTimeStr();
  $('delivModalNote').value=s.deliveryNote || '';
  $('deliveryModal').classList.remove('hidden');
}

function closeDeliveryModal(){
  currentDeliverySaleId=null;
  $('deliveryModal').classList.add('hidden');
}

$('confirmDeliveryBtn').onclick=async()=>{
  if(!canAccessTab('deliveries')) return alert('Você não tem permissão para esta aba.');
  if(!currentDeliverySaleId)return;
  const s=sales.find(x=>x.id===currentDeliverySaleId);
  if(!s)return;
  s.deliveryStatus='delivered';
  s.deliveredAt=$('delivModalDateTime').value || nowLocalDateTimeStr();
  s.deliveryNote=$('delivModalNote').value.trim();
  ensureRecordCloudId('sales', s);
  await req('sales','readwrite',st=>st.put(s));
  await pushRecordToFirebase('sales', s);
  await appendAuditLog('Entregas', 'deliver', {
    entity: 'Entregas',
    action: 'concluiu entrega ao cliente',
    client: s.client,
    values: `Total: ${fmt(s.receivedTotal)}`,
    items: (s.items || []).map(it => ({ name: it.name, color: it.color, sku: it.sku, qty: it.qty, unitPrice: it.unitPrice, unitCost: it.unitCost })),
    extraLines: s.deliveryNote ? ['Observação da entrega: ' + s.deliveryNote] : []
  });
  closeDeliveryModal();
  await refreshAll();
  toast('Entrega concluída! Venda atualizada automaticamente.');
};

async function revertDeliveryToPending(saleId){
  if(!canAccessTab('deliveries')) return alert('Você não tem permissão para esta aba.');
  const s=sales.find(x=>x.id===saleId);
  if(!s)return;
  if(!confirm('Voltar a entrega de "'+s.client+'" para Pendente?'))return;
  s.deliveryStatus='pending';
  s.deliveredAt='';
  ensureRecordCloudId('sales', s);
  await req('sales','readwrite',st=>st.put(s));
  await pushRecordToFirebase('sales', s);
  await appendAuditLog('Entregas', 'update', {
    entity: 'Entregas',
    action: 'retornou entrega para pendente',
    client: s.client,
    items: (s.items || []).map(it => ({ name: it.name, color: it.color, sku: it.sku, qty: it.qty, unitPrice: it.unitPrice, unitCost: it.unitCost }))
  });
  await refreshAll();
  toast('Entrega marcada como Pendente novamente.');
}

$('delivSearch').oninput=renderDeliveries;
$('delivFilter').onchange=renderDeliveries;

function renderDeliveries(){
  const activeSales=sales.filter(s=>s.status!=='cancelled');
  const pendingList=activeSales.filter(s=>s.deliveryStatus!=='delivered');
  const doneList=activeSales.filter(s=>s.deliveryStatus==='delivered');

  $('bDeliveries').textContent=pendingList.length;
  $('delivPendingCount').textContent=pendingList.length;
  $('delivDoneCount').textContent=doneList.length;

  const q=$('delivSearch').value.toLocaleLowerCase('pt-BR').trim();
  const flt=$('delivFilter').value;

  const filtered=activeSales.filter(s=>{
    const isDelivered=(s.deliveryStatus==='delivered');
    if(flt==='pending' && isDelivered) return false;
    if(flt==='delivered' && !isDelivered) return false;
    const itemNames=(s.items||[]).map(i=>i.name+' '+(i.color||'')+' '+(i.sku||'')).join(' ');
    const hay=[s.client,itemNames,s.notes||'',s.deliveryNote||''].join(' ').toLocaleLowerCase('pt-BR');
    return hay.includes(q);
  }).sort((a,b)=>{
    const aPend=a.deliveryStatus!=='delivered'?0:1;
    const bPend=b.deliveryStatus!=='delivered'?0:1;
    if(aPend!==bPend) return aPend-bPend;
    return (b.created||'').localeCompare(a.created||'');
  });

  if(!filtered.length){
    $('deliveriesList').innerHTML='<div class="empty">Nenhuma entrega encontrada neste filtro.</div>';
    return;
  }

  $('deliveriesList').innerHTML='';
  filtered.forEach(s=>{
    const isDelivered=(s.deliveryStatus==='delivered');
    const itemsList=s.items||[];
    const itemsHtml=itemsList.map((it,idx)=>{
      const prod=catalog.find(c=>Number(c.id)===Number(it.productId));
      const photo=it.photo || prod?.photo || '';
      const desc=it.notes || prod?.notes || '';
      const unitVal=Number(it.unitPrice)||0;
      const lineTotal=unitVal*(Number(it.qty)||1);
      return `
        <div class="deliv-item-row" data-deliv-idx="${idx}">
          <div class="deliv-item-thumb">${photo?'<img src="'+photo+'">':'Sem foto'}</div>
          <div>
            <div class="deliv-item-title">${it.qty}x ${escHtml(it.name)} ${it.color?'· '+escHtml(it.color):''}</div>
            ${desc ? `
              <button type="button" class="desc-toggle-btn" id="descBtn-${s.id}-${idx}" onclick="toggleDeliveryDesc('${s.id}-${idx}', this)">
                <span>Descrição</span> <span class="chev">⌄</span>
              </button>
              <div class="deliv-item-desc deliv-desc-body hidden" id="descBody-${s.id}-${idx}">${escHtml(desc)}</div>
            ` : ''}
            <div class="deliv-item-desc">
              Valor unit. de venda: <strong>${fmt(unitVal)}</strong> · Total do item: <strong>${fmt(lineTotal)}</strong>
            </div>
          </div>
        </div>`;
    }).join('');

    const card=document.createElement('div');
    card.className='delivery-card '+(isDelivered?'is-delivered':'is-pending');
    card.innerHTML=`
      <div class="deliv-header">
        <div>
          <div class="deliv-client-name">${escHtml(s.client)}</div>
          <div class="deliv-meta">
            Comprou em: <strong>${formatDateBR(s.date)}</strong> · Total do pedido: <strong>${fmt(s.receivedTotal)}</strong> (${escHtml(cleanPayLabel(s.payMethod))})
          </div>
          ${s.notes?'<div class="deliv-meta" style="margin-top:3px">Obs. da venda: <strong>'+escHtml(s.notes)+'</strong></div>':''}
        </div>
        <div>
          <span class="pill ${isDelivered?'good':'warn'}">${isDelivered?'✓ Entregue':'⏳ Entrega Pendente'}</span>
        </div>
      </div>

      <div class="sub-title" style="margin-top:0">Itens comprados pelo cliente</div>
      <div class="deliv-items-list">${itemsHtml}</div>

      ${isDelivered ? `
        <div class="deliv-note-box">
          <strong>Entregue em:</strong> ${formatDateTimeBR(s.deliveredAt)}
          ${s.deliveryNote ? '<br><strong>Observação da entrega:</strong> '+escHtml(s.deliveryNote) : ''}
        </div>
      ` : ''}

      <div class="card-actions" style="margin-top:12px">
        <button type="button" class="copy-btn" onclick="openReceiptModal(${s.id})">🧾 Ver Recibo</button>
        ${!isDelivered
          ? `<button type="button" class="copy-btn" onclick="openDeliveryModal(${s.id})">✓ Marcar como Entregue</button>`
          : `<button type="button" class="secondary" onclick="openDeliveryModal(${s.id})">Editar Data / Obs.</button>
             <button type="button" class="warn-btn" onclick="revertDeliveryToPending(${s.id})">Voltar para Pendente</button>`
        }
      </div>
    `;
    itemsList.forEach((it,idx)=>{
      const prod=catalog.find(c=>Number(c.id)===Number(it.productId));
      const photo=it.photo || prod?.photo || '';
      const rowThumb=card.querySelector(`.deliv-item-row[data-deliv-idx="${idx}"] .deliv-item-thumb`);
      if(rowThumb && photo){
        rowThumb.addEventListener('click', ()=>openImg(photo));
      }
    });
    $('deliveriesList').append(card);
  });
}

