const assistantMeter = {
  assistantMeterUnavailable: 'Unavailable',
  assistantMeterUnlimitedValue: '{{used}} / Unlimited',
  assistantMeterUnavailableDetail: '{{label}}: Usage unavailable',
  assistantMeterUnlimitedDetail: '{{label}}: {{used}} tokens used / Unlimited',
  assistantMeterLimitedDetail: '{{label}}: {{value}} tokens ({{percent}})',
  assistantMeterWindowLabel: '{{label}} AI token usage',
  assistantMeterResetIn: 'capacity starts freeing up in {{duration}}',
  assistantMeterNotReported: 'not reported',
  assistantMeterLastCall: 'Last call · In {{input}} · Out {{output}}',
  assistantMeterChat: 'This open chat · In {{input}} · Out {{output}}',
  assistantMeterReportedCalls: '{{reported, number}}/{{total, number}} calls reported',
  assistantMeterContext: 'Input context · {{input}} / {{limit}}{{percent}}',
  assistantMeterContextUnknown: 'Input context · {{input}} · limit not reported',
  assistantMeterRemaining: '{{label}} remaining: {{remaining}} tokens.',
}

export default assistantMeter
