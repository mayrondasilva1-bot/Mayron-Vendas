const MONTH_NAMES={'01':'Janeiro','02':'Fevereiro','03':'Março','04':'Abril','05':'Maio','06':'Junho','07':'Julho','08':'Agosto','09':'Setembro','10':'Outubro','11':'Novembro','12':'Dezembro'};

function getYearMonth(dateStr, fallbackIso){
  const src=(dateStr && String(dateStr).trim()) || (fallbackIso && String(fallbackIso).slice(0,10)) || '';
  const m=src.match(/^(\d{4})-(\d{2})/);
  if(m) return {year:m[1],month:m[2]};
  return {year:'',month:''};
}

function populateDashboardFilters(){
  const yearSel=$('dashYearFilter');
  const monthSel=$('dashMonthFilter');
  if(!yearSel || !monthSel) return;
  const yearsSet=new Set([String(new Date().getFullYear())]);
  sales.forEach(s=>{
    const ym=getYearMonth(s.date,s.created);
    if(ym.year) yearsSet.add(ym.year);
  });
  purchases.forEach(p=>{
    const d=p.arrivalDate || p.orderDate;
    const ym=getYearMonth(d,p.created);
    if(ym.year) yearsSet.add(ym.year);
  });
  const sortedYears=[...yearsSet].sort((a,b)=>b.localeCompare(a));
  const prevYear=yearSel.value || 'all';
  yearSel.innerHTML='<option value="all">Todos os anos</option>'+sortedYears.map(y=>`<option value="${y}">${y}</option>`).join('');
  if([...yearSel.options].some(o=>o.value===prevYear)) yearSel.value=prevYear;
}

function matchesPeriod(dateStr, fallbackIso, yearVal, monthVal){
  if(yearVal==='all' && monthVal==='all') return true;
  const ym=getYearMonth(dateStr,fallbackIso);
  if(yearVal!=='all' && ym.year!==yearVal) return false;
  if(monthVal!=='all' && ym.month!==monthVal) return false;
  return true;
}

function renderDashboard(){
  populateDashboardFilters();
  const yearVal=$('dashYearFilter')?.value || 'all';
  const monthVal=$('dashMonthFilter')?.value || 'all';

  if($('dashPeriodHint')){
    if(yearVal==='all' && monthVal==='all'){
      $('dashPeriodHint').textContent='Exibindo todo o histórico de vendas e compras.';
    }else if(yearVal!=='all' && monthVal==='all'){
      $('dashPeriodHint').textContent='Exibindo dados do ano de '+yearVal+' (todos os meses).';
    }else if(yearVal==='all' && monthVal!=='all'){
      $('dashPeriodHint').textContent='Exibindo dados de '+MONTH_NAMES[monthVal]+' (todos os anos).';
    }else{
      $('dashPeriodHint').textContent='Exibindo dados de '+MONTH_NAMES[monthVal]+' de '+yearVal+'.';
    }
  }

  const active=sales.filter(s=>s.status!=='cancelled' && matchesPeriod(s.date,s.created,yearVal,monthVal));
  const periodPurchases=purchases.filter(p=>matchesPeriod(p.arrivalDate || p.orderDate,p.created,yearVal,monthVal));
  const rev=active.reduce((a,b)=>a+(Number(b.receivedTotal)||0),0);
  const prof=active.reduce((a,b)=>a+(Number(b.netProfit)||0),0);
  const tips=active.reduce((a,b)=>a+(Number(b.tip)||0),0);
  const invested=periodPurchases.reduce((a,b)=>a+((Number(b.qty)||0)*(Number(b.unitCost)||0)),0);
  const ticket=active.length?(rev/active.length):0;
  const margin=rev>0?(prof/rev*100):0;

  $('dashRevenue').textContent=fmt(rev);
  $('dashProfit').textContent=fmt(prof);
  $('dashTips').textContent=fmt(tips);
  $('dashInvested').textContent=fmt(invested);
  $('dashTicket').textContent=fmt(ticket);
  $('dashMargin').textContent=pc(margin);

  const seenSaleKeys = new Set();
  const dedupActive = active.filter(s=>{
    const k = s.cloudId ? ('cid:' + s.cloudId) : ('id:' + s.id);
    if(seenSaleKeys.has(k)) return false;
    seenSaleKeys.add(k);
    return true;
  });

  const map={};
  dedupActive.forEach(s=>{
    const items=s.items||[];
    const isDeliveryOrder = s.fulfillment === 'delivery' || (s.fulfillment !== 'pickup' && (Number(s.extraCost)||0) > 0);
    const saleExtraCost = Number(s.extraCost)||0;
    const feeRate = getCardFeeRate(s.payMethod);
    const totalReceived = Number(s.receivedTotal)||0;
    const totalSubtotal = items.reduce((sum, x)=>sum+((Number(x.qty)||1)*(Number(x.unitPrice)||0)), 0) || totalReceived || 1;

    const totalOrderDeliveryCost = isDeliveryOrder
      ? (saleExtraCost > 0 ? Math.min(9, saleExtraCost) : 9)
      : 0;

    items.forEach(it=>{
      const prodObj = catalog.find(c => Number(c.id) === Number(it.productId));
      const baseName = (prodObj?.name || it.name || 'Produto').trim();
      const baseColor = (prodObj?.color || it.color || '').trim();
      const key = (baseName + (baseColor ? ' (' + baseColor + ')' : '')).toLocaleLowerCase('pt-BR');
      const displayKey = baseName + (baseColor ? ' (' + baseColor + ')' : '');
      const q=Number(it.qty)||1;
      const itemRev=q*(Number(it.unitPrice)||0);
      const itemCost=q*(Number(it.unitCost) || (prodObj ? Number(prodObj.cost)||0 : 0));
      const shareRatio = itemRev / totalSubtotal;
      const itemReceived = totalReceived > 0 ? totalReceived * shareRatio : itemRev;
      const itemFee = itemReceived * (feeRate / 100);
      const deliveryDiscount = totalOrderDeliveryCost * shareRatio;
      const netItemProfit = itemReceived - itemFee - itemCost - deliveryDiscount;
      if(!map[key]) map[key]={label:displayKey,qty:0,profit:0};
      map[key].qty+=q;
      map[key].profit+=netItemProfit;
    });
  });

  const sorted=Object.entries(map).sort((a,b)=>b[1].profit-a[1].profit);
  if(!sorted.length){
    $('topProductsChart').innerHTML='<div class="empty">Conclua vendas para visualizar o ranking de lucro por produto.</div>';
  }else{
    const maxP=Math.max(1,...sorted.map(x=>x[1].profit));
    $('topProductsChart').innerHTML=sorted.map(([_,val])=>{
      const name = val.label;
      const pct=Math.max(4,Math.round((val.profit/maxP)*100));
      return `
        <div class="bar-row">
          <div class="bar-head">
            <span><strong>${escHtml(name)}</strong> (${val.qty} un. vendidas)</span>
            <strong class="${val.profit<0?'c-bad':'c-good'}">${fmt(val.profit)}</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    }).join('');
  }

  if(!active.length){
    $('paymentChart').innerHTML='<div class="empty">Sem vendas ativas no período.</div>';
    $('profitCompositionChart').innerHTML='<div class="empty">Sem vendas ativas no período.</div>';
    $('salesTimelineChart').innerHTML='<div class="empty">Sem vendas ativas no período.</div>';
    return;
  }

  const payMap={};
  active.forEach(s=>{
    const pm=s.payMethod || 'Outros';
    payMap[pm]=(payMap[pm]||0)+(Number(s.receivedTotal)||0);
  });
  const payEntries=Object.entries(payMap).sort((a,b)=>b[1]-a[1]);
  const palette=['#6366f1','#10b981','#22d3ee','#f59e0b','#f43f5e','#a855f7'];
  const totalPay=Math.max(1,payEntries.reduce((a,b)=>a+b[1],0));
  let accDeg=0;
  const stops=payEntries.map(([_,val],idx)=>{
    const deg=(val/totalPay)*360;
    const col=palette[idx%palette.length];
    const start=accDeg.toFixed(1);
    accDeg+=deg;
    return `${col} ${start}deg ${accDeg.toFixed(1)}deg`;
  });
  $('paymentChart').innerHTML=`
    <div class="donut-wrap">
      <div class="donut-ring" style="background:conic-gradient(${stops.join(', ')})">
        <div class="donut-hole">${payEntries.length}<br><span style="font-size:9.5px;color:var(--muted);font-weight:600">meios</span></div>
      </div>
      <div class="legend-list">
        ${payEntries.map(([pm,val],idx)=>{
          const col=palette[idx%palette.length];
          const share=((val/totalPay)*100).toFixed(1).replace('.',',')+'%';
          return `<div class="legend-item">
            <span class="legend-left"><span class="legend-dot" style="background:${col}"></span><span>${escHtml(pm)}</span></span>
            <strong>${fmt(val)} <span class="note">(${share})</span></strong>
          </div>`;
        }).join('')}
      </div>
    </div>`;

  const costsAndFees=Math.max(0,rev-prof);
  const profShare=rev>0?Math.min(100,Math.max(0,(prof/rev)*100)):0;
  const costShare=rev>0?Math.min(100,Math.max(0,(costsAndFees/rev)*100)):0;
  $('profitCompositionChart').innerHTML=`
    <div class="bar-row">
      <div class="bar-head"><span><strong>Lucro Líquido</strong></span><strong class="${prof<0?'c-bad':'c-good'}">${fmt(prof)} (${pc(profShare)})</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(3,Math.round(profShare))}%"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-head"><span><strong>Custos, Entregas e Taxas</strong></span><strong class="c-warn">${fmt(costsAndFees)} (${pc(costShare)})</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(3,Math.round(costShare))}%;background:linear-gradient(90deg,#f59e0b,#f43f5e)"></div></div>
    </div>`;

  const dateMap={};
  active.forEach(s=>{
    const d=(s.date && String(s.date).trim()) || (s.created && String(s.created).slice(0,10)) || 'Sem data';
    dateMap[d]=(dateMap[d]||0)+(Number(s.receivedTotal)||0);
  });
  const dateEntries=Object.entries(dateMap).sort((a,b)=>a[0].localeCompare(b[0])).slice(-6);
  const maxDateVal=Math.max(1,...dateEntries.map(x=>x[1]));
  $('salesTimelineChart').innerHTML=dateEntries.map(([d,val])=>{
    const pct=Math.max(5,Math.round((val/maxDateVal)*100));
    return `
      <div class="bar-row">
        <div class="bar-head"><span><strong>${formatDateBR(d)}</strong></span><strong class="c-cyan">${fmt(val)}</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:linear-gradient(90deg,#22d3ee,#6366f1)"></div></div>
      </div>`;
  }).join('');
}

$('exportAll').onclick=async()=>{
  if(!canAccessTab('dashboard')) return alert('Você não tem permissão para esta aba.');
  const payload={
    version:7,
    exportedAt:new Date(getAdjustedNowMs()).toISOString(),
    catalog,
    purchases,
    sales
  };
  const blob=new Blob([JSON.stringify(payload)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='backup_completo_mayron_vendas.json';
  a.click();
  URL.revokeObjectURL(a.href);
  const now=formatManausDateTime(getAdjustedNowMs());
  localStorage.setItem('mayron_erp_backup',now);
  $('backupInfo').textContent='Último backup exportado em: '+now;
  await appendAuditLog('Painel & Backup','update','Exportou o arquivo de backup completo (JSON) do sistema.',`Operador: ${getCurrentActor()}`);
  toast('Backup completo exportado!');
};

$('importAllBtn').onclick=()=>{
  if(!canAccessTab('dashboard')) return alert('Você não tem permissão para esta aba.');
  $('importAllFile').click();
};
$('importAllFile').onchange=async e=>{
  try{
    const data=JSON.parse(await e.target.files[0].text());
    if(Array.isArray(data)){
      for(const x of data){
        const rec = {
          sku:'IMP-'+Math.floor(Math.random()*9000+1000),
          name:x.name||'Produto',
          color:'',
          packaging:x.packaging||'',
          category:'Importados',
          supplier:x.supplier||'',
          notes:x.notes||'',
          photo:x.photo||'',
          cost:x.cost||0,
          percent:x.percent||60,
          basis:x.basis||'markup',
          delivery:x.delivery||0,
          minProfitGoal:15,
          customFee:x.customFee||'',
          payment:x.payment||5.79,
          pass:x.pass||'no',
          chosen:x.chosen||0,
          profit:x.result?.profit||0,
          updated:x.updated||new Date(getAdjustedNowMs()).toISOString()
        };
        ensureRecordCloudId('catalog', rec);
        const id = await req('catalog','readwrite',s=>s.add(rec));
        rec.id = id;
        await pushRecordToFirebase('catalog', rec);
      }
    }else if(data && typeof data==='object'){
      for(const c of (data.catalog||[])){
        ensureRecordCloudId('catalog', c);
        await req('catalog','readwrite',s=>s.put(c));
        await pushRecordToFirebase('catalog', c);
      }
      for(const p of (data.purchases||[])){
        ensureRecordCloudId('purchases', p);
        await req('purchases','readwrite',s=>s.put(p));
        await pushRecordToFirebase('purchases', p);
      }
      for(const sl of (data.sales||[])){
        if(!sl.deliveryStatus) sl.deliveryStatus='pending';
        ensureRecordCloudId('sales', sl);
        await req('sales','readwrite',s=>s.put(sl));
        await pushRecordToFirebase('sales', sl);
      }
    }else{
      throw Error('Formato inválido');
    }
    await appendAuditLog('Painel & Backup','update','Restaurou dados no sistema a partir de um backup JSON.',`Operador: ${getCurrentActor()}`);
    await refreshAll();
    toast('Backup restaurado com sucesso!');
  }catch(err){
    alert('Erro ao importar backup: '+err.message);
  }
  e.target.value='';
};

let currentReceiptSaleId=null;

function escHtml(str){
  return String(str||'')
    .replace(/&/g,'&')
    .replace(/</g,'<')
    .replace(/>/g,'>')
    .replace(/"/g,'"');
}

const SELLER_INFO={
  name:'Mayron Viturino da Silva',
  phone:'(92) 98428-1938',
  city:'Manaus - AM',
  thanks:'Obrigado pela compra e confiança. Qualquer dúvida, estou à disposição.'
};

function pdfStr(str){
  return String(str||'')
    .replace(/\\/g,'\\\\')
    .replace(/\(/g,'\\(')
    .replace(/\)/g,'\\)');
}

function wrapPdfLine(text, maxChars){
  const words = String(text||'').split(/\s+/).filter(Boolean);
  if(!words.length) return [''];
  const out = [];
  let cur = words[0];
  for(let i=1;i<words.length;i++){
    if((cur + ' ' + words[i]).length <= maxChars){
      cur += ' ' + words[i];
    }else{
      out.push(cur);
      cur = words[i];
    }
  }
  out.push(cur);
  return out;
}

function buildReceiptPdfBlob(s){
  const code = 'REC-' + String(s.id||'0000').padStart(4,'0');
  const payClean = cleanPayLabel(s.payMethod);
  const modLabel = s.fulfillment==='pickup' ? 'Retirada' : 'Entrega';
  const statusBadge = s.deliveryStatus==='delivered' ? 'ENTREGUE' : 'CONFIRMADO';

  const ops = [];
  ops.push('0.07 0.11 0.20 rg');
  ops.push('36 728 523 76 re f');
  ops.push('0.31 0.27 0.90 rg');
  ops.push('36 798 523 6 re f');

  ops.push('BT');
  ops.push('/F2 16 Tf 1 1 1 rg 52 772 Td (' + pdfStr(SELLER_INFO.name) + ') Tj');
  ops.push('/F1 10 Tf 0.78 0.84 0.96 rg 0 -16 Td (' + pdfStr('Contato: ' + SELLER_INFO.phone + '  |  ' + SELLER_INFO.city) + ') Tj');
  ops.push('/F2 9.5 Tf 0.45 0.92 0.72 rg 0 -16 Td (' + pdfStr('COMPROVANTE DE COMPRA  -  ' + code + '  [' + statusBadge + ']') + ') Tj');
  ops.push('ET');

  ops.push('0.96 0.97 0.99 rg');
  ops.push('36 654 523 62 re f');
  ops.push('0.82 0.85 0.91 RG 0.8 w');
  ops.push('36 654 523 62 re S');

  ops.push('BT');
  ops.push('/F2 10.5 Tf 0.10 0.14 0.23 rg 50 696 Td (Cliente: ) Tj /F1 10.5 Tf 0.20 0.25 0.35 rg (' + pdfStr(s.client||'Cliente') + ') Tj');
  ops.push('/F2 10.5 Tf 0.10 0.14 0.23 rg 280 0 Td (Data da compra: ) Tj /F1 10.5 Tf 0.20 0.25 0.35 rg (' + pdfStr(formatDateBR(s.date)) + ') Tj');
  ops.push('/F2 10.5 Tf 0.10 0.14 0.23 rg -280 -22 Td (Pagamento: ) Tj /F1 10.5 Tf 0.20 0.25 0.35 rg (' + pdfStr(payClean) + ') Tj');
  ops.push('/F2 10.5 Tf 0.10 0.14 0.23 rg 280 0 Td (Modalidade: ) Tj /F1 10.5 Tf 0.20 0.25 0.35 rg (' + pdfStr(modLabel) + ') Tj');
  ops.push('ET');

  let yCursor = 626;
  ops.push('BT');
  ops.push('/F2 11 Tf 0.18 0.22 0.34 rg 42 ' + yCursor + ' Td (ITENS COMPRADOS) Tj');
  ops.push('ET');
  yCursor -= 10;

  ops.push('0.78 0.82 0.89 RG 1 w');
  ops.push('36 ' + yCursor + ' m 559 ' + yCursor + ' l S');
  yCursor -= 18;

  const items = s.items || [];
  if(!items.length){
    ops.push('BT /F1 10.5 Tf 0.42 0.47 0.56 rg 46 ' + yCursor + ' Td (Itens nao detalhados) Tj ET');
    yCursor -= 20;
  }else{
    items.forEach((it, i)=>{
      const q = Number(it.qty)||1;
      const u = Number(it.unitPrice)||0;
      const lineSub = fmt(q*u);
      const itemLabel = q + 'x  ' + it.name + (it.color ? ' (' + it.color + ')' : '');
      const wrapped = wrapPdfLine(itemLabel, 56);

      const rowHeight = Math.max(24, wrapped.length * 14 + 8);
      if(i % 2 === 0){
        ops.push('0.98 0.99 1.0 rg');
        ops.push('36 ' + (yCursor - rowHeight + 12) + ' 523 ' + rowHeight + ' re f');
      }

      ops.push('BT');
      ops.push('/F2 10.5 Tf 0.10 0.14 0.23 rg 46 ' + yCursor + ' Td (' + pdfStr(wrapped[0]) + ') Tj');
      ops.push('/F2 10.5 Tf 0.08 0.12 0.20 rg 445 0 Td (' + pdfStr(lineSub) + ') Tj');
      for(let wIdx=1; wIdx<wrapped.length; wIdx++){
        ops.push('/F1 10 Tf 0.28 0.33 0.44 rg -445 -13 Td (' + pdfStr(wrapped[wIdx]) + ') Tj');
        ops.push('445 13 Td');
      }
      ops.push('ET');
      yCursor -= (rowHeight + 4);
    });
  }

  yCursor -= 6;
  if(s.deliveryStatus === 'delivered'){
    const delivText = 'Entregue' + (s.deliveredAt ? ' em: ' + formatDateTimeBR(s.deliveredAt) : '');
    ops.push('0.92 0.99 0.96 rg');
    ops.push('36 ' + (yCursor - 18) + ' 523 26 re f');
    ops.push('0.06 0.65 0.45 RG 0.8 w');
    ops.push('36 ' + (yCursor - 18) + ' 523 26 re S');
    ops.push('BT /F2 10 Tf 0.03 0.45 0.31 rg 48 ' + (yCursor - 9) + ' Td (' + pdfStr(delivText) + ') Tj ET');
    yCursor -= 34;
  }

  ops.push('0.06 0.56 0.39 rg');
  ops.push('36 ' + (yCursor - 34) + ' 523 44 re f');
  ops.push('BT');
  ops.push('/F2 11 Tf 0.90 1.0 0.95 rg 52 ' + (yCursor - 16) + ' Td (TOTAL PAGO) Tj');
  ops.push('/F2 15 Tf 1 1 1 rg 355 -2 Td (' + pdfStr(fmt(s.receivedTotal)) + ') Tj');
  ops.push('ET');
  yCursor -= 62;

  const thanksText = SELLER_INFO.thanks;
  const approxCharWidth = 4.65;
  const centerX = Math.max(40, Math.round(297.5 - (thanksText.length * approxCharWidth) / 2));
  ops.push('0.78 0.82 0.89 RG 0.8 w');
  ops.push('36 ' + (yCursor + 12) + ' m 559 ' + (yCursor + 12) + ' l S');
  ops.push('BT /F1 9.5 Tf 0.38 0.43 0.52 rg ' + centerX + ' ' + yCursor + ' Td (' + pdfStr(thanksText) + ') Tj ET');

  const streamContent = ops.join('\n');

  const objects = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj');
  objects.push('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj');
  objects.push('6 0 obj\n<< /Length ' + streamContent.length + ' >>\nstream\n' + streamContent + '\nendstream\nendobj');

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for(const obj of objects){
    offsets.push(pdf.length);
    pdf += obj + '\n';
  }
  const xrefStart = pdf.length;
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n';
  pdf += '0000000000 65535 f \n';
  for(let i=1;i<=objects.length;i++){
    pdf += String(offsets[i]).padStart(10,'0') + ' 00000 n \n';
  }
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF';

  const bytes = new Uint8Array(pdf.length);
  for(let i=0;i<pdf.length;i++){
    bytes[i] = pdf.charCodeAt(i) & 0xFF;
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

function openReceiptModal(saleId){
  const s=sales.find(x=>Number(x.id)===Number(saleId));
  if(!s) return;
  currentReceiptSaleId=saleId;
  const code='REC-'+String(s.id||'0000').padStart(4,'0');
  const payClean=cleanPayLabel(s.payMethod);
  const itemsRows=(s.items||[]).map(it=>{
    const q=Number(it.qty)||1;
    const u=Number(it.unitPrice)||0;
    return `<div class="receipt-item-line">
      <span><strong>${q}x</strong> ${escHtml(it.name)}${it.color?' <span class="note">('+escHtml(it.color)+')</span>':''}</span>
      <strong>${fmt(q*u)}</strong>
    </div>`;
  }).join('');

  const statusText=s.deliveryStatus==='delivered'?'Entregue':'Pagamento Confirmado';

  $('receiptContent').innerHTML=`
    <div class="receipt-top">
      <div>
        <div class="receipt-brand">${escHtml(SELLER_INFO.name)}</div>
        <div class="receipt-sub">${escHtml(SELLER_INFO.phone)} · ${escHtml(SELLER_INFO.city)}</div>
        <div class="receipt-sub" style="margin-top:2px">Comprovante de Compra · <strong>${escHtml(code)}</strong></div>
      </div>
      <span class="receipt-badge">${escHtml(statusText)}</span>
    </div>
    <div class="receipt-meta">
      <div><strong>Cliente:</strong> ${escHtml(s.client||'Cliente')}</div>
      <div><strong>Data da compra:</strong> ${escHtml(formatDateBR(s.date))}</div>
      <div><strong>Pagamento:</strong> ${escHtml(payClean)} · <strong>Modalidade:</strong> ${s.fulfillment==='pickup'?'Retirada':'Entrega'}</div>
      ${s.deliveryStatus==='delivered'?'<div><strong>Entregue</strong>'+(s.deliveredAt?' em: '+escHtml(formatDateTimeBR(s.deliveredAt)):'')+'</div>':''}
    </div>
    <div class="receipt-items">
      ${itemsRows || '<div class="note">Itens não detalhados</div>'}
    </div>
    <div class="receipt-total-box">
      <span class="receipt-total-label">Total pago</span>
      <span class="receipt-total-val">${fmt(s.receivedTotal)}</span>
    </div>
    <div class="receipt-footer-note">
      ✨ ${escHtml(SELLER_INFO.thanks)}
    </div>`;

  $('receiptModal').classList.remove('hidden');
}

function closeReceiptModal(){
  currentReceiptSaleId=null;
  $('receiptModal').classList.add('hidden');
}

$('copyReceiptBtn').onclick=async()=>{
  if(!currentReceiptSaleId) return;
  const s=sales.find(x=>Number(x.id)===Number(currentReceiptSaleId));
  if(!s) return;
  const code='REC-'+String(s.id||'0000').padStart(4,'0');
  const fileName='Recibo_'+code+'_'+(String(s.client||'Cliente').replace(/[^a-zA-Z0-9_-]+/g,'_') || 'Cliente')+'.pdf';
  const pdfBlob=buildReceiptPdfBlob(s);
  const pdfFile=new File([pdfBlob], fileName, { type: 'application/pdf' });

  if(navigator.canShare && navigator.canShare({ files: [pdfFile] })){
    try{
      await navigator.share({
        files: [pdfFile],
        title: 'Recibo ' + code,
        text: 'Recibo ' + code + ' - ' + (s.client||'Cliente')
      });
      toast('PDF pronto para enviar no WhatsApp!');
      return;
    }catch(err){
      if(err && err.name === 'AbortError') return;
    }
  }

  const url=URL.createObjectURL(pdfBlob);
  const a=document.createElement('a');
  a.href=url;
  a.download=fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
  toast('PDF gerado! Anexe o arquivo '+fileName+' no WhatsApp.');
};

$('printReceiptBtn').onclick=()=>{
  if(!currentReceiptSaleId) return;
  window.print();
};

function syncCategorySelectOptions(preferredValue){
  const sel = $('pCategorySelect');
  const inp = $('pCategory');
  if(!sel || !inp) return;
  const baseCats = ['Teclados','Mouses','Fones & Áudio','Acessórios','Cabos & Adaptadores'];
  const fromCatalog = (catalog||[]).map(c=>(c.category||'').trim()).filter(Boolean);
  const allCats = [...new Set([...baseCats, ...fromCatalog])];
  const target = (preferredValue !== undefined ? preferredValue : inp.value || '').trim();
  sel.innerHTML = allCats.map(c=>`<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('') + `<option value="__custom__">+ Nova categoria...</option>`;
  if(target && allCats.includes(target)){
    sel.value = target;
    inp.value = target;
    inp.classList.add('hidden');
  }else if(target){
    sel.value = '__custom__';
    inp.value = target;
    inp.classList.remove('hidden');
  }else{
    sel.value = allCats[0] || 'Teclados';
    inp.value = sel.value;
    inp.classList.add('hidden');
  }
}

$('pCategorySelect').addEventListener('change', ()=>{
  const sel = $('pCategorySelect');
  const inp = $('pCategory');
  if(sel.value === '__custom__'){
    inp.classList.remove('hidden');
    inp.value = '';
    inp.focus();
  }else{
    inp.classList.add('hidden');
    inp.value = sel.value;
  }
});

