let kitSelectedItems = [];
let kitCustomPriceEdited = false;
let kitCustomPriceValue = null;
let kitActiveTier = 'sug';

function getKitReferenceCatalog(){
  return [...catalog]
    .filter(p => !p.noRestock)
    .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''), 'pt-BR'));
}

function renderKitProductOptions(){
  const sel = $('kitProductSelect');
  const badge = $('bKits');
  if(badge) badge.textContent = kitSelectedItems.reduce((acc,x)=>acc+(Number(x.qty)||1), 0);
  if(!sel) return;
  const prev = sel.value;
  const list = getKitReferenceCatalog();
  if(!list.length){
    sel.innerHTML = '<option value="">Nenhum produto disponível para kit</option>';
    return;
  }
  sel.innerHTML = list.map(p => {
    const label = `${escHtml(p.name || 'Produto')}${p.color ? ' — ' + escHtml(p.color) : ''}`;
    return `<option value="${p.id}">${label}</option>`;
  }).join('');
  if(prev && sel.querySelector(`option[value="${prev}"]`)) sel.value = prev;
}

function addKitProductItem(){
  const sel = $('kitProductSelect');
  const prodId = Number(sel ? sel.value : 0);
  if(!prodId) return alert('Selecione um produto cadastrado para adicionar ao kit.');
  const prod = catalog.find(c => Number(c.id) === prodId && !c.noRestock);
  if(!prod) return;
  const st = getProductStats(prodId);
  const unitCost = st.avgCost > 0 ? st.avgCost : (Number(prod.cost) || 0);
  const refPrice = Number(prod.chosen) > 0 ? Number(prod.chosen) : (st.salePrice > 0 ? st.salePrice : (unitCost * 1.6 + 9));

  const existing = kitSelectedItems.find(x => Number(x.productId) === prodId);
  if(existing){
    existing.qty = (Number(existing.qty) || 1) + 1;
    existing.unitCost = unitCost;
    existing.refUnitPrice = refPrice;
    existing.photo = prod.photo || existing.photo || '';
    existing.sku = prod.sku || existing.sku;
    existing.name = prod.name || existing.name;
    existing.color = prod.color || existing.color || '';
  }else{
    kitSelectedItems.push({
      productId: prod.id,
      sku: prod.sku || '',
      name: prod.name || 'Produto',
      color: prod.color || '',
      photo: prod.photo || '',
      qty: 1,
      unitCost,
      refUnitPrice: refPrice
    });
  }
  kitCustomPriceEdited = false;
  kitCustomPriceValue = null;
  kitActiveTier = 'sug';
  renderKitItemsList();
  calcKitSimulation();
  toast('Produto adicionado ao kit!');
}

function clearKitSimulation(){
  kitSelectedItems = [];
  kitCustomPriceEdited = false;
  kitCustomPriceValue = null;
  kitActiveTier = 'sug';
  if($('kitTargetPct')) $('kitTargetPct').value = '60';
  if($('kitDeliveryCost')) $('kitDeliveryCost').value = '9';
  if($('kitPayMethod')) $('kitPayMethod').value = 'installment:2';
  const sel = $('kitProductSelect');
  if(sel && sel.options.length > 0) sel.selectedIndex = 0;
  renderKitItemsList();
  calcKitSimulation();
}

function updateKitItemQty(idx, delta){
  const item = kitSelectedItems[idx];
  if(!item) return;
  const nextQty = (Number(item.qty) || 1) + delta;
  if(nextQty <= 0){
    kitSelectedItems.splice(idx, 1);
  }else{
    item.qty = nextQty;
  }
  kitCustomPriceEdited = false;
  kitCustomPriceValue = null;
  kitActiveTier = 'sug';
  renderKitItemsList();
  calcKitSimulation();
}

function removeKitItem(idx){
  kitSelectedItems.splice(idx, 1);
  kitCustomPriceEdited = false;
  kitCustomPriceValue = null;
  kitActiveTier = 'sug';
  renderKitItemsList();
  calcKitSimulation();
}

function renderKitItemsList(){
  const badge = $('bKits');
  const totalUnits = kitSelectedItems.reduce((acc,x)=>acc+(Number(x.qty)||1), 0);
  if(badge) badge.textContent = totalUnits;

  const box = $('kitItemsList');
  if(!box) return;
  if(!kitSelectedItems.length){
    box.innerHTML = '<div class="empty">Nenhum produto adicionado ao kit ainda. Escolha um produto acima e clique em + Adicionar.</div>';
    return;
  }

  box.innerHTML = kitSelectedItems.map((it, idx) => {
    const st = getProductStats(it.productId);
    const liveCost = st.avgCost > 0 ? st.avgCost : (Number(it.unitCost) || 0);
    const liveRef = Number(it.refUnitPrice) || 0;
    const lineCost = liveCost * (Number(it.qty) || 1);
    const lineRef = liveRef * (Number(it.qty) || 1);
    return `
      <div class="kit-prod-pick">
        <div class="kit-prod-left">
          <div class="cart-thumb">${it.photo ? `<img src="${it.photo}">` : 'Foto'}</div>
          <div class="kit-prod-meta">
            <div class="kit-prod-title">${escHtml(it.name)} ${it.color ? `(${escHtml(it.color)})` : ''}</div>
            <div class="kit-prod-sub">Custo unit.: <strong>${fmt(liveCost)}</strong> · Preço avulso ref.: <strong>${fmt(liveRef)}</strong> · Estoque: <strong>${st.inStock} un.</strong></div>
            <div class="kit-prod-sub">Subtotal custo: <strong>${fmt(lineCost)}</strong> · Soma avulsa: <strong>${fmt(lineRef)}</strong></div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <button type="button" class="secondary" style="padding:6px 10px;min-height:34px;font-size:13px" onclick="updateKitItemQty(${idx}, -1)">−</button>
          <span class="pill accent" style="font-size:12.5px;padding:5px 10px">${it.qty} un.</span>
          <button type="button" class="secondary" style="padding:6px 10px;min-height:34px;font-size:13px" onclick="updateKitItemQty(${idx}, 1)">+</button>
          <button type="button" class="danger-btn" style="padding:6px 10px;min-height:34px;font-size:12px" onclick="removeKitItem(${idx})">Remover</button>
        </div>
      </div>
    `;
  }).join('');
}

function computeKitTiers(){
  let totalCost = 0;
  let totalAvulsoRef = 0;
  let totalUnits = 0;
  let stockShortage = false;

  const linesDetail = kitSelectedItems.map(it => {
    const prod = catalog.find(c => Number(c.id) === Number(it.productId));
    const st = getProductStats(it.productId);
    const q = Number(it.qty) || 1;
    const uCost = st.avgCost > 0 ? st.avgCost : (Number(it.unitCost) || 0);
    const uRef = (prod && Number(prod.chosen) > 0) ? Number(prod.chosen) : (Number(it.refUnitPrice) || 0);
    if(q > st.inStock) stockShortage = true;
    totalUnits += q;
    totalCost += uCost * q;
    totalAvulsoRef += uRef * q;
    return {
      name: (prod?.name || it.name) + ((prod?.color || it.color) ? ` (${prod?.color || it.color})` : ''),
      qty: q,
      uCost,
      uRef,
      lineCost: uCost * q,
      lineRef: uRef * q,
      inStock: st.inStock
    };
  });

  const targetPct = Math.max(0, v('kitTargetPct'));
  const kitDelivery = Math.max(0, v('kitDeliveryCost'));
  const kitTerms = tapTerms($('kitPayMethod').value);
  const feeRate = kitTerms.kind==='installment' && kitTerms.count>=3
    ? (kitTerms.customerSurcharge/(100+kitTerms.customerSurcharge))*100
    : kitTerms.sellerRate;
  const feeFactor = feeRate > 0 ? (1 - feeRate / 100) : 1;

  const baseCostWithDelivery = totalCost + kitDelivery;
  const minProfitGoal = totalCost > 0 ? Math.max(25, Math.round(totalCost * 0.30 * 100) / 100) : 25;
  const costFloorPrice = (baseCostWithDelivery + minProfitGoal) / feeFactor;
  const commercialFloorPrice = totalAvulsoRef > 0 ? (totalAvulsoRef * 0.85) : costFloorPrice;
  const minPrice = Math.max(costFloorPrice, commercialFloorPrice);

  const productWithMarkup = totalCost * (1 + targetPct / 100);
  const rawSuggested = Math.max(minPrice, (productWithMarkup + kitDelivery) / feeFactor);
  const suggestedPrice = totalAvulsoRef > 0 ? Math.min(Math.max(minPrice, totalAvulsoRef * 0.925), Math.max(minPrice, rawSuggested)) : rawSuggested;

  const bundleDiscountFactor = totalUnits >= 2 ? 0.96 : 0.98;
  const highPrice = Math.max(suggestedPrice, totalAvulsoRef * bundleDiscountFactor);

  return {
    linesDetail,
    totalCost,
    totalAvulsoRef,
    totalUnits,
    stockShortage,
    targetPct,
    kitDelivery,
    feeRate,
    minProfitGoal,
    minPrice,
    suggestedPrice,
    highPrice
  };
}

function calcKitSimulation(){
  const simBox = $('kitSimulationBox');
  if(!simBox) return;

  if(!kitSelectedItems.length){
    simBox.innerHTML = '<div class="empty">Adicione pelo menos 1 produto acima para calcular preço mínimo, sugerido, teto e lucro líquido do kit.</div>';
    return;
  }

  const data = computeKitTiers();
  const {
    linesDetail, totalCost, totalAvulsoRef, totalUnits, stockShortage,
    targetPct, kitDelivery, feeRate, minProfitGoal, minPrice, suggestedPrice, highPrice
  } = data;

  let chosenPrice = suggestedPrice;
  if(kitActiveTier === 'min') chosenPrice = minPrice;
  else if(kitActiveTier === 'high') chosenPrice = highPrice;
  else if(kitActiveTier === 'custom' && kitCustomPriceEdited && Number.isFinite(kitCustomPriceValue) && kitCustomPriceValue >= 0){
    chosenPrice = kitCustomPriceValue;
  }else{
    kitActiveTier = 'sug';
    chosenPrice = suggestedPrice;
  }

  const feeAmount = tapFeeFromGross(chosenPrice,$('kitPayMethod').value);
  const netReceived = chosenPrice - feeAmount;
  const netProfitDelivery = netReceived - totalCost - kitDelivery;
  const netProfitPickup = netReceived - totalCost;
  const netMarginPct = chosenPrice > 0 ? (netProfitDelivery / chosenPrice) * 100 : 0;
  const diffVsAvulso = chosenPrice - totalAvulsoRef;
  const discountReais = Math.max(0, totalAvulsoRef - chosenPrice);
  const discountPct = totalAvulsoRef > 0 ? (discountReais / totalAvulsoRef) * 100 : 0;

  const sugDiscountReais = Math.max(0, totalAvulsoRef - suggestedPrice);
  const sugDiscountPct = totalAvulsoRef > 0 ? (sugDiscountReais / totalAvulsoRef) * 100 : 0;

  let zoneStatus = 'Equilibrado';
  let zoneCls = 'c-good';
  let zoneMsg = 'Preço dentro da faixa recomendada, com giro saudável e lucro líquido positivo.';
  if(chosenPrice + 0.005 < minPrice){
    zoneStatus = 'Abaixo do Mínimo';
    zoneCls = 'c-bad';
    zoneMsg = `Atenção: abaixo de ${fmt(minPrice)} a margem fica apertada após taxa (${pc(feeRate)}) e entrega (${fmt(kitDelivery)}).`;
  }else if(chosenPrice - 0.005 > highPrice){
    zoneStatus = 'Acima do Teto Sugerido';
    zoneCls = 'c-warn';
    zoneMsg = `Atenção: acima de ${fmt(highPrice)} o kit fica próximo ou acima da soma avulsa (${fmt(totalAvulsoRef)}), podendo demorar mais para vender.`;
  }

  const activeEl = document.activeElement;
  const preserveInputFocus = activeEl && activeEl.id === 'kitFinalPriceInput';

  simBox.innerHTML = `
    <div class="kit-tier-grid">
      <div class="kit-tier min">
        <div class="t-tag">1. Preço Mínimo do Kit</div>
        <div class="t-val">${fmt(minPrice)}</div>
        <div class="note">Piso seguro para não perder margem/lucro (custo ${fmt(totalCost)}, entrega única ${fmt(kitDelivery)}, taxa ${pc(feeRate)} e piso comercial do combo).</div>
      </div>
      <div class="kit-tier sug">
        <div class="t-tag">2. Preço Sugerido do Kit</div>
        <div class="t-val">${fmt(suggestedPrice)}</div>
        <div class="note">Desconto de <strong>${sugDiscountPct.toFixed(1).replace('.', ',')}%</strong> (${fmt(sugDiscountReais)}) sobre o avulso de ${fmt(totalAvulsoRef)} · margem alvo ${targetPct.toFixed(1).replace('.', '%')}%.</div>
      </div>
      <div class="kit-tier high">
        <div class="t-tag">3. Preço Alto / Teto</div>
        <div class="t-val">${fmt(highPrice)}</div>
        <div class="note">Teto recomendado vs. soma avulsa (${fmt(totalAvulsoRef)}). Acima disso, a venda tende a ser mais demorada.</div>
      </div>
    </div>

    ${stockShortage ? '<div class="alert-box alert-warn">Aviso: um ou mais itens do kit têm quantidade maior que o estoque disponível no momento.</div>' : ''}

    <div class="field" style="margin-top:12px">
      <label>Escolha / digite o preço final do kit (R$)</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input id="kitFinalPriceInput" type="number" min="0" step=".01" value="${chosenPrice.toFixed(2)}" oninput="onKitFinalPriceChange(this.value)" style="max-width:240px">
        <button type="button" class="secondary ${kitActiveTier === 'min' ? 'kit-preset-active' : ''}" onclick="applyKitPresetPrice('min', ${minPrice.toFixed(2)})">Usar Mínimo (${fmt(minPrice)})</button>
        <button type="button" class="secondary ${kitActiveTier === 'sug' ? 'kit-preset-active' : ''}" onclick="applyKitPresetPrice('sug', ${suggestedPrice.toFixed(2)})">Usar Sugerido (${fmt(suggestedPrice)})</button>
        <button type="button" class="secondary ${kitActiveTier === 'high' ? 'kit-preset-active' : ''}" onclick="applyKitPresetPrice('high', ${highPrice.toFixed(2)})">Usar Teto (${fmt(highPrice)})</button>
      </div>
    </div>

    <div class="kpi-strip">
      <div class="kpi">
        <div class="k-label">Preço final do kit</div>
        <div class="k-val">${fmt(chosenPrice)}</div>
      </div>
      <div class="kpi ${netProfitDelivery < 0 ? 'bad' : (netProfitDelivery < minProfitGoal ? 'warn' : 'good')}">
        <div class="k-label">Lucro líquido (com entrega)</div>
        <div class="k-val">${fmt(netProfitDelivery)}</div>
      </div>
      <div class="kpi cyan">
        <div class="k-label">Lucro líquido (retirada)</div>
        <div class="k-val">${fmt(netProfitPickup)}</div>
      </div>
    </div>

    <div class="result">
      <div class="sub-title" style="margin-top:0">Detalhamento do kit (${totalUnits} unidade(s) · entrega única de ${fmt(kitDelivery)})</div>
      <div class="rows">
        <div class="row"><span>Soma dos custos dos itens</span><strong>${fmt(totalCost)}</strong></div>
        <div class="row"><span>Entrega única do kit (não soma por item)</span><strong>${fmt(kitDelivery)}</strong></div>
        <div class="row"><span>Soma avulsa de referência dos itens</span><strong>${fmt(totalAvulsoRef)}</strong></div>
        <div class="row"><span>Desconto / diferença vs. avulso</span><strong class="${diffVsAvulso <= 0 ? 'c-good' : 'c-warn'}">${diffVsAvulso <= 0 ? `Desconto de ${discountPct.toFixed(1).replace('.', ',')}% (${fmt(discountReais)})` : '+' + fmt(diffVsAvulso) + ' acima do avulso'}</strong></div>
        <div class="row"><span>Taxa da forma de pagamento (${pc(feeRate)})</span><strong class="c-warn">− ${fmt(feeAmount)}</strong></div>
        <div class="row"><span>Valor líquido recebido após taxa</span><strong>${fmt(netReceived)}</strong></div>
        <div class="row"><span>Margem líquida (com entrega)</span><strong class="${netMarginPct < 0 ? 'c-bad' : (netMarginPct < 12 ? 'c-warn' : 'c-good')}">${pc(netMarginPct)}</strong></div>
        <div class="row"><span>Avaliação da faixa de preço</span><strong class="${zoneCls}">${escHtml(zoneStatus)}</strong></div>
      </div>
      <p class="hint" style="margin-top:10px">${escHtml(zoneMsg)}</p>
      <div class="actions" style="margin-bottom:0">
        <button type="button" class="copy-btn" onclick="copyKitSummary()">Copiar resumo do kit</button>
      </div>
    </div>

    <div class="result">
      <div class="sub-title" style="margin-top:0">Itens que compõem o kit</div>
      <table class="mini-table">
        <thead>
          <tr>
            <th>Produto</th>
            <th>Qtd</th>
            <th>Custo total</th>
            <th>Avulso ref.</th>
          </tr>
        </thead>
        <tbody>
          ${linesDetail.map(l => `
            <tr>
              <td>${escHtml(l.name)}</td>
              <td>${l.qty} un.</td>
              <td class="c-warn">${fmt(l.lineCost)}</td>
              <td><strong>${fmt(l.lineRef)}</strong></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  if(preserveInputFocus){
    const newInp = $('kitFinalPriceInput');
    if(newInp){
      newInp.focus();
      const len = newInp.value.length;
      try{ newInp.setSelectionRange(len, len); }catch(e){}
    }
  }
}

function copyKitSummary(){
  if(!kitSelectedItems.length) return alert('Adicione itens ao kit primeiro.');
  const data = computeKitTiers();
  const { totalCost, totalAvulsoRef, kitDelivery, feeRate, minPrice, suggestedPrice, highPrice } = data;
  const itemLines = kitSelectedItems.map(it => {
    const prod = catalog.find(c => Number(c.id) === Number(it.productId));
    const st = getProductStats(it.productId);
    const q = Number(it.qty) || 1;
    const uCost = st.avgCost > 0 ? st.avgCost : (Number(it.unitCost) || 0);
    const uRef = (prod && Number(prod.chosen) > 0) ? Number(prod.chosen) : (Number(it.refUnitPrice) || 0);
    const labelName = (prod?.name || it.name) + ((prod?.color || it.color) ? ` (${prod?.color || it.color})` : '');
    return `• ${q}x ${labelName} — Avulso ref.: ${fmt(uRef * q)}`;
  });
  let finalPrice = suggestedPrice;
  if(kitActiveTier === 'min') finalPrice = minPrice;
  else if(kitActiveTier === 'high') finalPrice = highPrice;
  else if(kitActiveTier === 'custom' && kitCustomPriceEdited && Number.isFinite(kitCustomPriceValue) && kitCustomPriceValue >= 0){
    finalPrice = kitCustomPriceValue;
  }
  const discountReais = Math.max(0, totalAvulsoRef - finalPrice);
  const discountPct = totalAvulsoRef > 0 ? (discountReais / totalAvulsoRef) * 100 : 0;
  const netReceived = finalPrice - tapFeeFromGross(finalPrice,$('kitPayMethod').value);
  const netProfitDeliv = netReceived - totalCost - kitDelivery;
  const txt = [
    `📦 *Simulação de Kit*`,
    ...itemLines,
    `🚚 Entrega única do kit: ${fmt(kitDelivery)}`,
    `💰 Preço do kit: ${fmt(finalPrice)} (Avulso ref.: ${fmt(totalAvulsoRef)} · Desconto de ${discountPct.toFixed(1).replace('.', ',')}% / ${fmt(discountReais)})`,
    `✅ Lucro líquido (com entrega): ${fmt(netProfitDeliv)}`
  ].join('\n');
  copyTextSafe(txt, 'Resumo do kit copiado!');
}

function onKitFinalPriceChange(val){
  const parsed = parseFloat(String(val || '').replace(',', '.').trim());
  kitCustomPriceEdited = true;
  kitCustomPriceValue = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  kitActiveTier = 'custom';
  calcKitSimulation();
}

function applyKitPresetPrice(tier, numVal){
  kitActiveTier = tier;
  kitCustomPriceEdited = false;
  kitCustomPriceValue = Number(numVal || 0);
  calcKitSimulation();
}

