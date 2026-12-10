const signInFlows = {
  signInInvalidCredentials: 'Endereço de e-mail ou palavra-passe inválidos.',
  signInValidEmail: 'Introduza um endereço de e-mail válido.',
  signInContinueTo: 'para continuar para {{name}}.',
  signInNoAccount: 'Ainda não tem uma conta?',
  signInFailed: 'Não foi possível iniciar sessão. Tente novamente.',
  signInInProgress: 'Já existe um pedido de início de sessão em curso.',
  signInRateLimited: 'Demasiados pedidos. Aguarde alguns minutos e tente novamente.',
  networkAddressBlocked: 'O administrador do servidor bloqueou o seu endereço de rede.',
  signInClientUpdateRequired: 'Atualize a aplicação antes de iniciar sessão.',
  signInPasscodeRequired: 'Introduza o código de acesso da aplicação para iniciar sessão na sua conta.',
  signInIncorrectMfa: 'O código de autenticação de dois fatores está incorreto. Tente novamente.',
  signInSessionRestored: 'A sua sessão foi restabelecida.',
  signInMagicLinkDeliveryFailed:
    'Não foi possível enviar o código de verificação por e-mail. Tente novamente mais tarde ou contacte o administrador do servidor.',
  signInMagicLinkUnavailable:
    'Não é possível iniciar sessão por e-mail porque o envio de e-mails não está configurado.',
  signInMagicLinkAddressRequired: 'Introduza um endereço de e-mail para pedir um código de verificação.',
  signInCanceled: 'O início de sessão foi cancelado.',
  signInDenied: 'Um dos seus dispositivos de confiança recusou este início de sessão.',
  signInSuspended: 'Esta conta foi suspensa. Contacte um administrador.',
  signInConfirmEmail:
    'Confirme o endereço de e-mail antes de iniciar sessão. Procure na caixa de entrada a ligação de confirmação.',
  signInUpdateApp: 'Atualize a aplicação para iniciar sessão neste tipo de conta mais recente.',
  signInOldProtocol: 'Esta aplicação já não suporta a versão de cifragem da sua conta.',
  signInUnsupportedBrowser:
    'Este navegador não consegue derivar as chaves da conta em segurança num tempo razoável. Inicie sessão num navegador atualizado com mais capacidades de segurança.',
  signInInsecureParameters:
    'O início de sessão foi bloqueado porque o servidor devolveu parâmetros de palavra-passe inseguros.',
  signInSignOutFirst: 'Termine a sessão da conta atual antes de voltar a tentar.',
  signInStrictVersion:
    'O início de sessão estrito espera a versão {{latestVersion}}, mas o servidor indicou a versão {{reportedVersion}}. Para continuar, desative o início de sessão estrito e tente novamente.',
  signInRecoveryBack: 'Voltar ao início de sessão',
  signInRecoveryCode: 'Código de recuperação da conta',
  signInRecoveryConfirmPassword: 'Confirmar nova palavra-passe',
  signInRecoveryEntry: 'Recuperar a conta com um código de recuperação',
  signInRecoveryFailed: 'Não foi possível concluir a recuperação da conta.',
  signInRecoveryFieldsRequired:
    'Introduza o código de recuperação da conta, uma nova palavra-passe forte e a respetiva confirmação.',
  signInRecoveryHeading: 'Recuperar conta',
  signInRecoveryInvalidCode: 'O código de recuperação da conta é inválido.',
  signInRecoveryLocalRollbackFailed:
    'O servidor restaurou as credenciais anteriores, mas não foi possível restaurar a cifragem local neste dispositivo. Guarde as credenciais antigas e mantenha a sessão iniciada até a sincronização ser concluída.',
  signInRecoveryLocalSetupIncomplete: 'Iniciou sessão, mas a configuração local da conta não foi concluída.',
  signInRecoveryMinimum: 'Comprimento mínimo da nova palavra-passe: {{minimum, number}} carateres.',
  signInRecoveryMismatch: 'A nova palavra-passe e a confirmação não coincidem.',
  signInRecoveryNewPassword: 'Nova palavra-passe forte',
  signInRecoveryPasscodeRequired:
    'Introduza o código de acesso da aplicação para concluir a alteração das credenciais da conta.',
  signInRecoveryPasswordChangedWithoutCode:
    'A palavra-passe foi alterada. Volte a ativar a recuperação da conta nas definições de Segurança.',
  signInRecoveryPasswordRetry: 'Volte a tentar alterar a palavra-passe nas definições de Segurança.',
  signInRecoveryPasswordUnchanged: 'Tem sessão iniciada, mas a palavra-passe não foi alterada.',
  signInRecoveryProgress: 'A recuperar a conta…',
  signInRecoveryReenable: 'Não foi possível criar um código de recuperação de substituição.',
  signInRecoveryReplacementWarning:
    'A palavra-passe foi alterada. O código anterior deixou de funcionar e o novo é mostrado uma única vez.',
  signInRecoveryRollbackRejected:
    'As credenciais foram alteradas, mas a sincronização das chaves falhou e não foi possível restaurar as credenciais anteriores em segurança. Continue a utilizar as novas credenciais e mantenha a sessão iniciada até a sincronização ser concluída.',
  signInRecoveryRollbackUnconfirmed:
    'O servidor não confirmou o restauro das credenciais anteriores. Guarde ambos os conjuntos de credenciais e mantenha a sessão iniciada até verificar a sincronização e o início de sessão.',
  signInRecoverySignInFailed: 'Não foi possível iniciar sessão através da recuperação da conta.',
  signInRecoverySubmit: 'Recuperar conta e alterar palavra-passe',
  signInRecoveryTrustWarning:
    'O código de recuperação pode decifrar as chaves da conta sem ligação à Internet. A autenticação multifator continua a proteger o início de sessão no servidor. Utilize o código apenas num dispositivo de confiança.',
  signInRecoveryUnavailable: 'A recuperação da conta está indisponível.',
  mfaRecoveryCopied: 'O código de recuperação foi copiado para a área de transferência.',
  mfaRecoveryHelp:
    'Utilize este código para iniciar sessão se perder o acesso ao dispositivo ou à aplicação de autenticação de dois fatores. Guarde-o num local seguro fora da conta.',
  mfaRecoveryLoading: 'A carregar o código de recuperação…',
  mfaRecoveryRetrieveFailed: 'Não foi possível obter o código de recuperação. Tente novamente.',
  mfaRecoveryShow: 'Mostrar código de recuperação',
  mfaRecoveryTitle: 'Guardar o código de recuperação',
}

export default signInFlows
