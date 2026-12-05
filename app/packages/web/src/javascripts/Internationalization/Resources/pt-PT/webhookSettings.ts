const webhookSettings = {
  webhookTitle: 'Webhooks',
  webhookDescription:
    'Ligue o Standard Red Notes a ferramentas como o n8n, o Zapier e o Typeform ou a um serviço seu. Para cada evento subscrito, o servidor envia um pedido HTTP POST com identificadores, marcas temporais e metadados. O conteúdo decifrado das notas permanece na aplicação.',
  webhookSignatureHelp:
    'Cada envio inclui uma assinatura HMAC-SHA256 no cabeçalho <headerName />, no formato <signatureFormat />. Verifique a assinatura com o segredo apresentado ao criar o webhook.',
  webhookCreate: 'Criar um webhook',
  webhookTargetUrl: 'URL de destino',
  webhookEvents: 'Eventos',
  webhookEventsHelp: 'Escolha os eventos a enviar para este webhook.',
  webhookGlobal: 'Global (todos os utilizadores)',
  webhookGlobalHelp: 'Um webhook global recebe eventos correspondentes de todas as contas neste servidor.',
  webhookCopySecret: 'Copie agora o segredo de assinatura do webhook',
  webhookCopySecretHelp:
    'Guarde este segredo e utilize-o para verificar o cabeçalho <headerName />. O segredo só é apresentado uma vez. Se o perder, elimine o webhook e crie outro.',
  webhookList: 'Os seus webhooks',
  webhookEmpty: 'Não tem webhooks.',
  webhookNoEvents: 'Sem eventos',
  webhookCreatedOn: 'Criado em {{date}}',
  webhookInvalidUrl: 'Introduza um URL HTTP ou HTTPS válido para o destino do webhook.',
  webhookMissingEvents: 'Selecione pelo menos um evento.',
  webhookCreateInvalid: 'O servidor rejeitou o webhook. Verifique o URL de destino e os eventos selecionados.',
  webhookCreateFailed: 'Não foi possível criar o webhook.',
  webhookMissingSecret: 'O servidor não devolveu um segredo de assinatura.',
  webhookDeleteTitle: 'Eliminar webhook',
  webhookDeletePrompt: 'Eliminar este webhook? O envio de eventos para este destino será interrompido de imediato.',
  webhookDeleteFailed: 'Não foi possível eliminar o webhook.',
  webhookLoadFailed: 'Não foi possível carregar os seus webhooks.',
  webhookItemCreated: 'Foi criada uma nota ou outro elemento',
  webhookItemUpdated: 'Foi atualizada uma nota ou outro elemento',
  webhookItemDeleted: 'Foi eliminada uma nota ou outro elemento',
  webhookUserLogin: 'Um utilizador iniciou sessão',
  webhookSessionRevoked: 'Uma sessão foi revogada ou terminada',
  webhookAdminAction: 'Um administrador executou uma ação',
  webhookEventLabel: '{{event}} — {{description}}',
}

export default webhookSettings
