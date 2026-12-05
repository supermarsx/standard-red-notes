const trustedDeviceSettings = {
  trustedDevicesTitle: 'Dispositivos de confiança',
  trustedDevicesHelp:
    'Até a confiança expirar, este navegador pode iniciar sessão sem o pedido da aplicação de autenticação. A palavra-passe da conta continua a ser necessária para iniciar sessão e desbloquear dados cifrados.',
  trustedDevicesExpiryHelp:
    'Ao revogar a confiança, o dispositivo terá de usar a autenticação de dois fatores no próximo início de sessão. A confiança também expira após o período definido pelo servidor.',
  trustedDeviceCurrent: 'Este dispositivo',
  trustedDeviceCurrentTrusted:
    'Este dispositivo é de confiança. Pode ignorar o pedido da aplicação de autenticação até a confiança expirar.',
  trustedDeviceCurrentHelp:
    'Marque este navegador como de confiança para que possa ignorar o pedido da aplicação de autenticação em futuros inícios de sessão.',
  trustedDeviceTrust: 'Confiar neste dispositivo',
  trustedDevicesList: 'Os seus dispositivos de confiança',
  trustedDevicesEmpty: 'Não tem dispositivos de confiança.',
  trustedDevicesLoadFailed: 'Não foi possível carregar os seus dispositivos de confiança.',
  trustedDeviceDates:
    'Marcado como de confiança: {{trusted}} · Última utilização: {{lastUsed}} · Validade: {{expires}}',
  trustedDeviceRevokePrompt:
    'Revogar a confiança neste dispositivo? No próximo início de sessão, terá de completar a autenticação de dois fatores.',
  trustedDeviceRevokeTitle: 'Revogar confiança neste dispositivo',
  trustedDeviceRevokeFailed: 'Não foi possível revogar a confiança neste dispositivo.',
  trustedDeviceCreateFailed: 'Não foi possível confiar neste dispositivo.',
  trustedDeviceCreated: 'Este dispositivo é agora de confiança para a autenticação de dois fatores.',
  signInApprovalBrowserOnOs: '{{browser}} em {{os}}',
  signInApprovalUnknownBrowser: 'Navegador desconhecido',
  signInApprovalUnknownIp: 'IP desconhecido',
  signInApprovalsTitle: 'Pedidos de início de sessão pendentes',
  signInApprovalsHelp:
    'Analise os pedidos de início de sessão de dispositivos em que ainda não confia. Aprove apenas os que reconhece. Ao aprovar, permite que o dispositivo passe a etapa de autenticação de dois fatores. Os pedidos expiram rapidamente.',
  signInApprovalsEmpty: 'Não há pedidos de início de sessão pendentes.',
  signInApprovalDetails: '{{ip}} · Pedido: {{date}}',
  signInApprovalDeny: 'Recusar',
  signInApprovalFailed: 'Não foi possível responder ao pedido de início de sessão.',
  signInApprovalApproved: 'Início de sessão aprovado. O outro dispositivo pode agora concluir o início de sessão.',
  signInApprovalDenied: 'Início de sessão recusado. O outro dispositivo foi bloqueado.',
  signInApprovalNoticeTitle: 'Novo início de sessão à espera da sua aprovação',
  signInApprovalNotice: '{{device}} ({{ip}}) está a tentar iniciar sessão na sua conta e aguarda a sua aprovação.',
  signInApprovalReview: 'Analisar',
}

export default trustedDeviceSettings
