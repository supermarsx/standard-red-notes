const serverAccessKey = {
  serverAccessKeyTitle: 'Chave de acesso ao servidor',
  serverAccessKeyHelp:
    'Alguns servidores autoalojados exigem uma <strong>chave de acesso ao servidor</strong> partilhada para responder. Se o operador do servidor lhe forneceu uma chave, introduza-a aqui para se ligar a partir deste dispositivo.',
  serverAccessKeyPrivacy:
    'Esta chave controla o acesso à instância do servidor. Não é a palavra-passe da conta e não fornece proteção de ponta a ponta. As notas continuam cifradas de ponta a ponta. A chave fica neste dispositivo e é enviada num cabeçalho do pedido.',
  serverAccessKeyForDevice: 'Chave para este dispositivo',
  serverAccessKeyPlaceholder: 'Introduza a chave de acesso ao servidor',
  serverAccessKeyConfigured:
    'Está configurada uma chave de acesso ao servidor neste dispositivo, que é enviada com cada pedido.',
  serverAccessKeyUnconfigured:
    'Não há uma chave de acesso ao servidor configurada. Deixe o campo vazio se o servidor não exigir uma chave.',
  serverAccessKeySaved:
    'A chave de acesso ao servidor foi guardada neste dispositivo. Será incluída nos novos pedidos.',
  serverAccessKeyCleared: 'A chave de acesso ao servidor foi removida deste dispositivo.',
}

export default serverAccessKey
