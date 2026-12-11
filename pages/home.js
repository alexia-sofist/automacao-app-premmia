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
  homePopupCloseButton: 'home-popup-close-button'
};

