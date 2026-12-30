/**
 * Page Object: Profile (Perfil do Usuário e Modal de Logout)
 * Centraliza os seletores da tela de Perfil do usuário e do modal de logout no aplicativo Premmia.
 * Seletores técnicos comprovados via hierarquia real capturada pelo Maestro MCP.
 */

output.profile = {
  // Acesso ao Dev Menu na tela de Perfil do usuário autenticado
  devMenuButton: 'profile-dev-menu-button',

  // Botão padrão de retorno e fechamento no cabeçalho
  headerBackButton: 'header-back-icon-button',

  // Botão de fechamento X da tela de Perfil (comprovado via hierarquia real Maestro MCP)
  profileCloseButton: '88%,8%',

  // Identificação e avatar do usuário no Perfil (comprovados via hierarquia real MCP)
  userAvatarInitials: 'profile-user-highlight-avatar-initials-text',
  userAvatarEditButton: 'profile-user-highlight-edit-avatar-button',
  greetingPattern: '(?i)^Oi, .*',

  // Componentes variáveis do perfil do usuário recém-cadastrado (comprovados via hierarquia real MCP)
  favoriteGasStationCard: 'favorite-gas-station-card-root-container',
  favoriteGasStationLeftLabel: 'favorite-gas-station-card-left-label-text',
  favoriteGasStationLeftText: '(?i)^Posto preferido$',
  favoriteGasStationRightLabel: 'favorite-gas-station-card-right-label-text',
  favoriteGasStationRightText: '(?i)^Escolha um posto$',

  couponsCard: 'coupons-card-root-container',
  couponsLeftLabel: 'coupons-card-left-label-text',
  couponsLeftText: '(?i)^Cupons$',
  couponsRightLabel: 'coupons-card-right-label-text',
  couponsRightText: '(?i)^Não há cupons disponíveis$',

  notificationBannerCard: 'profile-notification-banner-card',
  notificationBannerText: '(?i)^Cadastre seu cartão de crédito agora e ganhe tempo na hora de pagar$',

  // Funcionalidades e itens de menu do Perfil (comprovados via hierarquia real MCP)
  myDataMenuItem: 'profile-menu-my-data-list-item',
  myDataText: '(?i)^Meus dados$',
  myVehiclesMenuItem: 'profile-menu-my-vehicles-list-item',
  myVehiclesText: '(?i)^Meus veículos$',
  pointsExtractMenuItem: 'profile-menu-points-extract-list-item',
  pointsExtractText: '(?i)^Extrato de pontos e saldo$',
  paymentsMenuItem: 'profile-menu-payments-list-item',
  paymentsText: '(?i)^Pagamentos$',
  notificationText: '(?i)^Notificaç[aã]o$',

  // Seções de suporte e canais de atendimento
  helpSectionTitle: '(?i)^Precisa de ajuda\\?$',
  helpCenterItem: '(?i)^Central de ajuda$',
  supportChannelsTitle: '(?i)^Nossos canais de atendimento$',

  // Telefones de atendimento e descrições associadas
  phoneCapitaisNumber: '(?i).*4090-1337.*',
  phoneCapitaisDescription: '(?i).*Capitais e Regiões Metropolitanas.*',
  phoneDemaisNumber: '(?i).*0800-770-1337.*',
  phoneDemaisDescription: '(?i).*Demais localidades.*',

  // Canais digitais
  whatsAppText: '(?i)^WhatsApp$',
  emailText: '(?i)^E-mail$',

  // Opção Sair na tela de Perfil do usuário autenticado
  logoutButton: 'profile-logout-button',
  logoutText: '(?i)^Sair$',

  // Modal de confirmação de encerramento de sessão
  logoutModalTitle: '.*Tem certeza.*',
  logoutModalMessage: '.*Deseja realmente sair.*',
  logoutModalBackButton: 'profile-logout-modal-back-button',
  logoutModalConfirmButton: 'profile-logout-modal-confirm-button'
};
