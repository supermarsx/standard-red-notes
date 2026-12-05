export default {
  syncDiagCopyInformation: 'Copiar informações de diagnóstico',
  syncDiagCopyInProgress: 'A copiar as informações de diagnóstico…',
  syncDiagLastSyncFailure: 'Última falha de sincronização',
  syncDiagLatestHttpFailure: 'Erro HTTP mais recente',
  syncDiagSaveLane: 'Estado da gravação por WebSocket',
  syncDiagLastRound: 'Última tentativa de sincronização',
  syncDiagRound_socket: 'WebSocket',
  syncDiagRound_http: 'HTTP',
  syncDiagRound_failed: 'Falhou',
  syncDiagEarlierEntriesOmitted: 'Entradas anteriores omitidas: {{count, number}}',
  syncDiagRequestHistory: 'Registo dos pedidos de sincronização',
  syncDiagLastConflict: 'Último erro HTTP 409',
  syncDiagConflictUnknown: 'O pedido foi recusado devido a um conflito. O servidor não indicou um motivo reconhecido.',
  syncDiagConflictPending: 'O servidor já está a processar este comando de sincronização.',
  syncDiagConflictDigest:
    'O servidor recusou o comando de sincronização porque a impressão digital guardada difere da do pedido.',
  syncDiagConflictFenceLost:
    'O dispositivo deixou de ter autorização para guardar as alterações colaborativas. As alterações locais continuam pendentes.',
  syncDiagConflictFenceBusy:
    'Outro dispositivo de edição tem neste momento autorização para guardar as alterações colaborativas.',
  syncDiagRequestTimeout: 'O pedido excedeu o tempo limite',
  syncDiagRequestNetworkError: 'Sem resposta HTTP',
  syncDiagRequestDuration: '{{duration, number}} ms',
  syncDiagRequestRetry: 'Voltar a tentar após {{delay, number}} s',
  syncDiagItemReason_sync_conflict: 'A revisão enviada não correspondia à revisão atual no servidor.',
  syncDiagItemReason_uuid_conflict: 'O servidor detetou um conflito no identificador do item.',
  syncDiagItemReason_content_type_error: 'O tipo do item não correspondia ao do item existente.',
  syncDiagItemReason_content_error: 'O servidor rejeitou o conteúdo enviado para o item.',
  syncDiagItemReason_readonly_error: 'O item é só de leitura.',
  syncDiagItemReason_uuid_error: 'O servidor rejeitou o identificador do item.',
  syncDiagItemReason_invalid_server_item: 'Não foi possível validar o item guardado.',
  syncDiagItemReason_shared_vault_snjs_version_error:
    'A aplicação não suporta o protocolo exigido pelo cofre partilhado.',
  syncDiagItemReason_shared_vault_insufficient_permissions_error:
    'A conta não tem permissão para alterar o item do cofre partilhado.',
  syncDiagItemReason_shared_vault_not_member_error: 'A conta já não é membro do cofre partilhado.',
  syncDiagItemReason_shared_vault_invalid_state: 'O estado do cofre partilhado não permite esta alteração.',
  conflictToastTitle: 'Conflito de sincronização',
  conflictToastMessage:
    'Ocorreu um conflito de sincronização. A sua edição e a versão do servidor foram guardadas em cópias separadas. Reveja-as em Definições → Sincronização.',
  conflictRecoveredToastTitle: 'Nota recuperada de um conflito',
  conflictRecoveredToastMessage:
    'Uma nota que estava a editar já não existe. As alterações por guardar foram preservadas numa nova cópia. Encontre-a em Definições → Sincronização.',
  conflictToastReview: 'Rever',
}
