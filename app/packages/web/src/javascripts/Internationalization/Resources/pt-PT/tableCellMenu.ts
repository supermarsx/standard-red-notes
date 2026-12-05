const tableCellMenu = {
  tableWidthHeading: 'Largura da tabela',
  tableWidthFitContent: 'Ajustar ao conteúdo',
  tableWidthFixedColumns: 'Colunas fixas',
  tableWidthEqualColumns: 'Colunas iguais',
  tableWidthFitContentHelp:
    'A largura da tabela ajusta-se ao conteúdo até um máximo que mantém a legibilidade. As larguras fixas das colunas funcionam como mínimos. As percentagens precisam de uma largura de tabela definida.',
  tableWidthFullHelp: 'A tabela ocupa toda a largura da nota. As larguras das colunas funcionam como mínimos.',
  tableWidthFixedColumnsHelp:
    'São utilizadas as larguras exatas das colunas. Se definires todas as larguras, a largura da tabela é igual à soma delas. As colunas automáticas ocupam o espaço restante.',
  tableWidthEqualColumnsHelp:
    'Todas as colunas têm a mesma largura. As larguras individuais são guardadas, mas não são utilizadas.',
  tableWidthUnrecognized:
    'Esta versão não reconhece a definição de largura guardada. A tabela é apresentada como «{{method}}» até escolheres outra opção.',
  tableColumnHeading: 'Coluna {{column, number}} de {{total, number}}',
  tableColumnWidthFixed: 'Largura fixa',
  tableColumnWidthPercent: 'Percentagem',
  tableColumnWidthInput: 'Largura ({{unit}})',
  tableColumnWidthRange: 'Entre {{min, number}} e {{max, number}} {{unit}}',
  tableColumnWidthUnrecognized: 'Esta versão não reconhece a largura guardada da coluna. Nenhuma largura é aplicada.',
  tableColumnWidthClamped:
    'A largura guardada estava fora do intervalo permitido. É utilizada a largura de {{value, number}} {{unit}}.',
  tableColumnWidthSuspended: '«{{method}}» está ativa. As larguras individuais são guardadas, mas não são aplicadas.',
  tableColumnWidthIgnored:
    '«{{content}}» ajusta a tabela ao conteúdo. Sem uma largura de referência, as percentagens não são aplicadas. Usa uma largura fixa ou escolhe «{{full}}» ou «{{fixed}}».',
  tableHeadersHeading: 'Cabeçalhos',
  tableHeadersDifferentiated: 'Cabeçalhos diferenciados',
  tableHeadersHelp:
    'Desativar esta opção afeta apenas o aspeto dos cabeçalhos. As linhas e colunas de cabeçalho continuam a ser cabeçalhos nas exportações e para os leitores de ecrã.',
  tableHeadersUnrecognized:
    'Esta versão não reconhece a definição de cabeçalhos guardada. Os cabeçalhos são apresentados de forma diferenciada.',
  tableMergeCells: 'Unir células',
  tableUnmergeCells: 'Separar células unidas',
  tableActionsMenu: 'Menu de ações da tabela',
  tableHeadersAndTable: 'Cabeçalhos e tabela inteira',
  tableRemoveRowHeader: 'Remover o cabeçalho da linha',
  tableAddRowHeader: 'Adicionar cabeçalho à linha',
  tableRemoveColumnHeader: 'Remover o cabeçalho da coluna',
  tableAddColumnHeader: 'Adicionar cabeçalho à coluna',
  tableOpenActionsMenu: 'Abrir menu de ações da tabela',
  tableActionsTitle: 'Ações da tabela',
  tableInsertRowsAbove_one: 'Inserir {{count, number}} linha acima',
  tableInsertRowsBelow_one: 'Inserir {{count, number}} linha abaixo',
  tableInsertColumnsLeft_one: 'Inserir {{count, number}} coluna à esquerda',
  tableInsertColumnsRight_one: 'Inserir {{count, number}} coluna à direita',
  tableInsertRowsAbove_many: 'Inserir {{count, number}} linhas acima',
  tableInsertRowsBelow_many: 'Inserir {{count, number}} linhas abaixo',
  tableInsertColumnsLeft_many: 'Inserir {{count, number}} colunas à esquerda',
  tableInsertColumnsRight_many: 'Inserir {{count, number}} colunas à direita',
  tableInsertRowsAbove_other: 'Inserir {{count, number}} linhas acima',
  tableInsertRowsBelow_other: 'Inserir {{count, number}} linhas abaixo',
  tableInsertColumnsLeft_other: 'Inserir {{count, number}} colunas à esquerda',
  tableInsertColumnsRight_other: 'Inserir {{count, number}} colunas à direita',
}

export default tableCellMenu
