import { $getRoot, createEditor } from 'lexical'
import type { PDFDataNode } from '../Lexical/Utils/PDFExport/PDFRendererCore'
import { $createFormFieldNode, $isFormFieldNode, FormFieldNode } from './FormFieldNode'
import { buildFormBatchRecords, fillPdfFormFields } from './formBatch'
import { normalizeFormField } from './formField'

test('round-trips an interactive form field and its current value through note storage', () => {
  const editor = createEditor({ nodes: [FormFieldNode] })
  const field = normalizeFormField({
    id: 'one',
    kind: 'dropdown',
    label: 'Location',
    name: 'Location',
    choices: ['London', 'Lisbon'],
    value: 'Lisbon',
    required: true,
  })
  editor.update(() => $getRoot().append($createFormFieldNode(field)), { discrete: true })
  const reopened = editor.parseEditorState(JSON.stringify(editor.getEditorState().toJSON()))
  const persisted = reopened.read(() => {
    const node = $getRoot().getFirstChild()
    return $isFormFieldNode(node) ? node.getField() : null
  })
  expect(persisted).toEqual(field)
})

test('matches worksheet headings without mutating the reusable template', () => {
  const date = normalizeFormField({ name: 'Due date', kind: 'date', required: true })
  const choice = normalizeFormField({ name: 'Group', kind: 'dropdown', choices: ['A', 'B'] })
  const consent = normalizeFormField({ name: 'Consent', kind: 'checkbox' })
  const records = buildFormBatchRecords([
    ['due DATE', 'Group', 'Consent'],
    ['2026-12-01', 'B', true],
    ['2027-01-02', 'A', false],
    [null, null, null],
  ])
  const template: PDFDataNode[] = [date, choice, consent].map((field) => ({ type: 'FormField', field }))
  expect(records).toHaveLength(2)
  const values = (nodes: PDFDataNode[]) => nodes.map((node) => (node?.type === 'FormField' ? node.field.value : ''))
  expect(values(fillPdfFormFields(template, records[0]))).toEqual(['2026-12-01', 'B', 'true'])
  expect(values(fillPdfFormFields(template, records[1]))).toEqual(['2027-01-02', 'A', ''])
  expect(values(template)).toEqual(['', '', ''])
  expect(() => fillPdfFormFields(template, buildFormBatchRecords([['Due date'], ['2026-02-31']])[0])).toThrow(
    'formBatchErrorInvalidField',
  )
  expect(() =>
    buildFormBatchRecords([
      ['Group', ' group '],
      ['A', 'B'],
    ]),
  ).toThrow('formBatchErrorDuplicateColumns')
})
