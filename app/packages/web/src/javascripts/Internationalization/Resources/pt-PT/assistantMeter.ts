const assistantMeter = {
  assistantMeterUnavailable: 'Indisponível',
  assistantMeterUnlimitedValue: '{{used}} / Sem limite',
  assistantMeterUnavailableDetail: '{{label}}: utilização indisponível',
  assistantMeterUnlimitedDetail: '{{label}}: {{used}} tokens utilizados / Sem limite',
  assistantMeterLimitedDetail: '{{label}}: {{value}} tokens ({{percent}})',
  assistantMeterWindowLabel: 'Utilização de tokens de IA — {{label}}',
  assistantMeterResetIn: 'começa a libertar capacidade daqui a {{duration}}',
  assistantMeterNotReported: 'não indicado',
  assistantMeterLastCall: 'Última chamada · Entrada {{input}} · Saída {{output}}',
  assistantMeterChat: 'Esta conversa · Entrada {{input}} · Saída {{output}}',
  assistantMeterReportedCalls: '{{reported, number}}/{{total, number}} chamadas com dados',
  assistantMeterContext: 'Contexto de entrada · {{input}} / {{limit}}{{percent}}',
  assistantMeterContextUnknown: 'Contexto de entrada · {{input}} · limite não indicado',
  assistantMeterRemaining: '{{label}} — tokens restantes: {{remaining}}.',
}

export default assistantMeter
