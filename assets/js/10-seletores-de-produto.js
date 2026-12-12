/* ==================== BUSCA DENTRO DE DROPDOWNS DE PRODUTOS ==================== */
const PRODUCT_PICKERS = {
  purProduct: {
    containerId: 'purProductPicker',
    placeholderSearch: 'Pesquisar produto cadastrado por nome, SKU ou cor...',
    emptySelectText: 'Nenhum produto disponível para compra',
    noMatchText: 'Nenhum produto encontrado com esse termo.',
    onSelect: () => onPurchaseProductChange()
  },
  saleItemSelect: {
    containerId: 'saleItemPicker',
    placeholderSearch: 'Pesquisar produto em estoque por nome, SKU ou cor...',
    emptySelectText: 'Nenhum item disponível em estoque',
    noMatchText: 'Nenhum item em estoque encontrado com esse termo.',
    onSelect: () => onSaleSelectChange()
  },
  kitProductSelect: {
    containerId: 'kitProductPicker',
    placeholderSearch: 'Pesquisar produto disponível para kit por nome, SKU ou cor...',
    emptySelectText: 'Nenhum produto disponível para kit',
    noMatchText: 'Nenhum produto encontrado para o kit com esse termo.',
    onSelect: () => {}
  }
};

const pickerOpenState = {};
const pickerQueryState = {};

function normalizeSearchText(str){
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

function getPickerOptionsFromSelect(selectEl){
  if(!selectEl) return [];
  return [...selectEl.options]
    .filter(opt => String(opt.value || '').trim() !== '')
    .map(opt => ({
      value: String(opt.value),
      label: String(opt.textContent || '').trim()
    }));
}

function closeAllProductPickers(exceptSelectId){
  Object.keys(PRODUCT_PICKERS).forEach(selId => {
    if(exceptSelectId && selId === exceptSelectId) return;
    pickerOpenState[selId] = false;
    pickerQueryState[selId] = '';
    const cfg = PRODUCT_PICKERS[selId];
    const cont = $(cfg.containerId);
    const pop = cont ? cont.querySelector('.prod-picker-popover') : null;
    if(pop) pop.classList.add('hidden');
  });
}

function toggleProductPicker(selectId, ev){
  if(ev){
    ev.preventDefault();
    ev.stopPropagation();
  }
  const sel = $(selectId);
  const cfg = PRODUCT_PICKERS[selectId];
  if(!sel || !cfg) return;
  const opts = getPickerOptionsFromSelect(sel);
  if(!opts.length) return;

  const willOpen = !pickerOpenState[selectId];
  closeAllProductPickers(willOpen ? selectId : null);
  pickerOpenState[selectId] = willOpen;
  if(willOpen){
    pickerQueryState[selectId] = '';
  }
  renderProductPicker(selectId, willOpen);
}

function selectProductPickerOption(selectId, valueStr, ev){
  if(ev){
    ev.preventDefault();
    ev.stopPropagation();
  }
  const sel = $(selectId);
  const cfg = PRODUCT_PICKERS[selectId];
  if(!sel || !cfg) return;
  sel.value = String(valueStr);
  pickerOpenState[selectId] = false;
  pickerQueryState[selectId] = '';
  renderProductPicker(selectId, false);
  sel.dispatchEvent(new Event('change'));
  if(typeof cfg.onSelect === 'function') cfg.onSelect();
}

function onProductPickerSearchInput(selectId, val){
  pickerQueryState[selectId] = String(val || '');
  renderProductPicker(selectId, true, true);
}

function clearProductPickerSearch(selectId, ev){
  if(ev){
    ev.preventDefault();
    ev.stopPropagation();
  }
  pickerQueryState[selectId] = '';
  renderProductPicker(selectId, true, true);
}

function renderProductPicker(selectId, focusSearchInput, preserveSelectionScroll){
  const sel = $(selectId);
  const cfg = PRODUCT_PICKERS[selectId];
  if(!sel || !cfg) return;
  const cont = $(cfg.containerId);
  if(!cont) return;

  const allOpts = getPickerOptionsFromSelect(sel);
  const currentVal = String(sel.value || '');
  const selectedOpt = allOpts.find(o => o.value === currentVal) || allOpts[0] || null;
  const isOpen = !!pickerOpenState[selectId] && allOpts.length > 0;
  const rawQuery = String(pickerQueryState[selectId] || '');
  const normQuery = normalizeSearchText(rawQuery);
  const tokens = normQuery ? normQuery.split(/\s+/).filter(Boolean) : [];

  const filteredOpts = tokens.length
    ? allOpts.filter(o => {
        const hay = normalizeSearchText(o.label);
        return tokens.every(tk => hay.includes(tk));
      })
    : allOpts;

  const buttonText = selectedOpt ? selectedOpt.label : cfg.emptySelectText;
  const disabledClass = allOpts.length ? '' : ' is-disabled';

  cont.innerHTML = `
    <button type="button" class="prod-picker-btn${disabledClass}" aria-expanded="${isOpen ? 'true' : 'false'}" onclick="toggleProductPicker('${selectId}', event)">
      <span class="prod-picker-btn-text">${escHtml(buttonText)}</span>
    </button>
    <div class="prod-picker-popover${isOpen ? '' : ' hidden'}" onclick="event.stopPropagation()">
      <div class="prod-picker-search-wrap">
        <input type="text" class="prod-picker-search" placeholder="${escHtml(cfg.placeholderSearch)}" value="${escHtml(rawQuery)}" oninput="onProductPickerSearchInput('${selectId}', this.value)" onkeydown="onProductPickerSearchKeyDown(event, '${selectId}')">
        ${rawQuery ? `<button type="button" class="prod-picker-clear" title="Limpar pesquisa" onclick="clearProductPickerSearch('${selectId}', event)">✕</button>` : ''}
      </div>
      <div class="prod-picker-list">
        ${filteredOpts.length
          ? filteredOpts.map(o => {
              const isSel = o.value === currentVal;
              return `<button type="button" class="prod-picker-option${isSel ? ' selected' : ''}" onclick="selectProductPickerOption('${selectId}', '${escHtml(o.value)}', event)"><span>${escHtml(o.label)}</span></button>`;
            }).join('')
          : `<div class="prod-picker-empty">${escHtml(cfg.noMatchText)}</div>`
        }
      </div>
    </div>
  `;

  if(isOpen && focusSearchInput){
    const inp = cont.querySelector('.prod-picker-search');
    if(inp){
      inp.focus();
      const len = inp.value.length;
      try{ inp.setSelectionRange(len, len); }catch(e){}
    }
  }
  if(isOpen && !preserveSelectionScroll){
    const activeRow = cont.querySelector('.prod-picker-option.selected');
    if(activeRow && typeof activeRow.scrollIntoView === 'function'){
      activeRow.scrollIntoView({ block: 'nearest' });
    }
  }
}

function onProductPickerSearchKeyDown(ev, selectId){
  if(ev.key === 'Escape'){
    ev.preventDefault();
    ev.stopPropagation();
    closeAllProductPickers(null);
  }else if(ev.key === 'Enter'){
    const cfg = PRODUCT_PICKERS[selectId];
    const cont = cfg ? $(cfg.containerId) : null;
    const firstOpt = cont ? cont.querySelector('.prod-picker-option') : null;
    if(firstOpt){
      ev.preventDefault();
      firstOpt.click();
    }
  }
}

function syncAllProductPickers(){
  Object.keys(PRODUCT_PICKERS).forEach(selId => {
    renderProductPicker(selId, false, true);
  });
}

document.addEventListener('click', (e) => {
  const insidePicker = e.target && e.target.closest && e.target.closest('.prod-picker');
  if(!insidePicker){
    closeAllProductPickers(null);
  }
});

