const adminCodexPairing = {
  codexPairInvalidStateOrCode: 'O valor de estado da associação ou o código de autorização é inválido.',
  codexPairCompleteFailed:
    'Não foi possível concluir a associação. Gere uma nova ligação de autorização e tente novamente.',
  codexPairRedirect:
    'O cliente Codex predefinido pode aceitar redirecionamentos apenas para <loopback />. Se recusar o redirecionamento do servidor, cole o código de autorização no passo 3.',
  codexPairSecurity: 'Segurança das credenciais do servidor',
  codexPairSecurityHelp:
    'A associação concede a esta instância uma credencial renovável para a sua conta ChatGPT. Proteja o anfitrião, as cópias de segurança e <encryptionKey />. Limite o acesso a administradores de confiança e desassocie de imediato se suspeitar que o anfitrião ou a chave foram comprometidos.',
  codexPairStatus: 'Estado atual · {{id}}',
  codexPairStatusUnknown: 'Desconhecido',
  codexPairProfiles: 'Utilizada por estes perfis de assistente ou de serviço: {{profiles}}.',
  codexPairGenerateHeading: 'Gerar a ligação de autorização',
  codexPairGenerateHelp:
    'A ligação inclui um valor de estado de utilização única e um desafio PKCE. O verificador permanece cifrado no servidor. A aplicação não recebe tokens de acesso nem de renovação.',
  codexPairIdPlaceholder: 'ID da subscrição (por exemplo, {{example}})',
  codexPairGenerating: 'A gerar…',
  codexPairGenerate: 'Gerar ligação de autorização',
  codexPairIdHelp:
    'Deixe o ID em branco para utilizar {{defaultId}}. Para adicionar outra associação, introduza o ID definido no respetivo perfil de serviço da subscrição.',
  codexPairOpenHeading: 'Abrir a ligação e autorizar',
  codexPairOpenHelp: 'Abra a ligação, inicie sessão no ChatGPT e aprove o acesso.',
  codexPairLinkPrivate: 'Abra a ligação de utilização única num separador separado. O URL está oculto.',
  codexPairOrigin:
    'A autorização abre em <providerOrigin />. Confirme o fornecedor com o operador do servidor antes de iniciar sessão ou aprovar o acesso.',
  codexPairOpen: 'Abrir num novo separador',
  codexPairCheck: 'Verificar associação',
  codexPairFinishHeading: 'Concluir a associação',
  codexPairFinishHelp:
    'Se o redirecionamento regressou a este servidor, a associação é concluída automaticamente. Caso contrário, cole o código de autorização apresentado após iniciar sessão.',
  codexPairPaste: 'Colar código de autorização',
  codexPairCompleting: 'A concluir…',
  codexPairComplete: 'Concluir associação',
  codexPairInvalidId:
    'Use de 1 a 128 letras, algarismos, pontos, sublinhados ou hífenes no ID da subscrição. Comece e termine com uma letra ou um algarismo ASCII (A–Z, a–z, 0–9).',
  codexPairBoundMismatch: 'O servidor não associou o pedido de autorização a este ID de subscrição.',
  codexPairOpenUnsafe: 'Esta ligação já não pode ser aberta em segurança. Gere uma nova ligação.',
  codexPairCodeMissing: 'Cole primeiro o código de autorização.',
  codexPairCodeRejected: 'O servidor rejeitou o código de associação.',
  codexPairPaired: 'Subscrição ChatGPT associada.',
  codexPairUnpaired: 'Subscrição desassociada.',
  codexPairConfirm: 'Desassociar a subscrição «{{id}}»?',
  codexPairTimeout:
    'A associação excedeu o tempo limite. Termine o início de sessão no ChatGPT e depois verifique a associação ou cole o código de autorização.',
}

export default adminCodexPairing
