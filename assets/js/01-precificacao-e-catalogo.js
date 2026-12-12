function getProductStats(prodId){
  let boughtArrived=0,boughtTransit=0,costSum=0,costCount=0,latestSalePrice=0;
  purchases.forEach(p=>{
    if(Number(p.productId)!==Number(prodId)) return;
    const q=Number(p.qty)||0;
    if(p.arrivalDate && p.arrivalDate.trim()!==''){
      boughtArrived+=q;
    }else{
      boughtTransit+=q;
    }
    costSum+=(Number(p.unitCost)||0)*q;
    costCount+=q;
    if(Number(p.salePrice)>0) latestSalePrice=Number(p.salePrice);
  });

  let soldQty=0;
  sales.forEach(s=>{
    if(s.status==='cancelled') return;
    (s.items||[]).forEach(it=>{
      if(Number(it.productId)===Number(prodId)) soldQty+=(Number(it.qty)||0);
    });
  });

  const prod=catalog.find(c=>Number(c.id)===Number(prodId));
  const avgCost=costCount>0?(costSum/costCount):(prod?Number(prod.cost)||0:0);
  const salePrice=latestSalePrice || (prod?Number(prod.chosen)||0:0);
  const inStock=Math.max(0,boughtArrived-soldQty);

  return {boughtArrived,boughtTransit,soldQty,inStock,avgCost,salePrice};
}

function syncSaleCartCosts(){
  if(!Array.isArray(saleCart) || !saleCart.length) return;
  saleCart.forEach(it=>{
    const st = getProductStats(it.productId);
    it.unitCost = st.avgCost;
  });
}

const basis=()=>document.querySelector('[name=basis]:checked').value,
      pass=()=>document.querySelector('[name=pass]:checked').value;

function paymentLabel(){
  if($('customFee').value.trim()!=='') return 'Personalizada ('+pc(v('customFee'))+')';
  const opt=[...$('payment').options].find(o=>o.value===$('payment').value);
  return opt?opt.text.split(' — ')[0]:'Pagamento';
}

function calcPricing(){
  let c=v('cost'),p=v('percent'),d=v('delivery'),
      goal=c>0?Math.max(15,Math.round(c*0.20*100)/100):15,
      prod=basis()==='margin'?(p>=100?Infinity:c/(1-p/100)):c*(1+p/100),
      suggest=prod+d;

  if(!editedPrice && isFinite(suggest)) $('chosen').value=suggest.toFixed(2);
  $('suggested').textContent=isFinite(suggest)?fmt(suggest):'Percentual inválido';
  $('breakdown').textContent=isFinite(prod)?fmt(prod)+' produto + '+fmt(d)+' entrega':'Use menos de 100% na margem.';

  let chosen=v('chosen'),
      rateStr=String($('customFee').value||'').replace(',','.').trim(),
      paymentValue=$('payment').value,
      terms=tapTerms(rateStr===''?paymentValue:rateStr),
      rate=rateStr===''?terms.sellerRate:parseFloat(rateStr);

  if(!(c>=0 && isFinite(rate) && rate>=0 && rate<100 && isFinite(suggest))){
    $('kpiCustomer').textContent='—';
    $('kpiProfit').textContent='—';
    $('kpiMargin').textContent='—';
    return null;
  }

  const customerPays=pass()==='yes' || (rateStr===''&&terms.kind==='installment'&&terms.count>=3);
  const grossUpFactor=customerPays && rateStr==='' ? (terms.kind==='installment' ? (1+terms.customerSurcharge/100) : (1/(1-rate/100))) : (customerPays?1:1/(1-rate/100));
  const breakEven=customerPays?(c+d):((c+d)/(1-rate/100));
  const minWithGoal=customerPays?(c+d+goal):((c+d+goal)/(1-rate/100));
  $('breakEvenOut').textContent=fmt(minWithGoal);
  $('minGoalOut').textContent='Preço escolhido: '+fmt(chosen)+' · Empate (zero prejuízo): '+fmt(breakEven)+' · Meta mínima de lucro: '+fmt(goal);

  if(!(chosen>0)){
    $('kpiCustomer').textContent='R$ 0,00';
    $('kpiProfit').textContent='R$ 0,00';
    $('kpiMargin').textContent='0,00%';
    $('rowsDetail').innerHTML='<div class="note">Digite um preço de venda escolhido acima de R$ 0,00 para ver o detalhamento.</div>';
    $('compareBody').innerHTML='';
    return null;
  }

  let customer=customerPays?chosen*grossUpFactor:chosen,
      fee=customerPays?customer-chosen:chosen*rate/100,
      received=customer-fee,
      profit=received-c-d,
      pick=received-c,
      margin=profit/chosen*100;

  $('kpiCustomer').textContent=fmt(customer);
  $('kpiProfit').textContent=fmt(profit);
  $('kpiMargin').textContent=pc(margin);

  $('stBarPrice').textContent=fmt(customer);
  $('stBarProfit').textContent=fmt(profit);
  $('stBarProfit').className=profit<0?'c-bad':profit<goal?'c-warn':'c-good';
  $('stBarMargin').textContent=pc(margin);

  const pBox=$('kpiProfitBox'),mBox=$('kpiMarginBox');
  pBox.className='kpi '+(profit<0?'bad':profit<goal?'warn':'good');
  mBox.className='kpi '+(margin<0?'bad':margin<12?'warn':'good');

  if(profit<0){
    $('marginAlert').innerHTML='<div class="alert-box alert-bad">Prejuízo de '+fmt(Math.abs(profit))+'! O preço mínimo para empatar é '+fmt(breakEven)+'.</div>';
  }else if(profit<goal){
    $('marginAlert').innerHTML='<div class="alert-box alert-warn">Lucro baixo para este custo (mínimo recomendado: '+fmt(goal)+'). Para ter margem saudável, cobre '+fmt(minWithGoal)+'.</div>';
  }else{
    $('marginAlert').innerHTML='';
  }

  $('rowsDetail').innerHTML=[
    ['Produto (sem entrega)',fmt(chosen-d),''],
    ['Entrega incorporada',fmt(d),''],
    ['Taxa ('+paymentLabel()+')','− '+fmt(fee)+' ('+pc(rate)+')','c-warn'],
    ['Você recebe líquido',fmt(received),''],
    ['Custo de compra','− '+fmt(c),'c-warn'],
    ['Lucro líquido (com entrega)',fmt(profit),profit<0?'c-bad':'c-good'],
    ['Lucro líquido (retirada no local)',fmt(pick),pick<0?'c-bad':'c-good']
  ].map(x=>'<div class="row"><span>'+x[0]+'</span><strong class="'+x[2]+'">'+x[1]+'</strong></div>').join('');

  const modes=[{name:'Pix',value:'0'},{name:'Débito',value:'.89'},{name:'Crédito à vista',value:'3.09'},...Array.from({length:17},(_,i)=>({name:`Crédito ${i+2}x`,value:`installment:${i+2}`}))];
  $('compareBody').innerHTML=modes.map(m=>{
    const mt=tapTerms(m.value);
    const modeCustomerPays=pass()==='yes' || (mt.kind==='installment'&&mt.count>=3);
    const cust=modeCustomerPays?tapCustomerTotal(chosen,m.value):chosen;
    const f=modeCustomerPays?cust-chosen:chosen*mt.sellerRate/100;
    const prof=(cust-f)-c-d;
    const cls=prof<0?'c-bad':prof<goal?'c-warn':'c-good';
    return '<tr><td>'+m.name+(customerPays&&mt.kind==='installment'&&mt.count>=3?' (acréscimo cliente)':'')+'</td><td>'+fmt(cust)+'</td><td class="c-warn">'+fmt(f)+'</td><td class="'+cls+'"><strong>'+fmt(prof)+'</strong></td></tr>';
  }).join('');

  const offer=v('counterOffer');
  if(offer>0){
    const oCust=customerPays?offer*grossUpFactor:offer;
    const oFee=customerPays?oCust-offer:offer*rate/100;
    const oProf=(oCust-oFee)-c-d;
    const cls=oProf<0?'c-bad':oProf<goal?'c-warn':'c-good';
    $('counterResult').innerHTML='Com oferta de <strong>'+fmt(offer)+'</strong>: você recebe '+fmt(oCust-oFee)+' e seu lucro líquido fica <strong class="'+cls+'">'+fmt(oProf)+'</strong>.';
  }else{
    $('counterResult').textContent='Digite uma oferta ao lado para ver quanto sobra de lucro na hora.';
  }

  return {c,p,d,goal,chosen,rate,fee,customer,received,profit,margin,pick,breakEven};
}

function showPhoto(data){
  photoData=data||'';
  $('preview').innerHTML=data?'<img src="'+data+'" alt="Foto">':'Prévia da foto · proporção 4:3';
  const adjBtn = $('pPhotoAdjustBtn');
  if(adjBtn) adjBtn.classList.toggle('hidden', !data);
}

$('pPhotoSelectBtn').onclick = () => {
  $('pPhoto').value = '';
  $('pPhoto').click();
};

$('pPhoto').onchange=e=>{
  let f=e.target.files[0];if(!f)return;
  let rd=new FileReader();
  rd.onload=()=>{
    openCropModalWithSrc(rd.result, {
      mode: 'catalog',
      title: 'Ajustar Foto do Produto',
      label: 'Arraste a foto e use o zoom para enquadrar no recorte (4:3).'
    });
  };
  rd.readAsDataURL(f);
};

function reopenCatalogCropFromCurrent(){
  if(!photoData) return;
  openCropModalWithSrc(photoData, {
    mode: 'catalog',
    title: 'Ajustar Foto do Produto',
    label: 'Arraste a foto e use o zoom para enquadrar no recorte (4:3).'
  });
}

function clearProductForm(silent){
  editProdId=null;editedPrice=false;
  $('pSku').value='';$('pName').value='';$('pColor').value='';
  if($('pPackaging')) $('pPackaging').value='';
  $('pSupplier').value='';
  syncCategorySelectOptions('Teclados');$('pNotes').value='';
  $('cost').value=100;$('percent').value=60;$('delivery').value=9;
  $('customFee').value='';$('payment').value='installment:2';
  $('chosen').value=169;$('counterOffer').value='';$('pPhoto').value='';
  showPhoto('');
  document.querySelector('[name=basis][value=markup]').checked=true;
  document.querySelector('[name=pass][value=no]').checked=true;
  $('editBanner').classList.add('hidden');
  $('saveProduct').textContent='Salvar no Catálogo';
  calcPricing();
  if(!silent) toast('Formulário limpo.');
}

$('saveProduct').onclick=async()=>{
  if(!canAccessTab('calc')) return alert('Você não tem permissão para esta aba.');
  const r=calcPricing();
  if(!r) return alert('Confira os valores de custo e preço antes de salvar.');
  const name=$('pName').value.trim();
  if(!name) return alert('Informe o nome do produto.');
  const existingProd = editProdId ? catalog.find(z=>Number(z.id)===Number(editProdId)) : null;
  const sku=$('pSku').value.trim().toUpperCase() || ('SKU-'+Date.now().toString().slice(-4));
  const packaging = $('pPackaging') ? $('pPackaging').value.trim() : '';
  const item={
    sku,
    name,
    color:$('pColor').value.trim(),
    packaging,
    category:$('pCategory').value.trim()||'Geral',
    supplier:$('pSupplier').value.trim(),
    notes:$('pNotes').value.trim(),
    photo:photoData,
    noRestock: existingProd ? !!existingProd.noRestock : false,
    noRestockReason: existingProd ? (existingProd.noRestockReason || '') : '',
    cost:r.c,
    percent:r.p,
    basis:basis(),
    delivery:r.d,
    minProfitGoal:r.goal,
    customFee:$('customFee').value,
    payment:$('payment').value,
    pass:pass(),
    chosen:r.chosen,
    profit:r.profit,
    updated:new Date(getAdjustedNowMs()).toISOString()
  };
  if(editProdId) item.id=editProdId;
  ensureRecordCloudId('catalog', item);
  const savedId = await req('catalog','readwrite',s=>s.put(item));
  item.id = item.id || savedId;
  await pushRecordToFirebase('catalog', item);
  await appendAuditLog('Catálogo', editProdId ? 'update' : 'create', {
    entity: 'Catálogo',
    action: editProdId ? 'editou produto' : 'cadastrou produto',
    target: item.name + (item.color ? ' (' + item.color + ')' : '') + (item.packaging ? ' · ' + item.packaging : ''),
    sku: item.sku,
    values: `Custo: ${fmt(item.cost)} · Venda: ${fmt(item.chosen)} · Lucro est.: ${fmt(item.profit)} · Categoria: ${item.category}${item.packaging ? ' · Embalagem: ' + item.packaging : ''}`
  });
  clearProductForm(true);
  await refreshAll();
  toast('Produto salvo no catálogo!');
};

function loadProduct(id,asDuplicate=false){
  const x=catalog.find(z=>z.id===id);if(!x)return;
  editProdId=asDuplicate?null:id;
  $('pSku').value=asDuplicate?(x.sku+'-COPY'):x.sku;
  $('pName').value=asDuplicate?(x.name+' (Cópia)'):x.name;
  $('pColor').value=x.color||'';
  if($('pPackaging')) $('pPackaging').value=x.packaging||'';
  syncCategorySelectOptions(x.category||'Teclados');
  $('pSupplier').value=x.supplier||'';
  $('pNotes').value=x.notes||'';
  $('cost').value=x.cost;
  $('percent').value=x.percent;
  $('delivery').value=x.delivery;
  $('customFee').value=x.customFee||'';
  $('payment').value=x.payment;
  $('chosen').value=x.chosen;
  editedPrice=true;
  document.querySelector('[name=basis][value="'+(x.basis||'markup')+'"]').checked=true;
  document.querySelector('[name=pass][value="'+(x.pass||'no')+'"]').checked=true;
  showPhoto(x.photo);
  if(!asDuplicate){
    $('editLabel').textContent='Editando: '+x.name;
    $('editBanner').classList.remove('hidden');
    $('saveProduct').textContent='Atualizar Produto';
  }else{
    $('editBanner').classList.add('hidden');
    $('saveProduct').textContent='Salvar Cópia no Catálogo';
    toast('Produto duplicado! Ajuste a cor/SKU e salve.');
  }
  calcPricing();
  scrollTo({top:0,behavior:'smooth'});
}

function deleteProdById(id){
  const item=catalog.find(z=>Number(z.id)===Number(id));
  deleteProduct(id, item ? item.name : 'Produto');
}
async function deleteProduct(id,name){
  if(!canAccessTab('calc')) return alert('Você não tem permissão para esta aba.');
  const hasPur=purchases.some(p=>Number(p.productId)===Number(id));
  const hasSale=sales.some(s=>(s.items||[]).some(i=>Number(i.productId)===Number(id)));
  const warnTxt=(hasPur||hasSale)?'\nAtenção: este produto já possui histórico de compras ou vendas registrado.':'';
  if(!confirm('Excluir "'+name+'" do catálogo?'+warnTxt)) return;
  const delItem = catalog.find(z=>Number(z.id)===Number(id));
  await req('catalog','readwrite',s=>s.delete(id));
  await removeRecordFromFirebase('catalog', id);
  await appendAuditLog('Catálogo', 'delete', {
    entity: 'Catálogo',
    action: 'excluiu produto',
    target: delItem ? (delItem.name + (delItem.color ? ' (' + delItem.color + ')' : '')) : name,
    sku: delItem?.sku || ''
  });
  if(editProdId===id) clearProductForm(true);
  await refreshAll();
  toast('Produto removido do catálogo.');
}

function openNoRestockModal(prodId){
  if(!canAccessTab('calc')) return alert('Você não tem permissão para esta aba.');
  const prod = catalog.find(c=>Number(c.id)===Number(prodId));
  if(!prod) return;
  noRestockModalProdId = Number(prodId);
  $('noRestockModalTitle').textContent = prod.noRestock ? 'Editar Motivo de Não Repor' : 'Marcar como Não Repor';
  $('noRestockModalProduct').textContent = `Produto: ${prod.name}${prod.color ? ' · ' + prod.color : ''} [${prod.sku}]`;
  $('noRestockReasonInput').value = prod.noRestockReason || '';
  $('noRestockModal').classList.remove('hidden');
  setTimeout(()=>$('noRestockReasonInput').focus(), 40);
}

function closeNoRestockModal(){
  noRestockModalProdId = null;
  $('noRestockModal').classList.add('hidden');
}

async function confirmNoRestockReason(){
  if(!noRestockModalProdId || !canAccessTab('calc')) return;
  const prod = catalog.find(c=>Number(c.id)===Number(noRestockModalProdId));
  if(!prod) return;
  const reason = String($('noRestockReasonInput').value || '').trim();
  if(!reason){
    return alert('Escreva o motivo pelo qual você não quer mais repor este produto.');
  }
  const wasAlreadyNoRestock = !!prod.noRestock;
  prod.noRestock = true;
  prod.noRestockReason = reason;
  prod.updated = new Date(getAdjustedNowMs()).toISOString();
  ensureRecordCloudId('catalog', prod);
  await req('catalog','readwrite',s=>s.put(prod));
  await pushRecordToFirebase('catalog', prod);
  await appendAuditLog('Catálogo', 'update', {
    entity: 'Catálogo',
    action: wasAlreadyNoRestock ? 'atualizou motivo de não reposição' : 'marcou produto como não repor',
    target: prod.name + (prod.color ? ' (' + prod.color + ')' : ''),
    sku: prod.sku,
    extraLines: ['Motivo de não reposição: ' + reason]
  });
  closeNoRestockModal();
  await refreshAll();
  toast('Produto marcado como Não Repor!');
}

async function reenableRestock(prodId){
  if(!canAccessTab('calc')) return alert('Você não tem permissão para esta aba.');
  const prod = catalog.find(c=>Number(c.id)===Number(prodId));
  if(!prod) return;
  if(!confirm(`Permitir novamente futuras reposições de "${prod.name}"?`)) return;
  prod.noRestock = false;
  prod.noRestockReason = '';
  prod.updated = new Date(getAdjustedNowMs()).toISOString();
  ensureRecordCloudId('catalog', prod);
  await req('catalog','readwrite',s=>s.put(prod));
  await pushRecordToFirebase('catalog', prod);
  await appendAuditLog('Catálogo', 'update', {
    entity: 'Catálogo',
    action: 'reabriu reposição do produto',
    target: prod.name + (prod.color ? ' (' + prod.color + ')' : ''),
    sku: prod.sku
  });
  await refreshAll();
  toast('Reposição liberada novamente para este produto.');
}

$('copySummary').onclick=async()=>{
  const r=calcPricing();if(!r)return;
  const packVal = $('pPackaging') ? $('pPackaging').value.trim() : '';
  const title=($('pName').value.trim()||'Produto')+($('pColor').value.trim()?' ('+$('pColor').value.trim()+')':'')+(packVal?' · '+packVal:'');
  const txt=[
    '📦 *'+title+'*',
    '💰 Preço: '+fmt(r.customer)+' ('+paymentLabel()+')',
    '🚚 Entrega inclusa: '+fmt(r.d),
    '✅ Lucro líquido: '+fmt(r.profit)+' ('+pc(r.margin)+')'
  ].join('\n');
  await copyTextSafe(txt,'Resumo copiado!');
};

$('chosen').oninput=()=>{editedPrice=true;calcPricing()};
['cost','percent','delivery','customFee','payment','counterOffer'].forEach(id=>{
  $(id).addEventListener('input',calcPricing);
});
document.querySelectorAll('[name=basis],[name=pass]').forEach(e=>e.addEventListener('change',calcPricing));
$('newProduct').onclick=()=>clearProductForm(false);
$('cancelEdit').onclick=()=>clearProductForm(false);
$('catSearch').oninput=renderCatalog;
$('catFilter').onchange=renderCatalog;

function renderCatalog(){
  $('catCount').textContent=catalog.length;
  const cats=[...new Set(catalog.map(x=>x.category).filter(Boolean))];
  const curCat=$('catFilter').value;
  $('catFilter').innerHTML='<option value="">Todas as categorias</option>'+cats.map(c=>'<option value="'+escHtml(c)+'"'+(c===curCat?' selected':'')+'>'+escHtml(c)+'</option>').join('');

  const q=$('catSearch').value.toLocaleLowerCase('pt-BR').trim();
  const list=catalog.filter(x=>{
    const matchCat=!curCat || x.category===curCat;
    const hay=[x.sku,x.name,x.color,x.packaging||'',x.category,x.supplier].join(' ').toLocaleLowerCase('pt-BR');
    return matchCat && hay.includes(q);
  }).sort((a,b)=>(b.updated||'').localeCompare(a.updated||''));

  if(!list.length){
    $('catalogList').innerHTML='<div class="empty">Nenhum produto encontrado no catálogo.</div>';
    return;
  }

  $('catalogList').innerHTML='';
  list.forEach(x=>{
    const st=getProductStats(x.id);
    const isNoRestock = !!x.noRestock;
    const el=document.createElement('div');
    el.className='item-card';
    el.innerHTML=`
      <div class="thumb">${x.photo?'<img src="'+x.photo+'">':'Sem foto'}</div>
      <div class="item-body">
        <h3>${escHtml(x.name)} ${x.color?'· '+escHtml(x.color):''}</h3>
        <div class="stack-line">Código/SKU: <strong>${escHtml(x.sku)}</strong> · Categoria: <strong>${escHtml(x.category||'Geral')}</strong>${x.packaging?' · Embalagem: <strong>'+escHtml(x.packaging)+'</strong>':''}</div>
        <div class="stack-line">Custo base: <strong>${fmt(x.cost)}</strong></div>
        <div class="stack-line">Preço de venda: <strong>${fmt(x.chosen)}</strong></div>
        <div class="pills">
          <span class="pill ${(x.profit||0)<0?'bad':'good'}">Lucro est.: ${fmt(x.profit||0)}</span>
          ${x.packaging?`<span class="pill ${x.packaging==='Com caixa'?'cyan':''}">${escHtml(x.packaging)}</span>`:''}
          ${isNoRestock
            ? `<span class="pill bad">Não repor</span>${st.inStock>0?`<span class="pill">Em estoque: ${st.inStock} un.</span>`:''}`
            : `<span class="pill ${st.inStock>0?'good':'bad'}">${st.inStock>0?'Em estoque: '+st.inStock+' un.':'Sem estoque (0 un.) · Repor'}</span>`
          }
          ${st.boughtTransit>0?'<span class="pill warn">Em trânsito: '+st.boughtTransit+' un.</span>':''}
        </div>
        ${x.notes ? `
          <button type="button" class="desc-toggle-btn" id="catDescBtn-${x.id}" onclick="toggleDeliveryDesc('cat-${x.id}', this)">
            <span>Descrição salva</span> <span class="chev">⌄</span>
          </button>
          <div class="deliv-item-desc deliv-desc-body hidden" id="descBody-cat-${x.id}">${escHtml(x.notes)}</div>
        ` : ''}
        ${isNoRestock ? `
          <button type="button" class="desc-toggle-btn" id="noRestockDescBtn-${x.id}" onclick="toggleDeliveryDesc('norest-${x.id}', this)">
            <span>Motivo de não reposição</span> <span class="chev">⌄</span>
          </button>
          <div class="no-restock-box hidden" id="descBody-norest-${x.id}">${escHtml(x.noRestockReason || 'Sem motivo detalhado.')}</div>
        ` : ''}
        <div class="card-actions">
          ${isNoRestock
            ? `<button type="button" class="warn-btn" onclick="openNoRestockModal(${x.id})">Editar não repor</button>
               <button type="button" class="secondary" onclick="reenableRestock(${x.id})">Voltar a repor</button>`
            : `<button type="button" class="warn-btn" onclick="openNoRestockModal(${x.id})">Não repor</button>`
          }
          ${x.notes ? `<button type="button" class="copy-btn" onclick="copyTextSafe(decodeURIComponent('${encodeURIComponent(x.notes)}'),'Descrição copiada!')">Copiar descrição</button>` : ''}
          <button type="button" class="secondary" onclick="loadProduct(${x.id},false)">Editar</button>
          <button type="button" class="secondary" onclick="loadProduct(${x.id},true)">Duplicar</button>
          ${(!isNoRestock && canAccessTab('purchases')) ? `<button type="button" class="copy-btn" onclick="goBuyProduct(${x.id})">+ Comprar</button>` : ''}
          <button type="button" class="danger-btn" onclick="deleteProdById(${x.id})">Excluir</button>
        </div>
      </div>`;
    const thumbEl = el.querySelector('.thumb');
    if(thumbEl && x.photo){
      thumbEl.addEventListener('click', ()=>openImg(x.photo));
    }
    $('catalogList').append(el);
  });
}

function goBuyProduct(prodId){
  if(!canAccessTab('purchases')) return alert('Você não tem permissão para acessar Compras.');
  const prod = catalog.find(c=>Number(c.id)===Number(prodId));
  if(prod && prod.noRestock){
    return alert('Este produto está marcado como "Não repor" no catálogo.');
  }
  activateTab('purchases');
  if($('purProduct').querySelector(`option[value="${String(prodId)}"]`)){
    $('purProduct').value=String(prodId);
  }
  onPurchaseProductChange();
  scrollTo({top:0,behavior:'smooth'});
}

function toggleStockZeroAlert(){
  window._stockZeroExpanded = !window._stockZeroExpanded;
  renderStock();
}

function selectStockCategory(encodedCat){
  window._stockSelectedCat = encodedCat==='ALL' ? 'ALL' : decodeURIComponent(encodedCat);
  renderStock();
}

