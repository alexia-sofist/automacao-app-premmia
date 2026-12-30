/**
 * Page Object: Home (Sessão Autenticada)
 * Centraliza os seletores da tela Home do usuário autenticado no aplicativo Premmia.
 * Seletores técnicos comprovados via hierarquia real capturada pós-login (04/12/2026).
 */

output.home = {
  // Indicador de container da tela Home (comprovado via hierarquia)
  homeHeaderContainer: 'home-header-container',

  // Indicador de perfil e sessão autenticada (comprovado via hierarquia)
  profileHeaderAvatarButton: 'profile-header-avatar-button',
  authenticatedIndicator: 'profile-header-avatar-button',

  // Modal promocional exibido na Home (comprovados via hierarquia)
  homePopupModal: 'home-popup-modal',
  homePopupCloseButton: 'home-popup-close-button',

  // Seção de geolocalização e postos na Home
  nearestStationSectionTitle: '.*Posto mais próximo de você.*',
  seeMapButtonText: '.*Ver mapa.*',
  routeButtonText: '.*Traçar rota.*',

  // Estados de geolocalização na Home (textos de prompt)
  multipleStationsPromptTitle: '.*Em qual posto você está\\?.*',
  singleStationPromptTitle: '.*Você está no posto.*',

  // Nomes de postos esperados nos cenários de geolocalização
  stationBracarenseTeste: '(?i).*Bracarense.*teste.*',
  stationPostoBrasil: '.*Posto Brasil.*',
  stationPostoSCristovao: '(?i).*Posto S\\.?.*Crist[oó]v[aã]o.*',

  // Botões de pagamento na Home
  payAtStationButtonText: '.*Pagar neste posto.*',
  singleStationPayButton: 'home-gas-station-pay-button',
  singleStationPayButtonText: '.*Pagar.*',
  bottomBarPayButton: 'tab-bar-stations',
  bottomBarPayButtonText: '^Pagar$',

  // Saldo de pontos e navegação inferior na Home (comprovados via hierarquia real MCP)
  homePointsButton: 'home-header-points-button',
  homePointsButtonText: 'Saldo de pontos',
  homePointsValueText: 'home-header-points-button-value-text',
  homePointsCard: 'home-header-points-button',
  homePointsCardText: 'Saldo de pontos',
  homePointsBalanceText: 'Saldo de pontos',
  bottomBarHomeButton: 'tab-bar-home',
  bottomBarHomeButtonText: '^In[ií]cio$',
  bottomBarTrocarButton: 'tab-bar-loyalty',
  bottomBarTrocarButtonText: '^Trocar$'
};

