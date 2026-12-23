/** @jest-environment jsdom */
import {collectMinimapMedia,paintMinimapMedia} from './minimapMedia'
it('maps embedded diagram and canvas bounds independently of line numbers and omits button icons',()=>{
 const root=document.createElement('div')
 root.innerHTML='<div contenteditable="false"><div data-mermaid-svg-host><svg><rect/></svg></div><button><img/></button><canvas></canvas></div>'
 root.querySelectorAll('svg, img, canvas').forEach(element=>{element.getBoundingClientRect=()=>({left:10,top:60,width:400,height:120} as DOMRect)})
 const media=collectMinimapMedia(root)
 expect(media.map(m=>m.source.tagName)).toEqual(['svg','CANVAS'])
 const context={save:jest.fn(),restore:jest.fn(),fillRect:jest.fn(),drawImage:jest.fn()}
 const create=URL.createObjectURL, revoke=URL.revokeObjectURL
 try{
 URL.createObjectURL=jest.fn().mockReturnValue('blob:test')
 URL.revokeObjectURL=jest.fn()
 const cleanup=paintMinimapMedia(context as unknown as CanvasRenderingContext2D,media,0.1,0.2)
 expect(context.drawImage).toHaveBeenCalledWith(media[1].source,3,12,40,24)
 cleanup()
 expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
 }finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke}
})
