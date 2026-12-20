import { TOOL_DEFINITIONS } from './tools'

jest.mock('@/Components/SuperEditor/Tools/HeadlessSuperConverter', () => ({ HeadlessSuperConverter: class {} }))

it.each(['charts.create', 'charts.linkData', 'charts.update', 'charts.validate'])(
  '%s accepts an optional zero-based Sankey category column',
  (name) => {
    const schema = TOOL_DEFINITIONS.find((tool) => tool.name === name)!.inputSchema
    expect(schema).toMatchObject({ properties: { categoryColumn: { type: 'integer', minimum: 0 } } })
    expect(schema).not.toMatchObject({ required: expect.arrayContaining(['categoryColumn']) })
  },
)
