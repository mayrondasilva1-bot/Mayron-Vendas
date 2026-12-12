/* ==================== REFRESH GERAL ==================== */
async function refreshAll(){
  [catalog,purchases,sales]=await Promise.all([
    req('catalog','readonly',s=>s.getAll()),
    req('purchases','readonly',s=>s.getAll()),
    req('sales','readonly',s=>s.getAll())
  ]);
  syncCategorySelectOptions();
  renderCatalog();
  renderPurchases();
  syncAllProductPickers();
  renderStock();
  renderSales();
  syncAllProductPickers();
  renderDeliveries();
  renderDashboard();
  renderAuditLogs();
  renderPermissionsTab();
  renderEmployeesTab();
  renderKitProductOptions();
  renderProductPicker('kitProductSelect', false, true);
  renderKitItemsList();
  calcKitSimulation();
  updateActorBadgeUI();
  renderSessionAvatarUI();
}

(async function init(){
  await openDB();
  loadLocalAuditLogs();
  loadAccountsFromStorage();
  initPasswordEyeButtons();
  bindImageModalZoom();
  syncPurchaseWarrantyUI();
  $('purOrderDate').value=todayStr();
  $('saleDate').value=todayStr();
  const lastBk=localStorage.getItem('mayron_erp_backup');
  if(lastBk) $('backupInfo').textContent='Último backup exportado em: '+lastBk;
  syncFulfillmentUI();
  calcPricing();
  calcPurchasePreview();
  await refreshAll();
  onPurchaseProductChange();
  onSaleSelectChange();
  renderSaleCart();
  restoreSessionIfAny();
  initFirebaseRealtimeSync();
})();
