// Short, memorable links. The GPX and the optional terrain payload for
// the chosen ride are the only course files requested on a direct visit.
export const collection = [
  ['full','深圳山海大环线','中洲湾至深圳湾','骑行','深圳',147.28,31,.57],
  ['bride','新娘潭路','大美督至乌蛟腾','山路骑行','香港',4.495,5,.56],
  ['falls','新娘潭','自然教育径','山径徒步','香港',.600,4,.574],
  ['dam','船湾淡水湖','主坝单车线','骑行','香港',1.992,3,.696],
  ['tolo','吐露港','海岸单车径','骑行','香港',2.372,3,.626],
  ['dragon','龙脊','港岛径第八段','山径徒步','香港',7.673,6,.71],
  ['wukau','乌蛟腾','郊游径','山径徒步','香港',2.405,4,.59],
  ['bay','深圳湾','滨海步道','徒步','深圳',16.183,6,.658],
  ['sanzhou','小三洲','山顶水库','骑行','深圳',14.469,6,.735],
  ['xili','西丽湖','环湖一圈','骑行','深圳',15.277,4,.524],
  ['dasha','大沙河','向海而行','骑行','深圳',8.936,3,.604],
  ['taojin','淘金山','水库绿道','徒步','深圳',5.676,3,.495]
].map(([id,title,section,mode,city,km,stops,sun])=>({
  id,title,section,mode,city,km,stops,sun,pack:id==='tolo'||id==='dragon',
  cover:'ride-'+id+'.webp',gpx:'ride-'+id+'.gpx'
}))
export const byId=id=>collection.find(row=>row.id===id)
export function linkFor(ride,at=0,light) {
  const u=new URL(location.href)
  const gl=u.searchParams.has('webgl')
  u.hash='';u.search=''
  u.searchParams.set('ride',ride.id)
  if(at>0)u.searchParams.set('m',Math.round(at))
  if(light>=.23 && light<=1)u.searchParams.set('sun',light.toFixed(3))
  if(gl)u.searchParams.set('webgl','1')
  return u
}
async function binary(url,signal,cap) {
  const r=await fetch(url,{signal,priority:'high'})
  if(!r.ok)throw new Error('路书下载失败')
  const data=new Uint8Array(await r.arrayBuffer())
  if(!data.length||data.length>cap)throw new Error('路书大小异常')
  return data
}
function unpack(raw) {
  const v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
  let off=0
  function read(){const n=v.getUint32(off,true);off+=4;return n}
  if(read()!==0x31504754)throw new Error('高程文件格式不符')
  const count=read(), tiles=[]
  if(count<1||count>48)throw new Error('高程数据数量异常')
  for(let i=0;i<count;i++){
    const z=read(),x=read(),y=read(),n=read()
    if(z>16||x>=2**z||y>=2**z||n<8||off+n>raw.length)throw new Error('高程数据不完整')
    tiles.push([z,x,y,raw.subarray(off,off+n)])
    off+=n
  }
  if(off!==raw.length)throw new Error('高程数据长度异常')
  return tiles
}
export async function prepareBook(ride,signal,embedded=false) {
  const [data,tiles]=await Promise.all([
    embedded&&ride.id==='full'?null:binary(ride.gpx,signal,2**21),
    ride.pack?binary('ride-'+ride.id+'.bin',signal,4*2**20).then(unpack).catch(()=>[]):[]
  ])
  return {ride,data,tiles}
}
export function installBook(player,{ride,data,tiles},query=null,loaded=false) {
  if(data&&!loaded)player.load(data)
  let count=0
  if(tiles.length){
    for(const [z,x,y,bytes] of tiles)player.terrain_tile(z,x,y,bytes)
    count=player.finish_terrain(data)
  }
  const requested=Number(query?.get('sun'))
  player.daylight(requested>=.23&&requested<=1?requested:ride.sun)
  const m=Number(query?.get('m'))
  if(Number.isFinite(m)&&m>0)player.seek(Math.min(m,ride.km*1000))
  return count
}
function make(tag,text='',className='') {
  const el=document.createElement(tag)
  if(className)el.className=className
  if(text)el.textContent=text
  return el
}
const $=id=>document.getElementById(id)
export function bindBooks({depart,release,cancel,snapshot}) {
  const books=$('books'),shelf=$('shelf'),status=$('book-status')
  let busy=false
  function setBusy(value) {
    busy=value
    shelf.setAttribute('aria-busy',String(value))
    $('open-gpx').disabled=value
  }
  function copy(url) {
    function present(){
      const f=$('book-url')
      f.value=url;f.hidden=false;f.focus();f.select()
      status.textContent='链接已选中，可直接复制'
    }
    if(!navigator.clipboard)return present()
    navigator.clipboard.writeText(url.href).then(()=>{
      status.textContent='已复制试玩链接'
    },present)
  }
  function fill() {
    if(shelf.children.length)return
    for(const ride of collection) {
      const item=make('article','','book-item')
      item.dataset.ride=ride.id
      const launch=make('a','','book-launch')
      launch.href=linkFor(ride)
      launch.setAttribute('aria-label','出发 · '+ride.title+' · '+ride.mode+' · '+ride.section)
      const pic=make('img')
      pic.src=ride.cover;pic.alt='';pic.decoding='async';pic.width=512;pic.height=288
      const caption=make('span','','book-title')
      caption.append(make('b',ride.title),make('span',ride.section))
      const kind=make('span',ride.city+'  /  '+ride.mode,'book-kind')
      const badge=make('span','出发','go-book')
      launch.append(pic,kind,caption,badge)
      launch.addEventListener('click',async e=>{
        if(e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
        e.preventDefault()
        if(busy)return
        setBusy(true)
        status.textContent='正在打开'+ride.title+'…'
        try{if(await depart(ride))books.close()}
        catch(err){if(err.name!=='AbortError')status.textContent='未能打开这条路书，请重试或导入本地 GPX。'}
        finally{setBusy(false)}
      })
      const foot=make('div','','book-meta')
      const download=make('a','GPX')
      download.href=ride.gpx;download.download=ride.title+'.gpx'
      download.title='下载 '+ride.title+' GPX';download.setAttribute('aria-label',download.title)
      const share=make('button','复制链接')
      share.onclick=()=>copy(linkFor(ride))
      share.setAttribute('aria-label','复制'+ride.title+'的试玩链接')
      foot.append(make('span',ride.km.toFixed(2)+' km  ·  '+ride.stops+' 站'),share,download)
      item.append(launch,foot)
      shelf.append(item)
    }
  }
  const open=()=>{
    if(books.open)return
    release();fill()
    const current=snapshot()
    $('share-point').hidden=!current
    $('book-url').hidden=true
    status.textContent='选择图片即刻出发。切换路线会清空本次打卡和相册，请先保存照片。'
    for(const row of shelf.children){
      row.classList.toggle('here',row.dataset.ride===current?.ride.id)
    }
    books.showModal()
    books.scrollTop=0
  }
  $('share-point').onclick=()=>{
    const s=snapshot()
    if(s)copy(linkFor(s.ride,s.metres,s.sun))
  }
  $('book-close').onclick=()=>books.close()
  $('open-gpx').onclick=()=>{books.close();$('file').click()}
  $('hot').onclick=open
  books.addEventListener('click',e=>{
    if(e.target!==books)return
    const r=books.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)books.close()
  })
  books.addEventListener('close',()=>{cancel();setBusy(false)})
  return open
}
