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
  validatePointsFormat: function(text) {
    if (!text || typeof text !== 'string') return false;
    return /^\s*(?:\d{1,3}(?:\.\d{3})+|\d+)\s*(?:pts|pontos)?\s*$/i.test(text.trim());
  }
};
