const atlasSize=2048
const atlas=document.createElement('canvas')
atlas.width=atlas.height=atlasSize
const ink=atlas.getContext('2d',{alpha:false,willReadFrequently:true})!
const wallScale=24

declare const Surume3D: typeof import('./renderer.js')
type Model = InstanceType<typeof Surume3D.Model>
type Renderer = ReturnType<typeof Surume3D.createRenderer>
