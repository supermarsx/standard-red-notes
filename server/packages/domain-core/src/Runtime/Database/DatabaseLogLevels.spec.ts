import { databaseLogLevels } from './DatabaseLogLevels'

describe('database log configuration', () => {
  it('keeps warnings and errors on by default without formatting every query', () => {
    for (const value of [undefined, '', 'unrecognized']) {
      expect(databaseLogLevels(value)).toEqual(['error', 'warn'])
    }
  })

  it('preserves diagnostic levels and explicit all/off settings', () => {
    expect(databaseLogLevels('query, warn, query')).toEqual(['warn', 'query'])
    expect(databaseLogLevels('error')).toEqual(['error'])
    expect(databaseLogLevels('all')).toBe('all')
    expect(databaseLogLevels('false')).toBe(false)
  })
})
