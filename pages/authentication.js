/**
 * Page Object: Authentication
 * Centraliza os seletores das telas de identificação por CPF, autenticação por senha
 * e etapa de confirmação de conta (2FA).
 */
output.authentication = {
  // Tela de Identificação por CPF
  cpfInput: 'input-cpf-signin-text-input',
  continueButton: 'Continuar',
  cpfLabel: 'CPF',
  cpfError: '.*CPF inv.*lido\\.',

  // Tela de Autenticação por Senha (comprovados via hierarquia)
  passwordTitle: 'Agora, digite sua senha',
  passwordInput: 'signin-password-text-input',
  passwordToggleVisibility: 'signin-password-text-input-icon-right',
  forgotPasswordButton: 'Esqueceu a senha\\?',

  // Modal de Erro de Senha Incorreta (Cenário 07)
  invalidPasswordModalTitle: '.*N.*o foi poss.*vel efetuar o login.*',
  invalidPasswordModalButton: '.*Ok, entendi.*',

  // Tela de Confirmação de Conta / 2FA Pós-Login (comprovados via hierarquia)
  twoFactorTitle: '.*Por onde voc.* quer receber o c.*digo pra confirmar a conta.*',
  twoFactorOptionSms: 'SMS',
  twoFactorOptionEmail: 'E-mail',
  twoFactorCancelButton: 'Cancelar',

  // Modal de Confirmação de Cancelamento do 2FA (identificados visualmente no dispositivo, pendentes de validação prática)
  twoFactorCancelModalTitle: '.*Deseja cancelar.*',
  twoFactorCancelModalConfirmButton: 'Confirmar',
  twoFactorCancelModalBackButton: 'Voltar',

  // Tela de Confirmação de Código SMS (comprovados via hierarquia)
  otpCodeInput: 'code-confirmation-email-text-input',
  otpContinueButton: 'otp-code-continue-button',
  otpSubmitInfoText: 'otp-code-text-submit-info-text',
  otpExpirationTimer: 'otp-code-text-expiration-timer-text',
  otpCancelButton: 'input-template-cancel-button',
  otpBackButton: 'header-back-icon-button',
  otpInvalidCodeError: '.*C.*digo inv.*lido.*'
};
