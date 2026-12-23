import type { SNNote } from '@standardrednotes/snjs'
import { filterLargeExplorerItems,orderLargeExplorerItems, orderExplorerItems, ExplorerSort } from './explorerSort'

const note = (title: string, pinned = false) => ({ title, pinned }) as SNNote
const items = [note('Note 10'), note('Note 2'), note('Pinned', true), note('note 2')]

it('keeps pins first and ties stable in both directions without mutating the source', () => {
  const value = jest.fn((item: { title: string }) => item.title)
  const sort: ExplorerSort = { column: 'title', descending: false, value, locale: 'en' }
  expect(orderExplorerItems(items, sort)).toEqual([items[2], items[1], items[3], items[0]])
  expect(value).toHaveBeenCalledTimes(items.length)
  expect(orderExplorerItems(items, { ...sort, descending: true })).toEqual([items[2], items[0], items[1], items[3]])
  expect(orderExplorerItems(items)).toBe(items)
  expect(items[0].title).toBe('Note 10')
})

it('compares date keys numerically', () => {
  const result = orderExplorerItems(items.slice(0, 2), {
    column: 'modified',
    descending: true,
    value: (item) => (item === items[0] ? 99 : 100),
    locale: 'en',
  })
  expect(result).toEqual([items[1], items[0]])
})

it('preserves stable natural order across runs and cancels superseded work',async()=>{
  const rows=Array.from({length:100000},(_,i)=>note('Note '+(i%71),i%37===0))
  const sort:ExplorerSort={column:'title',descending:false,locale:'en',value:item=>item.title}
  const pause=jest.fn(async()=>undefined)
  const result=await orderLargeExplorerItems(rows,sort,()=>true,pause)
  const expected=orderExplorerItems(rows,sort)
  expect(result?.every((row,i)=>row===expected[i])).toBe(true)
  expect(pause).toHaveBeenCalled()
  expect(await orderLargeExplorerItems(rows,sort,()=>false,pause)).toBeUndefined()
})

it('reuses positions without retaining old note instances and invalidates on key or pin changes',async()=>{
 const rows=[note('B'),note('A')]
 const sort:ExplorerSort={column:'title',descending:false,locale:'en',value:item=>item.title}
 const cache={}
 const sorted=()=>orderLargeExplorerItems(rows,sort,()=>true,undefined,cache)
 await sorted()
 rows[0]=note('B')
 expect((await sorted())?.[1]).toBe(rows[0])
 rows[0]=note('0')
 expect((await sorted())?.[0]).toBe(rows[0])
 rows[1]=note('A',true)
 expect((await sorted())?.[0]).toBe(rows[1])
})

it('filters a large list in model order',async()=>{
 const rows=Array.from({length:100000},(_,i)=>note(String(i)))
 const filtered=await filterLargeExplorerItems(rows,item=>item.title.endsWith('9999'),()=>true)
 expect(filtered).toHaveLength(10)
 expect(filtered?.[9]).toBe(rows[99999])
})
