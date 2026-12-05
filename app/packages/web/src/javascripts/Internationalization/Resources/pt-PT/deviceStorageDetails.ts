const deviceStorageDetails = {
  deviceStorageIntro:
    'Veja o que ocupa espaço neste dispositivo. A aplicação analisa as bases de dados locais encriptadas e a cache offline em segundo plano e contabiliza o espaço ocupado em disco.',
  deviceStorageTotal: 'Utilização total',
  deviceStorageOver:
    'A utilização excede o limite definido. Liberte espaço ou aumente o limite abaixo. Pode continuar a guardar e sincronizar.',
  deviceStorageUsedOfCap: '{{used}} utilizados do limite de {{cap}} ({{percent}})',
  deviceStorageUsedOfQuota: '{{used}} utilizados de {{quota}} disponíveis ({{percent}})',
  deviceStorageUsed: '{{used}} utilizados',
  deviceStorageApproaching:
    'Já utilizou {{percent}} do limite de armazenamento. Liberte espaço ou aumente o limite abaixo.',
  deviceStorageEstimateUnavailable: 'Este navegador não consegue estimar a utilização do armazenamento.',
  deviceStorageMaximum: 'Utilização máxima do armazenamento',
  deviceStorageMaximumHelp:
    'Defina um limite indicativo para este dispositivo. Receberá um aviso ao aproximar-se do limite ou ao ultrapassá-lo, e poderá continuar a guardar e sincronizar. Sem limite, a aplicação usa a quota do navegador para comparação.',
  deviceStorageUnlimited: 'Sem limite',
  deviceStorageCustomAmount: 'Valor do limite de armazenamento personalizado',
  deviceStorageCustomUnit: 'Unidade do limite de armazenamento personalizado',
  deviceStorageCurrentLimit: 'Limite atual: {{cap}}.',
  deviceStorageBreakdown: 'Detalhes por origem',
  deviceStorageCalculating: 'A calcular…',
  deviceStorageBreakdownUnavailable:
    'A aplicação não consegue analisar o armazenamento local neste navegador. O total estimado aparece acima, quando disponível.',
  deviceStorageScanning: 'A analisar o armazenamento local…',
  deviceStorageEmpty: 'O armazenamento local ainda não foi medido.',
  deviceStorageItemCount: 'Itens: {{count, number}}',
  deviceStorageItemsByType: 'Itens por tipo',
  deviceStorageTypeSummary: '{{bytes}} utilizados na base de dados de itens · {{items}}',
  deviceStorageStoredType: 'Tipo armazenado',
  deviceStorageLargest: 'Itens maiores',
  deviceStorageLargestHelp:
    'Selecione os itens maiores deste dispositivo para os exportar no formato nativo num ficheiro ZIP ou para os gerir individualmente.',
  deviceStorageSelectExport: 'Selecione pelo menos um item a exportar.',
  deviceStorageExporting: 'A exportar…',
  deviceStorageExportSelected: 'Exportar seleção ({{count, number}})',
  deviceStorageNothingToExport: 'Ainda não existem itens armazenados para exportar.',
  deviceStorageExportAll: 'Exportar todos ({{count, number}})',
  deviceStorageProtectedRecord: 'Registo protegido da aplicação',
  deviceStorageDeleteItem: 'Eliminar item',
  deviceStorageConfirmDeleteLocal:
    'Eliminar permanentemente «{{name}}»? Esta ação é irreversível. Este item está armazenado apenas neste dispositivo.',
  deviceStorageConfirmDeleteSynced:
    'Eliminar permanentemente «{{name}}»? Esta ação é irreversível. A eliminação será sincronizada com a conta e os outros dispositivos.',
  deviceStorageSourceItems: 'Base de dados de itens',
  deviceStorageSourceCache: 'Cache da aplicação',
  deviceStorageSourceSettings: 'Definições locais',
  deviceStorageSourceOtherDatabases: 'Outras bases de dados',
  deviceStorageSourceOverhead: 'Sistema e sobrecarga',
  deviceStorageSourceShell: 'Cache · aplicação offline',
  deviceStorageSourceFonts: 'Cache · tipos de letra',
  deviceStorageSourceImages: 'Cache · imagens',
  deviceStorageSourceRuntime: 'Cache · recursos de execução',
  deviceStorageSourceDownloaded: 'Transferências em cache',
  deviceStorageSourceKeychain: 'Porta-chaves de encriptação',
  deviceStorageSourceSearch: 'Índice de pesquisa',
  deviceStorageNamedCache: 'Cache · {{name}}',
  deviceStorageNamedDatabase: 'Base de dados · {{name}}',
  deviceStorageSourceOverheadHelp:
    'Sobrecarga do IndexedDB e armazenamento gerido pelo navegador, como o registo do service worker e o preenchimento da cache, que a aplicação não consegue medir separadamente.',
}

export default deviceStorageDetails
