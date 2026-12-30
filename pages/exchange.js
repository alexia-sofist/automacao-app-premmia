/**
 * Page Object: Exchange (Jornada Trocar Pontos)
 * Centraliza os seletores comprovados via hierarquia real do Maestro MCP
 * e funções utilitárias da jornada Trocar Pontos no aplicativo Premmia.
 */

output.exchange = {
  // Título e Cabeçalho da Tela Trocar Pontos (comprovado via hierarquia MCP)
  exchangeTitle: 'Trocar pontos',
  headerBackButton: 'header-back-icon-button',

  // Barra de Navegação Inferior (comprovados via hierarquia MCP)
  bottomBarTrocarButton: 'tab-bar-loyalty',
  bottomBarTrocarButtonText: '^Trocar$',
  bottomBarHomeButton: 'tab-bar-home',
  bottomBarHomeButtonText: '^In[ií]cio$',

  // Card de Saldo de Pontos e Expiração (comprovados via hierarquia MCP)
  pointsCard: 'loyalty-main-screen-my-points-card',
  myPointsLabel: 'Meus pontos',
  pointsToExpireNotice: 'Expirando esse mês',

  // Busca de Produtos ou Marcas (comprovados via hierarquia MCP)
  searchBarContainer: 'loyalty-home-search-bar-with-button',
  searchInput: 'loyalty-home-search-text-input',
  searchHintText: 'Buscar produtos ou marcas',
  searchRightIcon: 'loyalty-home-search-text-input-right-icon',
  searchEmptyResultsMessage: '(?i).*(?:Nenhum resultado|N[aã]o encontramos|Sem resultados|Nenhuma ocorr[eê]ncia).*',
  searchTabOffers: '(?i)^Ofertas$',
  searchTabCoupons: '(?i)^Cupons$',

  // Carrossel de Produtos / Banners de Destaque (comprovados via hierarquia MCP)
  carouselContainer: 'products-showcase-section-container',
  carouselList: 'products-showcase-list',
  carouselItemTitle: 'product-showcase-infos-title',
  carouselItemPoints: 'product-showcase-redeem-label-text',
  carouselCard: 'product-showcase-card-.*',
  carouselCardSmiles: 'product-showcase-card-SMILES_CARROSSEL',
  smilesOfferTitle: '(?i)10\\.000\\s+milhas\\s+smiles\\s*\\+\\s*40%\\s+de\\s+b[oóô]nus\\s+exclusivo',
  smilesOfferSearchQuery: '10.000 milhas Smiles',

  // Categorias de Produtos (comprovados via hierarquia MCP)
  categoryCoupon: 'product-categories-item-app-cupom',
  categoryCouponText: 'Descontos do Posto',
  categoryBrMania: 'product-categories-item-brmania-app',
  categoryBrManiaText: 'BR Mania',
  categoryLubrax: 'product-categories-item-lubrax-app',
  categoryLubraxText: 'Lubrax+',
  categoryTravel: 'product-categories-item-viagens-app',
  categoryTravelText: 'Viagens & Milhas',
  categoryOnlineShopping: 'product-categories-item-app-compras-online',
  categoryOnlineShoppingText: 'Compras Online',
  categoryDetailTitle: '(?i).*(?:Descontos|BR\\s+Mania|Lubrax|Viagens|Compras|Produtos|Categorias).*',

  // Itens de Catálogo e Resgate
  itemTitle: '(?i).*(?:OFF|desconto|troca|flltro|oleo|vale|combust[ií]vel|produto).*',
  itemPointsCost: '(?i)\\b\\d{1,3}(?:\\.\\d{3})*\\s*pts(?:\\s*\\+\\s*R\\$\\s*\\d+(?:,\\d{2})?)?\\b',
  redeemButton: '(?i)^Resgatar$',
  redeemModalTitle: '(?i).*(?:Detalhes(?:\\s+do\\s+resgate)?|Resgatar|Confirmar\\s+resgate).*',
  redeemModalCancelButton: 'header-back-icon-button',
  redeemModalCancelButtonText: '(?i).*(?:Cancelar|Voltar|Fechar).*',

  // Filtros e Ordenação (comprovados via hierarquia real MCP)
  categoryFilterButton: 'product-category-filter-button',
  filterSortButton: 'product-category-filter-button',
  filterSortButtonText: '(?i).*(?:Filtrar|Ordenar).*',
  filterDrawerTitle: '(?i).*(?:Filtros?|Ordenar|Op[cç][oõ]es).*',
  sortOptionLowestPoints: '(?i).*(?:Menor\\s+ponto|Menor\\s+valor).*',
  sortOptionHighestPoints: '(?i).*(?:Maior\\s+ponto|Maior\\s+valor).*',
  filterApplyButton: '(?i).*(?:Aplicar|Filtrar|Ver\\s+resultados).*',
  filterClearButton: '(?i).*(?:Limpar|Restaurar).*',

  // Seções Fixas e Navegações 'Ver tudo' (comprovados via hierarquia real MCP)
  couponsSectionContainer: 'coupons-for-you-section-container',
  couponsSectionTitle: 'Cupons para você',
  couponsSeeAllButton: 'coupons-for-you-see-all-button',
  couponsSeeAllButtonText: 'Ver tudo',

  clubPremmiaSectionTitle: 'Clube Premmia',
  clubPremmiaSubscribeButton: 'become-subscriber-button',
  clubPremmiaSubscribeButtonText: 'Quero aproveitar',
  clubPremmiaScreenTitle: 'Clube Premmia',
  clubPremmiaClosePoint: '88%,8%',
  clubPremmiaSubscribeAction: 'club-subscribe-button',
  clubPremmiaFooterContainer: 'club-footer-container',

  brmaniaSectionContainer: 'brmania-section-container',
  brmaniaSectionTitle: 'BR Mania',
  brmaniaSeeAllButton: 'brmania-ver-tudo-button',
  brmaniaSeeAllButtonText: 'Ver tudo',

  travelSectionContainer: 'travel-products-container',
  travelSectionTitle: 'Viagens',
  travelSeeAllButton: 'travel-products-see-all-button',
  travelSeeAllButtonText: 'Ver tudo',

  lubraxSectionContainer: 'lubrax-section-container',
  lubraxSectionTitle: 'Lubrax\\+',
  lubraxSeeAllButton: 'lubrax-ver-tudo-button',
  lubraxSeeAllButtonText: 'Ver tudo',

  // FAQ / Dúvidas Frequentes (comprovado via hierarquia real MCP)
  faqSectionTitle: '(?i).*(?:Precisando de ajuda\\?|D[uú]vidas(?:\\s+frequentes)?|Perguntas\\s+frequentes|FAQ).*',
  faqQuestionItem: 'accordion-1-button',
  faqQuestion1Button: 'accordion-1-button',
  faqAnswerText: 'accordion-1-answer',
  faqAnswer1Container: 'accordion-1-answer',

  // Busca de Produtos ou Marcas Detalhada (comprovados via hierarquia real MCP)
  searchScreenInput: 'loyalty-search-text-input',
  searchScreenBackButton: 'loyalty-search-text-input-left-icon',
  searchScreenClearButton: 'loyalty-search-text-input-right-icon',
  searchFilterButton: 'header-search-filter-icon-button',
  searchResultsContainer: 'loyalty-search-results-container',
  searchResultCard: 'redeem-offers-card',
  categoryTabOffers: 'tab-ofertas-button',
  categoryTabCoupons: 'tab-cupons-button',

  // Filtros nos Resultados da Busca (comprovados via hierarquia real MCP)
  searchFilterDrawer: 'loyalty-filter-drawer',
  searchFilterDrawerTitle: '(?i)^Filtrar por$',
  searchFilterOnlyPointsSwitch: 'loyalty-filter-drawer-switch',
  searchFilterOnlyPointsLabel: 'Apenas pontos',
  searchFilterApplyButton: '(?i)^Confirmar$',
  searchFilterClearButton: '(?i)^Limpar$',

  // Ordenação nos Resultados da Busca (componente separado do filtro)
  searchSortButton: '(?i).*(?:Relev[aâ]ncia|Menor pontua[cç][aã]o|Maior pontua[cç][aã]o).*',
  searchSortDefaultButtonText: '(?i)^Relev[aâ]ncia$',
  searchSortDropdownTitle: '(?i)^Ordernar por$',
  searchSortOptionLowestPoints: '(?i)^Menor pontua[cç][aã]o$',
  searchSortOptionHighestPoints: '(?i)^Maior pontua[cç][aã]o$',

  // Resgate de Cupom com Pontos — Seleção de Cupom (comprovados via hierarquia real MCP)
  couponCard: 'coupon',
  couponContainer: 'coupon-container',
  couponTagButton: 'coupon-tag-button',
  couponTagLabelText: 'coupon-tag-label-text',
  couponFooterText: 'coupon-footer-text',

  // Tela de Detalhes do Cupom (comprovados via hierarquia real MCP)
  productDetailsBackButton: 'loyalty-product-details-back-icon-button',
  productDetailsTitle: 'loyalty-product-details-title',
  productDetailsPriceText: 'loyalty-product-details-price-text',
  productDetailsAvailabilityTagText: 'loyalty-product-details-availability-tag-text',
  productDetailsAvailabilityPattern: '(?i).*\\d+\\s+de\\s+\\d+\\s+dispon[ií]veis.*',
  productDetailsCounterContainer: 'loyalty-product-details-counter-container',
  productDetailsDecrementButton: 'loyalty-product-details-decrement-button',
  productDetailsIncrementButton: 'loyalty-product-details-increment-button',
  productDetailsQuantityText: 'loyalty-product-details-value-text',
  productDetailsQuantityOne: '^1$',
  productDetailsTotalContainer: 'redeem-label-container',
  productDetailsTotalLabel: 'Total',
  productDetailsTotalValueText: '(?i).*\\b\\d{1,3}(?:\\.\\d{3})*\\s*pts.*',
  productDetailsRedeemButton: 'loyalty-product-details-redeem-button',
  maxQuantityReachedMessage: '(?i)^Quantidade m[aá]xima atingida$',
  maxQuantityCloseButtonText: '(?i)^Fechar$',

  // Modal / Drawer de Confirmação de Resgate (comprovados via hierarquia real MCP)
  confirmModalTitle: '(?i)^Voc[eê] confirma o resgate\\?$',
  confirmSmilesModalTitle: '(?i)^Voc[eê] confirma o resgate e permite que o Premmia acesse sua conta Smiles\\?$',
  confirmModalSummarySubtitle: '^Resumo$',
  confirmOrderItemContainer: 'order-item-container',
  confirmOrderItemQuantity: 'order-item-quantity-text',
  confirmOrderItemQuantityOne: '^1x$',
  confirmOrderItemTitle: 'order-item-title',
  confirmOrderItemCost: 'order-item-value-text',
  confirmBalanceAfterRedeemLabel: 'Seu saldo após o resgate',
  confirmRegulationText: 'Li e aceito o',
  confirmRegulationLink: 'loyalty-confirmation-redeem-drawer-regulation-link',
  confirmRegulationCheckbox: 'loyalty-confirmation-redeem-drawer-regulation-checkbox',
  confirmRedeemButton: 'loyalty-confirmation-redeem-drawer-confirm-button',
  confirmRedeemButtonText: 'Confirmar',
  confirmContinueButton: 'loyalty-confirmation-redeem-drawer-confirm-button',
  confirmContinueButtonText: '^Continuar$',
  confirmSmilesAuthNotice: '(?i).*(?:autoriza[cç][aã]o|acesso|Smiles).*',
  confirmCpfDeadlineNotice: '(?i).*(?:mesmo\\s+CPF|5\\s+dias\\s+[uú]teis).*',

  // Checkout de Resgate (Finalizar pagamento)
  checkoutYourRedeemTitle: '(?i)^Seu resgate$',

  // Tela de Sucesso do Resgate (comprovados via hierarquia real MCP)
  successContainer: 'success-template-container',
  successCloseButton: 'checkout-success-close-button',
  successTitle: 'checkout-success-title',
  successTitlePronto: '^Pronto!$',
  successTitleConfirmed: '^Resgate confirmado$',
  successYourRedeemHeader: 'Seu resgate',
  successRedeemedWithHeader: 'Resgatou com',
  successPaymentMethodPoints: '^Pontos$',
  successPointsIcon: 'checkout-success-points-icon',
  successOrderItemQuantity: 'order-item-0-quantity-text',
  successOrderItemTitle: 'order-item-0-title',
  successOrderItemValue: 'order-item-0-value-text',
  successPointsValueText: '(?i).*\\b\\d{1,3}(?:\\.\\d{3})*\\s*pts.*',
  successViewRedeemButton: 'checkout-success-loyalty-coupon-button',
  successViewRedeemAirlineMilesButton: 'checkout-success-loyalty-airline-miles-button',
  successViewRedeemSmilesButton: 'checkout-success-loyalty-airline-miles-button',
  successViewRedeemButtonText: '(?i)^Ver resgate$',
  successPartnerApprovalNotice: '(?i).*(?:aprova[cç][aã]o|parceiro|em\\s+an[aá]lise|prazo).*',

  // Tela Meus cupons e Seção Parceiros externos (comprovados via hierarquia real MCP)
  bottomBarCouponsButton: 'tab-bar-vouchers',
  bottomBarCouponsButtonText: '^Cupons$',
  myCouponsHeaderTitle: 'coupons-header-animated-title',
  myCouponsTitleText: 'Meus cupons',
  externalPartnersSectionTitle: 'Parceiros externos',
  externalPartnersSeeAllButton: 'coupons-section-1-see-all-button',
  externalPartnersSeeAllText: 'Ver todos',
  externalPartnersScreenTitle: '^Parceiros externos$',
  partnerSmilesName: '^Smiles$',
  statusInAnalysis: '(?i)^Em an[aá]lise$',
  statusApproved: '(?i)^Aprovado$',

  // Funções Utilitárias de Tratamento de Pontos
  parsePoints: function(text) {
    if (typeof text === 'number') return text;
    if (!text || typeof text !== 'string') return null;
    var clean = text.trim();
    // 1. Extrai saldo de strings descritivas completas: "Meus pontos, 15.327...", "Saldo de pontos, 15.327"
    var namedMatch = clean.match(/(?:Meus|Saldo\s+de)\s+pontos[,\s]+(\d{1,3}(?:\.\d{3})+|\d+)/i);
    if (namedMatch) {
      return parseInt(namedMatch[1].replace(/\./g, ''), 10);
    }
    // 2. Extrai número formatado com separadores de milhar (ex: "1.250", "15.327")
    var thousandMatch = clean.match(/\b(\d{1,3}(?:\.\d{3})+)\b/);
    if (thousandMatch) {
      return parseInt(thousandMatch[1].replace(/\./g, ''), 10);
    }
    // 3. Extrai número inteiro puro sem separador (ex: "1250", "350") sem truncamento
    var plainMatch = clean.match(/\b(\d+)\b/);
    if (plainMatch) {
      return parseInt(plainMatch[1], 10);
    }
    return null;
  },
  normalizePoints: function(text) {
    var pts = this.parsePoints(text);
    return pts !== null ? String(pts) : '';
  },
  formatPointsPattern: function(points) {
    if (typeof points !== 'number' || isNaN(points) || points < 0) return '.*';
    var intFormatted = points.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\\.');
    var raw = String(points);
    return '(?i).*(?:' + intFormatted + '|' + raw + ').*';
  },
  comparePoints: function(pointsA, pointsB) {
    var valA = typeof pointsA === 'number' ? pointsA : this.parsePoints(pointsA);
    var valB = typeof pointsB === 'number' ? pointsB : this.parsePoints(pointsB);
    if (valA === null || valB === null) return false;
    return valA === valB;
  },
  isBalanceSufficient: function(initial, cost) {
    var i = typeof initial === 'number' ? initial : this.parsePoints(initial);
    var c = typeof cost === 'number' ? cost : this.parsePoints(cost);
    if (i === null || c === null) return false;
    return i >= c;
  },
  subtractPoints: function(initial, cost) {
    var i = typeof initial === 'number' ? initial : this.parsePoints(initial);
    var c = typeof cost === 'number' ? cost : this.parsePoints(cost);
    if (i === null || c === null) return null;
    return i - c;
  },
  validatePointsFormat: function(text) {
    if (!text || typeof text !== 'string') return false;
    return /^\s*(?:\d{1,3}(?:\.\d{3})+|\d+)\s*(?:pts|pontos)?\s*$/i.test(text.trim());
  },
  parseAvailability: function(text) {
    if (!text || typeof text !== 'string') return null;
    var match = text.match(/(\d+)\s+de\s+(\d+)\s+dispon[ií]veis/i);
    if (match) {
      return {
        available: parseInt(match[1], 10),
        total: parseInt(match[2], 10)
      };
    }
    var singleMatch = text.match(/(\d+)\s+dispon[ií]veis/i);
    if (singleMatch) {
      return {
        available: parseInt(singleMatch[1], 10),
        total: parseInt(singleMatch[1], 10)
      };
    }
    return null;
  },
  isPointsOnlyPrice: function(text) {
    if (!text || typeof text !== 'string') return false;
    if (/R\$/i.test(text) || /\+/i.test(text)) return false;
    return /\b\d{1,3}(?:\.\d{3})*\s*pts\b/i.test(text);
  },
  isProductEligibleForMultiple: function(textAvailability, textPrice, userBalance) {
    if (!this.isPointsOnlyPrice(textPrice)) return false;
    var avail = this.parseAvailability(textAvailability);
    if (!avail || avail.available < 2) return false;
    if (avail.available > 20) return false;
    var unitCost = this.parsePoints(textPrice);
    if (!unitCost || unitCost <= 0) return false;
    var maxTotal = avail.available * unitCost;
    return this.isBalanceSufficient(userBalance, maxTotal);
  },
  parsePointsAndCents: function(text) {
    if (!text || typeof text !== 'string') return { points: null, cents: null };
    var clean = text.trim();
    // Extrai isoladamente a parcela de pontos (ex: "800 pts", "800 pontos")
    var ptsMatch = clean.match(/(\d{1,3}(?:\.\d{3})*|\d+)\s*(?:pts|pontos)/i);
    var points = ptsMatch ? parseInt(ptsMatch[1].replace(/\./g, ''), 10) : null;
    // Extrai isoladamente a parcela monetária em reais (ex: "R$ 10,00", "R$10.00")
    var curMatch = clean.match(/R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)[,\.](\d{2})/i);
    var cents = curMatch ? parseInt(curMatch[1].replace(/\./g, ''), 10) * 100 + parseInt(curMatch[2], 10) : null;
    return {
      points: points,
      cents: cents
    };
  },
  extractPointsOnly: function(text) {
    var res = this.parsePointsAndCents(text);
    return res.points;
  },
  extractCentsOnly: function(text) {
    var res = this.parsePointsAndCents(text);
    return res.cents;
  },
  isSmilesOffer: function(text) {
    if (!text || typeof text !== 'string') return false;
    return /10\.000\s+milhas\s+smiles/i.test(text);
  },
  validateOperationalMaxCents: function(cents) {
    // Teto de segurança operacional: R$ 10,00 (1000 centavos inteiros)
    return typeof cents === 'number' && cents > 0 && cents <= 1000;
  }
};
