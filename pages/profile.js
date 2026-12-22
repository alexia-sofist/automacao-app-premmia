/**
 * Page Object: Profile (Perfil do Usuário e Modal de Logout)
 * Centraliza os seletores da tela de Perfil do usuário e do modal de logout no aplicativo Premmia.
 * Seletores técnicos comprovados via hierarquia real capturada pelo Maestro MCP.
 */

output.profile = {
  // Acesso ao Dev Menu na tela de Perfil do usuário autenticado
  devMenuButton: 'profile-dev-menu-button',

  // Botão padrão de retorno no cabeçalho
  headerBackButton: 'header-back-icon-button',

  // Opção Sair na tela de Perfil do usuário autenticado
  logoutButton: 'profile-logout-button',

  // Modal de confirmação de encerramento de sessão
  logoutModalTitle: '.*Tem certeza.*',
  logoutModalMessage: '.*Deseja realmente sair.*',
  logoutModalBackButton: 'profile-logout-modal-back-button',
  logoutModalConfirmButton: 'profile-logout-modal-confirm-button'
};
