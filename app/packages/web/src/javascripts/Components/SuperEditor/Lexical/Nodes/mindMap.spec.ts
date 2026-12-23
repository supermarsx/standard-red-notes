import {parseMindMap,editMindMap,mindMapSource,shapes,type Shape} from './mindMap'
const source=['---','title: Project','---','mindmap','  root((Launch))','    Design','      Wireframes','      ::icon(fa fa-book)','      :::urgent','    Marketing','      Events',''].join('\r\n')
it('retains the header, icons, classes, line endings and untouched branches',()=>{
  const map=parseMindMap(source)!
  expect(mindMapSource(map)).toBe(source)
  expect(editMindMap(map,0,'update','New','hexagon')?.code).toBe(source.replace('root((Launch))','root{{New}}'))
  const moved=editMindMap(map,1,'down','','plain')!
  expect(moved.selected).toBe(3)
  expect(editMindMap(parseMindMap(moved.code)!,3,'up','','plain')?.code).toBe(source)
})
it('moves a whole subtree between parents without absorbing following siblings',()=>{
  const indented=editMindMap(parseMindMap(source)!,3,'indent','','plain')!
  expect(parseMindMap(indented.code)!.topics.map(n=>n.depth)).toEqual([0,1,2,2,3])
  expect(editMindMap(parseMindMap(indented.code)!,3,'outdent','','plain')?.code).toBe(source)
  expect(editMindMap(parseMindMap(source)!,0,'delete','','plain')).toBeUndefined()
  expect(parseMindMap('mindmap\n  a\n  b')).toBeUndefined()
})
it.each(Object.keys(shapes) as Shape[])('creates and reopens %s topics',shape=>{
  const created=editMindMap(parseMindMap('mindmap')!,0,'child','Plan',shape)!
  const map=parseMindMap(created.code)!
  expect(map.topics[0]).toMatchObject({label:'Plan',shape})
  const child=editMindMap(map,0,'child','Step',shape)!
  const sibling=editMindMap(parseMindMap(child.code)!,1,'sibling','Next',shape)!
  expect(parseMindMap(sibling.code)!.topics.map(n=>n.depth)).toEqual([0,1,1])
  expect(editMindMap(parseMindMap(sibling.code)!,2,'delete','','plain')?.code).toBe(child.code)
})

it('adds and clears decorations on the selected topic',()=>{
 const map=parseMindMap('mindmap\n  root((Plan))\n    Step')!
 const edited=editMindMap(map,1,'update','Step','plain',{icon:'fa fa-book',classes:'focus'})!
 expect(edited.code).toContain('::icon(fa fa-book)')
 expect(edited.code).toContain(':::focus')
 expect(editMindMap(parseMindMap(edited.code)!,1,'update','Step','plain',{icon:'',classes:''})?.code).toBe(mindMapSource(map))
})
