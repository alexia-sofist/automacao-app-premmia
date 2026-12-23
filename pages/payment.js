/**
 * Page Object: Payment (Jornada de Pagamento e Abastecimento)
 * Centraliza os seletores da jornada de pagamento no aplicativo Premmia.
 * Seletores técnicos comprovados via hierarquia real capturada pelo Maestro MCP (15/12/2026).
 */

output.payment = {
  // Posto próximo na Home autenticada
  nearestGasStationContainer: 'nearest-gas-station-user-container',
  gasStationCardTitle: 'home-gas-station-card-title-.*',
  payAtStationButton: 'home-gas-station-pay-selected-button',
  seeMapLink: 'home-gas-station-header-see-map-link',

  // Jornada manual de abastecimento
  manualHomeStationName: '(?i)^(?:Posto\\s+)?S\\.?\\s*Crist[oó]v[aã]o\\s*$',

  // Modal de seleção de serviços
  serviceSelectionTitle: '(?i)^O que voc[eê] deseja pagar\\?$',
  fuelServiceOption: '(?i)^Abastecimento$',

  // Estados válidos após acionamento do pagamento na Home
  manualPaymentEntryTitle: '(?i).*(?:O que voc[eê] deseja pagar\\?|Selecione um produto).*',

  // Estados possíveis após confirmação da restrição ao PIX
  pixOutcomeTitle: '(?i)^(?:Sentimos muito|Finalizar pagamento)$',
  checkoutPixText: '(?i)^Pix$',

  // Seleção de Produtos / Combustíveis
  selectFuelTitle: '.*Selecione um produto.*',
  selectFuelPromptText: '.*Você está no posto.*',
  selectFuelGasStationName: 'manual-select-fuel-gas-station-name-text',
  selectFuelHeaderCancelButton: 'manual-select-fuel-header-cancel-button',
  selectFuelContinueButton: 'manual-select-fuel-continue-button',

  // Padrão estrutural estrito para containers de produtos (apenas IDs que terminam com número)
  // Restringe aos containers clicáveis de produto, evitando colisão com os radio buttons internos
  selectFuelItemContainerPattern: 'manual-select-fuel-item-\\d+$',
  selectFuelItemRadioPattern: 'manual-select-fuel-item-\\d+-radio$',

  // Tela de Preenchimento de Valor
  amountTitle: '.*Adicione um valor.*',
  amountPromptText: '.*Você está no posto.*',
  amountGasStationName: 'manual-supply-amount-gas-station-name-text',
  amountInput: 'manual-supply-amount-input-text-input',
  amountContinueButton: 'manual-supply-amount-continue-button',
  amountCancelButton: 'manual-supply-amount-cancel-button',
  amountBackButton: 'header-back-icon-button',

  // Atalhos de valor na Tela de Valor
  shortcutButton5: 'manual-supply-amount-shortcut-button-5',
  shortcutButton10: 'manual-supply-amount-shortcut-button-10',
  shortcutButton20: 'manual-supply-amount-shortcut-button-20',
  shortcutButton50: 'manual-supply-amount-shortcut-button-50',
  shortcutButton100: 'manual-supply-amount-shortcut-button-100',

  // Modal de Limite de Pagamento Excedido (> R$ 6.000,00)
  securityModalTitle: '.*Valor acima do limite.*',
  securityModalMessage: '.*Para sua segurança.*',
  securityModalHelpCenter: '.*Central de Ajuda.*',
  securityModalConfirmButton: 'payment-security-drawer-confirm-button',
  securityModalBackdrop: 'bottom-sheet-backdrop-button',

  // Modal / Card Informativo de Restrição PIX (De R$ 3.000,01 até R$ 6.000,00)
  // Regra de negócio confirmada:
  // - Até R$ 3.000,00: avanço direto ao checkout.
  // - De R$ 3.000,01 até R$ 6.000,00: card informativo de restrição ao PIX.
  // - Acima de R$ 6.000,00: modal de limite máximo excedido.
  pixRestrictionModalTitle: '.*Importante!.*',
  pixRestrictionModalMessage: '.*ser.* permitido efetuar o pagamento apenas com PIX.*',
  pixRestrictionModalConfirmButton: 'payment-security-drawer-confirm-button',
  pixRestrictionModalConfirmButtonText: 'Ok, entendi',

  // Modal de Indisponibilidade de PIX no Posto (Cenários Negativos 23 e 24)
  pixUnavailableModalTitle: '^Sentimos muito$',
  pixUnavailableModalMessage: '.*Esse posto não permite pagamento via Pix.*',
  pixUnavailableModalInstruction: '(?s).*Para continuar,\\s*faça o pagamento diretamente com o frentista\\s*e informe seu CPF para pontuar no Premmia.*',
  pixUnavailableModalConfirmButtonText: '^Ok, entendi$',

  // Tela de Destino: Finalizar Pagamento (Checkout / Resumo)
  checkoutTitle: '.*Finalizar pagamento.*',
  checkoutHeaderBackButton: 'header-back-icon-button',
  checkoutHeaderCancelButton: 'checkout-header-cancel-button',
  checkoutOrderSummary: 'order-summary',
  checkoutOrderSummaryTitle: '^Sua compra$',
  checkoutOrderItemTitle: 'order-item-0-title',
  checkoutOrderItemValue: 'order-item-0-value-text',
  checkoutTotalText: 'checkout-footer-total-text',
  checkoutPayButton: 'checkout-footer-pay-button',
  checkoutPaymentMethodItem: 'payment-method-item-container',
  checkoutPaymentMethodButton: 'payment-method-item-button',
  checkoutPaymentMethodMiddleContent: 'payment-method-item-middle-content-container',
  checkoutPaymentMethodChangeButton: 'payment-method-item-change-method-button',
  checkoutVoucherSwitch: 'voucher-switch',

  // Modal de Confirmação de Cancelamento do Checkout (Cenário 29)
  checkoutCancelConfirmationTitle: '.*Tem certeza que deseja cancelar.*',
  checkoutCancelConfirmationNegativeButton: '^Não$',
  checkoutCancelConfirmationPositiveButton: '^Sim, cancelar$',

  // Tela de Seleção de Meios de Pagamento (Alterar Meio de Pagamento)
  paymentMethodsTitle: '(?i)^Meios de pagamento$',
  paymentMethodsSubtitle: '(?i)^Escolha um meio de pagamento$',
  paymentMethodItemCreditCard: 'payment-method-item-credit-card',
  paymentMethodItemCreditCardRadio: 'payment-method-item-credit-card-radio',
  paymentMethodsContinueButton: 'payment-methods-stack-button',

  // Tela de Confirmação e Sucesso do Pagamento
  paymentSuccessContainer: 'success-template-container',
  paymentSuccessTitle: 'checkout-success-title',
  paymentSuccessCloseButton: 'checkout-success-close-button',

  // Modais Condicionais Pós-Pagamento
  rewardModalTitle: '(?i).*caixas para abrir.*',
  rewardModalDismissButton: 'bottom-drawer-action-button-0',
  rewardModalDismissButtonText: '(?i)^Agora n[aã]o$',
  ratingModalTitle: '(?i)^Gostaria de avaliar\\?$',
  ratingModalDismissButton: 'bottom-drawer-action-button-0',
  ratingModalDismissButtonText: '(?i)^N[aã]o,\\s*obrigado$',

  // Funções Utilitárias de Identificação Literal e Validação Estrita do Cartão de Teste
  escapeCardReference: function(ref) {
    if (!ref || typeof ref !== 'string') return '';
    return ref.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  },
  formatCardPattern: function(ref) {
    if (!ref || typeof ref !== 'string') return '';
    return '^(?i)' + ref.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$';
  },
  validateCardReferenceFormat: function(ref) {
    if (!ref || typeof ref !== 'string') return false;
    var trimmed = ref.trim();
    if (/\b\d{13,19}\b/.test(trimmed)) return false;
    return /^[A-Za-z0-9]+(?:\s+[A-Za-z0-9]+)*\*\d{4}$/.test(trimmed);
  }
};
