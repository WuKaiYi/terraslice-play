import {byId,prepareBook,linkFor,bindBooks,installBook} from './trips.js'
import init, {Player} from './terraslice.js'
const $ = id => document.getElementById(id)
let scene = $('scene'), player, state, stops, profile, lastStation = -2, toastTimer
let steer = 0, brake = false, sprint = false, selecting = false, pick = 0, hovering = false, labelIndex = -1
const fingers = new Map()
let photos = [], pendingShots=0, photoNumber=0, audio, audioTimer, audioAt=0, sound = false
const names = ['跟随', '车把', '侧拍','路线鸟瞰']
const keys = {stop:' ',auto:'a',rate:'x',mode:'w',jog:'s',camera:'c',light:'t',map:'m',return:'m',stamp:'f',visit:'q',orbit:'o',settings:'k',done:'k','gear-mode':'w'}
// The road index is a late, optional payload. A GPX never leaves this tab.
const placeNames = [
  ['shennan','深南大道'],['xili','环西丽湖碧道'],['yantian','盐田海滨'],
  ['yinhu','银湖山徒步线'],['wutong','梧桐绿道'],['dashah','大沙河'],
  ['huaqiang','华强北路'],['sandroad','盐三路'],['hongkong','新田村路'],['wukau','烏蛟騰']
]
const viewModes=['智能','车行道','自行车道','步道']
let placesLoaded=false, placePromise, galleryKey='', lastWorld=0, pinStamp='', pendingProbe=0
const placing=()=>!!state?.[41]
const exploring=()=>!!state?.[42]
async function getPlaces() {
  if(placesLoaded)return true
  if(placePromise)return placePromise
  document.body.dataset.places='loading'
  placePromise=(async()=>{
    for(let pass=0;pass<2;pass++){
      try{
        const reply=await fetch('places.z',{cache:pass?'reload':'default',priority:'low',signal:AbortSignal.timeout(48000)})
        if(!reply.ok)continue
        if(player.install_places(new Uint8Array(await reply.arrayBuffer()))){
          document.body.dataset.places='ready'
          placesLoaded=true
          return true
        }
      }catch(e){console.warn('道路索引',e)}
    }
    document.body.dataset.places='offline'
    window.addEventListener('online',getPlaces,{once:true})
    return false
  })()
  try{return await placePromise} finally{placePromise=null}
}
function clearTrace(){
  if(!$('place-snap').hidden){
    $('place-snap').hidden=true
    $('snap-stroke').removeAttribute('points')
    $('snap-border').removeAttribute('points')
  }
}
function traceWay(x,y,w,h){
  const v=player.place_trace(x,y,w,h)
  if(!v.length)return clearTrace()
  const points=Array.from(v.subarray(2)).map(z=>z.toFixed(1)).join(' ')
  $('snap-border').setAttribute('points',points)
  $('snap-stroke').setAttribute('points',points)
  $('snap-dot').setAttribute('cx',v[0])
  $('snap-dot').setAttribute('cy',v[1])
  $('place-snap').hidden=false
}
function listWays(){
  const input=$('find-input'), hits=$('lookup-hits')
  hits.replaceChildren()
  const query=input.value.trim()
  if(!query)return
  const matches=player.place_matches(query)
  if(!matches){
    const note=document.createElement('small')
    note.textContent=state[43]?'当前分类未找到，试试智能分类':'本地范围没有匹配的道路或地标'
    hits.append(note)
    return
  }
  for(const row of matches.split('\n')){
    const [id,name]=row.split('\t')
    const option=document.createElement('button')
    option.textContent=name
    option.onclick=()=>{openLookup(false);action('place-way-'+id)}
    hits.append(option)
  }
}
function openLookup(show){
  const panel=$('lookup-panel')
  panel.hidden=!show
  $('find-way').setAttribute('aria-expanded',String(show))
  if(show){
    clearTrace()
    $('find-input').focus()
    listWays()
  }else{
    $('find-input').blur()
    $('find-input').value=''
    $('lookup-hits').replaceChildren()
  }
}
function placeInput(){
  $('find-way').onclick=()=>openLookup($('lookup-panel').hidden)
  $('find-close').onclick=()=>openLookup(false)
  $('place-copy').onclick=async event=>{
    if(event.metaKey||event.ctrlKey||event.shiftKey)return
    event.preventDefault()
    const link=$('place-copy').href
    try{
      await navigator.clipboard.writeText(link)
      msg('已复制当前地点的场景链接')
    }catch{
      // Local file hosts without clipboard access still have an ordinary,
      // selectable URL. No sharing API or network request is involved.
      window.prompt('复制场景链接',link)
    }
  }
  $('find-input').oninput=listWays
  $('find-input').onkeydown=e=>{
    if(e.isComposing)return
    if(e.key==='Escape'){ e.preventDefault(); openLookup(false) }
    if(e.key==='Enter'){ e.preventDefault(); $('lookup-hits').querySelector('button')?.click() }
  }
  document.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>action('place-'+b.dataset.place))
  $('explore').onclick=()=>action('i')
  $('normal-map').onclick=()=>action('m')
  $('place-minus').onclick=()=>player.orbit(0,0,-2.8)
  $('place-plus').onclick=()=>player.orbit(0,0,2.8)
  $('fold-place').onclick=()=>foldPlace(!$('places').classList.contains('fold'))
  for (const [code,name] of placeNames) {
    const b=document.createElement('button')
    b.textContent=name
    b.setAttribute('aria-label','生成 '+name)
    b.title='直接进入 '+name
    b.onclick=()=>action('place-example-'+code)
    b.hidden=true
    $('place-pins').append(b)
  }
}
function foldPlace(compact){
  $('places').classList.toggle('fold',compact)
  $('fold-place').setAttribute('aria-expanded',String(!compact))
  const label=compact?'调整场景':'收起参数'
  $('fold-place').setAttribute('aria-label',label)
  $('fold-place').title=label
  setText('fold-place',compact?'调参':'⌃')
}
function drawPlaces(){
  const pins=$('place-pins')
  const r=scene.getBoundingClientRect(), w=r.width,h=r.height
  const xy=player.place_pins(w,h)
  const hash=[w,h,...xy].map(Math.round).join(' ')
  if(pinStamp===hash)return
  pinStamp=hash
  const keep=[],landscape=w>h
  const siteButtons=pins.querySelectorAll('.site-pin')
  let usedSites=0
  for(const b of pins.children)b.hidden=true
  for(let i=0;i<xy.length;i+=4){
    const j=xy[i],x=xy[i+1],y=xy[i+2]
    const site=j>=placeNames.length
    let b
    if(site){
      const [key,name,kind]=player.site_pin(j).split('\t')
      if(!key||!name)continue
      b=siteButtons[usedSites++]
      if(!b){
        b=document.createElement('button')
        b.className='site-pin'
        b.hidden=true
        b.onclick=()=>action('place-way-'+b.dataset.key)
        pins.append(b)
      }
      b.textContent=name
      b.dataset.key=key
      b.title=kind+' · 在附近生成场景'
      b.setAttribute('aria-label',kind+' · '+name)
    }else b=pins.children[j]
    if(!b)continue
    const half=b.textContent.length*(w<650?5.8:6.6)+(site?14:10)
    if(x<half+4||x>w-half-4||y<(h<510?84:120)||y>h-(h<510?54:74))continue
    if(keep.some(([mx,my,r])=>Math.abs(y-my)<(landscape?38:33)&&Math.abs(x-mx)<half+r+5))continue
    keep.push([x,y,half])
    b.hidden=false
    b.dataset.kind=String(xy[i+3])
    b.style.left=x+'px'
    b.style.top=(y-8.5)+'px'
  }
}
function placeHud(show,free) {
  const active=placing(), generated=exploring()
  if(lastWorld!==state[44]){
    lastWorld=state[44]
    updateRoute(false)
    if(generated && !document.body.classList.contains('roaming')) foldPlace(innerWidth<760||innerHeight<510)
    else if(!generated) foldPlace(false)
    pinStamp=''
  }
  const preview=generated && free && !state[25] && !state[18] && !state[33]
  const picking=show&&active
  document.body.classList.toggle('picking',picking)
  document.body.classList.toggle('roaming',generated)
  $('places').hidden=!(picking||preview)
  $('place-nav').hidden=$('place-pins').hidden=!picking
  $('explore').hidden=picking||generated||!!state[21]
  $('place-search').hidden=!(picking&&state[14]&&placesLoaded)
  if(!picking){
    if(!$('lookup-panel').hidden)openLookup(false)
    if(!$('place-snap').hidden)clearTrace()
  }
  setText('map',generated?'另选地点':'沙盘路书')
  if(!picking&&!preview)return
  $('visit-site').hidden=!(preview&&state[54])
  if(state[54])setText('visit-site',state[55]?'从这里出发':'回看地标')
  const stamp=[state[44],picking,state[43],state[14],state[53],placesLoaded,document.body.dataset.places,preview?state[13]:0].join(',')
  if(galleryKey!==stamp){
    galleryKey=stamp
    $('place-resolve').hidden=picking
    const code=picking?'':player.place_code()
    $('place-copy').hidden=!code
    if(code)$('place-copy').href=location.origin+location.pathname+(location.search.includes('webgl')?'?webgl':'')+'#'+code
    $('place-callout').hidden=!picking
    $('fold-place').hidden=picking
    if(picking)foldPlace(false)
    const ok=state[14]&&placesLoaded
    $('site-layer').hidden=!ok||!picking
    $('site-layer').setAttribute('aria-pressed',String(!!state[53]))
    const ver=String(state[47]+1).padStart(2,'0')
    setText('place-name',picking?(state[53]?'选一处地标':'点一下，去那里'):player.title())
    setText('place-kicker',picking?'地图选景':viewModes[state[50]]+'  /  方案 '+ver)
    setText('place-callout',ok?'点选道路或空地':'本地形态推演')
    for(const [i,b] of [...$('kinds').children].entries()){
      b.setAttribute('aria-pressed',String(i===state[43]))
      b.title=(picking?'筛选 ':'在此处生成 ')+viewModes[i]
    }
    if(picking){
      clearTrace()
      if(!$('lookup-panel').hidden)listWays()
      setText('place-hover',state[53]?'点选地标 · 放大看更多':'拖动或缩放 · 点击任意位置')
      setText('place-legend',ok?(state[53]?'在附近选路，按类别生成设施':'就近匹配道路，空地按地形推演'):(state[14]&&document.body.dataset.places==='loading'?'正在载入道路索引':'当前地区无分类数据，采用地形推演'))
    }else{
      const id=player.place_id()
      setText('place-readout',player.place_caption())
      setText('place-raw',player.place_source())
      setText('place-lat',state[48].toFixed(5)+'°, '+state[49].toFixed(5)+'°')
      setText('place-origin-note',state[54]?'设施为生成示意，坐标指向落脚的路面':state[52]>0?'地图线形约 '+Math.round(state[52])+' m，局部经平滑或接续':'路面和配景依地形生成')
      $('place-data').href=id?'https://www.openstreetmap.org/'+id:'https://www.openstreetmap.org/copyright'
      $('place-data').title=id?'查看地图要素 '+id:'数据来源'
      setText('place-span',Math.round(100+state[45]*10.5)+'%')
      setText('place-green',state[46]===0?'默认':(state[46]>0?'+':'')+state[46])
      for(const [k,off] of [['narrow',state[45]<=-2],['wider',state[45]>=4],['less',state[46]<=-3],['more',state[46]>=3]]){
        $('places').querySelector('[data-place="'+k+'"]').disabled=off
      }
    }
  }
  if(picking){
    setText('place-scale',state[51]===1?'全景':(1/state[51]).toFixed(1)+'×')
    drawPlaces()
  }
}

function msg(text) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('toast').hidden = true, 2600)
}
function resize() {
  const scale = Math.min(devicePixelRatio, 1920/innerWidth, 1200/innerHeight)
  const w = Math.max(1, Math.round(innerWidth * scale)), h = Math.max(1, Math.round(innerHeight * scale))
  scene.width = w
  scene.height = h
  if (player) player.size(w, h)
}
function setText(id, s) {
  if ($(id).textContent !== s) $(id).textContent = s
}
function action(k) {
  if (!player) return
  if (k === 'p') { photo(); return }
  if (k === 'v') { toggleSound(); return }
  if (k === 'j') { panel('山海图鉴', 'album'); return }
  if ('okemqui'.includes(k) || k==='escape' || k.startsWith('place-')) release()
  if(k==='i'&&!placesLoaded&&state?.[14])getPlaces()
  player.key(k)
}
function input() { player?.move_input(steer, brake, sprint) }
function release() { fingers.clear(); steer = 0; brake = sprint = false; input() }
function move(key, on) {
  if (key === 'arrowleft' || key === 'arrowright') steer = on ? (key === 'arrowleft' ? -1 : 1) : 0
  if (key === 'arrowdown') brake = on
  if (key === 'arrowup') sprint = on
  input()
}
function foldCamera(folded) {
  document.body.classList.toggle('compact-lens',folded)
  const button=$('fold-camera')
  button.setAttribute('aria-expanded',String(!folded))
  button.title=folded?'展开取景面板':'收起取景面板，保留快门'
  button.textContent=folded?'展开':'收起'
}
function addControls() {
  placeInput()
  for (let [id,k] of Object.entries(keys)) $(id).onclick = () => action(k)
  $('photo').onclick = photo
  $('mountain').onclick=()=>action('l')
  $('shutter').onclick=photo
  $('fold-camera').onclick=()=>foldCamera(!document.body.classList.contains('compact-lens'))
  $('film-exit').onclick=()=>action('escape')
  $('film-time').onclick=()=>action('t')
  $('lens-sun').oninput=e=>player.daylight(e.target.valueAsNumber)
  $('guide').onclick=()=>action('z')
  $('recenter').onclick=()=>action('0')
  $('pan').onclick=()=>action('d')
  $('flight').onclick=()=>action('u')
  $('with-route').onclick=()=>action('u')
  const changeLens=()=>player.lens(+$('lens-fov').value,+$('lens-ev').value,+$('lens-focus').value)
  for(const id of ['lens-fov','lens-ev','lens-focus']) $(id).oninput=changeLens
  $('sound').onclick = toggleSound
  $('close').onclick = () => $('panel').close()
  $('help').onclick = () => panel('操作', 'instructions')
  $('company').onchange = () => action('b')
  $('cat').onchange = () => action('g')
  $('poles').onchange = () => action('y')
  $('near').onclick = () => player.orbit(0,0,1.5)
  $('far').onclick = () => player.orbit(0,0,-1.5)
  $('lens-slider').oninput = e => {
    const distance = Number(e.target.value)
    player.zoom(distance)
    state[23]=distance
  }
  $('last-shot').onclick = $('album').onclick = () => panel('山海图鉴', 'album')
  $('routes').onclick = () => panel('沿途驿站', 'routes')
  $('import').onclick = () => $('file').click()
  $('file').onchange = e => loadFile(e.target.files[0])
  addEventListener('dragover', e => e.preventDefault())
  addEventListener('drop', e => { e.preventDefault(); loadFile(e.dataTransfer.files[0]) })
  addEventListener('keydown', e => {
    if ($('books').open || $('panel').open || e.ctrlKey || e.altKey || e.metaKey) return
    const k = e.key.toLowerCase()
    if (e.target.id==='find-input'||e.isComposing)return
    if (placing()&&k==='/'&&!$('place-search').hidden){e.preventDefault();openLookup(true);return}
    if (placing()&&k==='escape'&&!$('lookup-panel').hidden){openLookup(false);return}
    if (state[21] && e.target.matches('input,select') && k!=='escape' && k!=='k') return
    if (state[25] && e.target.matches('input[type="range"]') && k.startsWith('arrow')) return
    if (k.startsWith('arrow')) { e.preventDefault(); move(k,true) }
    else if (!e.repeat && (k==='escape' || (k.length===1 && 'macx tfnrwvpkjohqbglyuzd0si+-='.includes(k)))) { e.preventDefault(); action(k) }
  })
  addEventListener('keyup', e => move(e.key.toLowerCase(), false))
  addEventListener('blur', release)
  addEventListener('resize', resize)
  for (let [id,k] of [['brake','arrowdown'],['go','arrowup']]) {
    $(id).onpointerdown = e => { $(id).setPointerCapture(e.pointerId); move(k,true) }
    $(id).onlostpointercapture = () => move(k,false)
  }
  const canPick = () => state[5]>.9 || (!!state[33] && state[5]<.02)
  const orbiting = () => state[33] || state[18] || state[19] || state[21] || state[5] > .9
  const gap = () => {
    const [a,b] = fingers.values()
    return Math.max(1, Math.hypot(b.x-a.x,b.y-a.y))
  }
  const choose = e => {
    if(!canPick())return -1
    const r=scene.getBoundingClientRect()
    return player.map_pick(e.clientX-r.left,e.clientY-r.top,r.width,r.height,e.pointerType==='touch'?19:10)
  }
  const clearProbe = () => { scene.style.cursor=''; hovering=false;clearTrace() }
  const moveSheet = (x,y,dx,dy,scroll) => {
    clearTrace()
    const r=scene.getBoundingClientRect()
    player.place_motion(x-r.left,y-r.top,dx,dy,scroll,r.width,r.height)
  }
  scene.onpointerleave = clearProbe
  scene.onpointerdown = e => {
    if(placing()&&!$('lookup-panel').hidden){openLookup(false);return}
    if ((state[5] > .1 && state[5] <= .9) || fingers.size >= (orbiting() ? 2 : 1)) return
    if (e.button!==0) return
    clearProbe()
    if(fingers.size) for(const finger of fingers.values()) finger.tap=false
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,start:e.clientX,top:e.clientY,tap:!fingers.size&&(canPick()||!!state[25])})
    scene.setPointerCapture(e.pointerId)
  }
  let latestProbe=null
  scene.onpointermove = e => {
    const point = fingers.get(e.pointerId)
    if (!point) {
      if(placing()&&e.pointerType==='mouse'&&!fingers.size){
        latestProbe=[e.clientX,e.clientY]
        if(!pendingProbe){
          pendingProbe=requestAnimationFrame(()=>{
            pendingProbe=0
            if(!placing()||fingers.size||document.elementFromPoint(...latestProbe)!==scene||!$('lookup-panel').hidden)return
            const r=scene.getBoundingClientRect(),x=latestProbe[0]-r.left,y=latestProbe[1]-r.top
            const s=player.place_probe(x,y,r.width,r.height)
            setText('place-hover',s||'点击地形内的任意位置')
            scene.style.cursor=s?'crosshair':'grab'
            if(s)traceWay(x,y,r.width,r.height)
            else clearTrace()
          })
        }
        return
      }
      if(canPick()&&e.pointerType==='mouse'&&!fingers.size) {
        const hit=choose(e)
        hovering=hit>=0
        if(hovering) pick=hit
        scene.style.cursor=hovering?'pointer':'grab'
      }
      return
    }
    if(point.tap){
      if(Math.hypot(e.clientX-point.start,e.clientY-point.top)<(e.pointerType==='touch'?9:5))return
      point.tap=false
    }
    const dx=e.clientX-point.x, dy=e.clientY-point.y
    const prevGap = fingers.size === 2 ? gap() : 0
    point.x=e.clientX
    point.y=e.clientY
    if (orbiting()) {
      if(placing()){
        if(prevGap){
          const [a,b]=fingers.values()
          moveSheet((a.x+b.x)*.5,(a.y+b.y)*.5,dx*.5,dy*.5,Math.log(gap()/prevGap)/.14)
        }else moveSheet(e.clientX,e.clientY,dx,dy,0)
      }
      else if (prevGap) player.orbit(0,0,Math.log(gap()/prevGap)/.11)
      else if (!state[35] || !player.pan(dx/scene.clientWidth,dy/scene.clientHeight)) player.orbit(dx,dy,0)
    } else {
      steer = Math.min(1,Math.max(-1,(point.x-point.start)/80))
      input()
    }
  }
  scene.onpointerup = e => {
    const f=fingers.get(e.pointerId)
    if (f?.tap && fingers.size===1 && Math.hypot(e.clientX-f.start,e.clientY-f.top)<(e.pointerType==='touch'?9:5)) {
      if(placing()){
        const r=scene.getBoundingClientRect()
        if(player.place_pick(e.clientX-r.left,e.clientY-r.top,r.width,r.height))clearProbe()
        else msg('请点在沙盘地形里面')
      }else if (state[25]){
        const r=scene.getBoundingClientRect()
        player.focus_at((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
      }else{
        const hit=choose(e)
        if (hit>=0) {player.seek(hit); clearProbe()}
      }
    }
    fingers.delete(e.pointerId)
  }
  scene.onpointercancel = e => { fingers.delete(e.pointerId);clearProbe() }
  scene.onlostpointercapture = e => {
    fingers.delete(e.pointerId)
    steer = 0
    input()
  }
  // Map labels remain clickable without swallowing scroll gestures.
  // The pointer may cross a label halfway through a smooth wheel sequence.
  const wheelViewport = e => {
    if (!orbiting()) return
    e.preventDefault()
    const delta=-e.deltaY/(e.deltaMode===1?3:100)
    if(placing()) moveSheet(e.clientX,e.clientY,0,0,delta)
    else player.orbit(0,0,delta)
  }
  scene.addEventListener('wheel',wheelViewport,{passive:false})
  $('place-pins').addEventListener('wheel',wheelViewport,{passive:false})
  const canvas = $('profile')
  canvas.onpointerdown = e => { selecting = true; canvas.setPointerCapture(e.pointerId); scrub(e) }
  canvas.onpointermove = e => {
    hovering = e.pointerType === 'mouse'
    if (selecting || hovering) scrub(e)
  }
  canvas.onpointerleave = () => hovering = false
  canvas.onpointerup = e => {
    if (!selecting) return
    scrub(e)
    selecting = hovering = false
    player.seek(pick)
  }
  canvas.onpointercancel = () => selecting = hovering = false
  canvas.onkeydown = e => {
    if (e.key === 'Enter') player.seek(hovering ? pick : state[0])
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const delta = e.key === 'ArrowLeft' ? -1 : 1
      pick = Math.max(0, Math.min(state[1], (hovering ? pick : state[0]) + delta * state[1] / 1024))
      hovering = true
    } else return
    e.stopPropagation()
    e.preventDefault()
  }
  canvas.onblur = () => hovering = false
  const rgb = id => parseInt($(id).value.slice(1),16)
  const paint = () => {
    setText('heightval', $('height').value+' cm')
    setText('bodyval', $('body').value+'%')
    setText('legsval', $('legs').value+'%')
    player.style(+$('height').value, +$('body').value/100, $('gender').value === '1',rgb('jersey'),rgb('bike'))
    player.equipment($('top').selectedIndex,$('finish').selectedIndex,$('pack').checked,+$('legs').value/100,
      rgb('helmet'),rgb('glasses'),rgb('bib'),rgb('shoe'),rgb('glove'),rgb('accent'))
  }
  for (const el of $('gear').querySelectorAll('input,select')) {
    if (el.id!=='company' && el.id!=='cat' && el.id!=='poles' && el.id!=='lens-slider') el.oninput=paint
  }
  paint()
}
function scrub(e) {
  const box = $('profile').getBoundingClientRect()
  pick = Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))*state[1]
}
let currentBook=null,booking=null
function stopBooking(){
  if(booking)booking.abort()
  booking=null
}
function bookLabel(ride){
  currentBook=ride
  document.body.dataset.book=ride?.id??'local'
  document.title=(ride?ride.title:'我的路线')+' · 方寸山河'
}
function installed(payload,query,loaded=false){
  const total=installBook(player,payload,query,loaded)
  ++fileSequence
  activeTerrain?.abort()
  activeTerrain=undefined
  delete document.body.dataset.tiles
  delete document.body.dataset.tileCount
  if(total){
    document.body.dataset.tiles='ready'
    document.body.dataset.tileCount=String(total)
  }else if(payload.ride.pack){
    terrain(payload.data).catch(()=>msg('离线地形预览'))
  }
  bookLabel(payload.ride)
}
async function depart(ride) {
  stopBooking()
  const controller=booking=new AbortController()
  const payload=await prepareBook(ride,AbortSignal.any([controller.signal,AbortSignal.timeout(40000)]))
  if(controller!==booking||!$('books').open)return false
  release()
  installed(payload,null)
  updateRoute()
  history.pushState(null,'',linkFor(ride))
  return true
}
function updateRoute(clearPhotos=true) {
  profile = player.profile()
  const data = player.stops()
  stops = []
  $('pins').replaceChildren()
  labelIndex = -1
  selecting = hovering = false
  for (let i=0; i<data.length; i+=3) {
    const index = i/3
    const label = player.name(index) || '驿站 '+(index+1)
    const b = document.createElement('button')
    b.textContent = String(index+1).padStart(2,'0')
    b.onpointerenter = b.onfocus = () => labelIndex = index
    b.onpointerleave = b.onblur = () => labelIndex = -1
    b.setAttribute('aria-label',label)
    b.classList.toggle('food', !!data[i+2])
    b.onclick = () => player.seek(data[i])
    $('pins').append(b)
    stops.push({label, at:data[i], h:data[i+1], food:!!data[i+2], b})
  }
  setText('title',player.title() || '我的路线')
  lastStation = -2
  if (clearPhotos) {
    galleryKey=''
    lastWorld=0
    pinStamp=''
    $('places').classList.remove('fold')
    $('last-shot').hidden=true
    $('last-shot').querySelector('img').removeAttribute('src')
    for (const shot of photos) URL.revokeObjectURL(shot.url)
    photos=[]
    pendingShots=0
    $('panel').close()
    $('items').replaceChildren()
  }
}

// Never replace elevation, distance or the rider's ground reference between
// exposures. Commit at the end of a frame so that a P key in this task has
// already reached the Rust camera, even before the first photo-mode HUD.
const terrainCommits=[]
function afterTake() {
  return new Promise(resolve=>terrainCommits.push(resolve))
}
let regionLoaded = false
async function fetchRegion(cache) {
  // A capped, low-priority fetch can make progress while the browser compiles
  // the first shaders. Consuming the bytes never blocks the first playable frame.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(),90000)
  try {
    const reply = await fetch('shenzhen.bin',{cache,priority:'low',signal:controller.signal})
    if (reply.ok) return new Uint8Array(await reply.arrayBuffer())
  } catch (error) { console.warn('深圳区域地形',error) }
  finally { clearTimeout(timer) }
  return null
}
async function loadRegion(first) {
  if (regionLoaded || document.body.dataset.region==='installing') return
  document.body.dataset.region='installing'
  for(let pass=0;pass<2;pass++) {
    const data = await (pass===0 ? first : fetchRegion('reload'))
    if (!data) continue
    if (state?.[25]) document.body.dataset.region='staged'
    await afterTake()
    if (player.install_region(data)) {
      regionLoaded=true
      document.body.dataset.region='ready'
      return
    }
  }
  document.body.dataset.region='offline'
  if (state[14]) msg('离线预览 · 远处地形使用低分辨率')
  window.addEventListener('online',()=>loadRegion(fetchRegion('default')),{once:true})
}
let activeTerrain
let fileSequence = 0
async function terrain(data) {
  const queue = player.terrain_plan()
  if (!queue.length) return
  const controller = activeTerrain = new AbortController()
  let next = 0
  async function getTile() {
    while (next < queue.length && !controller.signal.aborted) {
      const z = queue[next++], x = queue[next++], y = queue[next++]
      const url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+z+'/'+x+'/'+y+'.png'
      try {
        const response = await fetch(url, {cache:'force-cache', signal:AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])})
        if (!response.ok) continue
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (!controller.signal.aborted) player.terrain_tile(z,x,y,bytes)
      } catch {
        // Continue using cached or available tiles when one request fails.
      }
    }
  }
  await Promise.all(Array.from({length:4},getTile))
  if (controller.signal.aborted) return
  document.body.dataset.tiles='staged'
  await afterTake()
  if (controller.signal.aborted) return
  activeTerrain = undefined
  if (player.finish_terrain(data)) {
    updateRoute(false)
    document.body.dataset.tiles='ready'
  } else document.body.dataset.tiles='offline'
}

async function loadFile(file) {
  if (!file) return
  stopBooking()
  $('books').close()
  const sequence = ++fileSequence
  try {
    if (file.size > 32*1024*1024) throw new Error('GPX 文件超过 32 MB')
    const data = new Uint8Array(await file.arrayBuffer())
    if (sequence !== fileSequence) return
    player.load(data)
    bookLabel(null)
    const url=new URL(location.href)
    url.hash='';for(const key of ['ride','m','scene','sun','routes'])url.searchParams.delete(key)
    history.replaceState(null,'',url)
    delete document.body.dataset.tileCount
    delete document.body.dataset.tiles
    activeTerrain?.abort()
    activeTerrain = undefined
    updateRoute()
    terrain(data).catch(error => msg('高程更新失败 · '+error))
    msg('已载入 '+file.name)
  } catch (error) { msg('读取失败 · '+error) }
  $('file').value = ''
}
function panel(title, type) {
  const dialog=$('panel')
  const preserved=dialog.open && dialog.dataset.type===type?dialog.scrollTop:0
  dialog.dataset.type=type
  setText('heading', title)
  release()
  $('instructions').hidden = type !== 'instructions'
  const items = $('items')
  items.replaceChildren()
  if (type === 'routes' || type === 'album') {
    const stamps = player.stamps()
    const jump = at => { player.seek(at); $('panel').close() }
    const heading = text => {
      const h=document.createElement('h3')
      h.textContent=text
      items.appendChild(h)
    }
    if (type === 'album') {
      setText('heading', '山海图鉴  ·  '+stamps.reduce((count,value)=>count+value,0)+' / '+stops.length)
      for (const shot of photos) {
        const tile=document.createElement('figure'), img=document.createElement('img')
        img.src=shot.url
        img.loading='lazy'
        img.alt=shot.name
        const link=document.createElement('a')
        link.download='TerraSlice-'+shot.at.toFixed(0)+'m.png'
        link.href=shot.url
        link.textContent='保存照片'
        const back=document.createElement('button')
        back.textContent='回到 '+(shot.at/1000).toFixed(2)+' km'
        back.onclick=()=>jump(shot.at)
        const row=document.createElement('div')
        row.className='row'
        row.append(back,link)
        tile.append(img,row)
        items.append(tile)
      }
      if (pendingShots) heading('照片显影中…')
      else if (!photos.length) heading('拍照后，可以在这里回到取景点')
    }
    let group = null
    const order=stops.map((s,i)=>i)
    if (type==='album') order.sort((a,b)=>Number(stops[b].food)-Number(stops[a].food))
    for (const i of order) {
      const s=stops[i]
      if (type==='album' && s.food!==group) {
        group=s.food
        heading(s.food?'美食补给':'沿线驿站')
      }
      const b = document.createElement('button'), label = document.createElement('span'), km = document.createElement('small')
      b.className='item'
      label.textContent = (stamps[i] ? '✓ ' : '')+s.label
      km.textContent = (s.at/1000).toFixed(2)+' km · '+s.h.toFixed(1)+' m'
      b.append(label,km)
      b.onclick = () => jump(s.at)
      items.append(b)
    }
    if (!items.children.length) items.textContent = '本路线没有航点，可在海拔曲线上选点。'
  }
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop=preserved
}
function photo() {
  if (!state[25]) { release(); player.key('p'); return }
  const at=state[0], name=stops[state[11]]?.label || (at/1000).toFixed(2)+' km'
  const collection=photos, number=++photoNumber
  pendingShots++
  // GPU readback and PNG encoding can finish after the gallery opened.
  // Present on completion, preserving both shutter order and scroll position.
  const complete=blob=>{
    if(collection!==photos)return
    pendingShots--
    if(blob){
      photos.push({url:URL.createObjectURL(blob),at,name,number})
      photos.sort((a,b)=>b.number-a.number)
      if(photos.length>48) URL.revokeObjectURL(photos.pop().url)
      $('last-shot').querySelector('img').src=photos[0].url
      $('last-shot').querySelector('span').textContent='图鉴  ·  '+photos.length
      msg('已收录到山海图鉴')
    }else msg('无法读取当前画面')
    if($('panel').open && $('panel').dataset.type==='album')panel('山海图鉴','album')
  }
  try {
    player.frame(0)
    scene.toBlob(complete,'image/png')
  }catch(error){complete(null);console.warn('取景',error)}

}
function pumpAudio() {
  if ($('books').open || !player || !audio || audio.state !== 'running' || !sound) return
  const n = 2048
  const rate = audio.sampleRate
  const now = audio.currentTime
  if (audioAt < now) audioAt = now + .008
  while (audioAt < now + .105) {
    const channels = player.ambience(n, rate)
    const buffer = audio.createBuffer(2, n, rate)
    buffer.copyToChannel(channels.subarray(0, n), 0)
    buffer.copyToChannel(channels.subarray(n), 1)
    const part = audio.createBufferSource()
    part.buffer = buffer
    part.connect(audio.destination)
    part.onended=()=>part.disconnect()
    part.start(audioAt)
    audioAt += n / rate
  }
}
async function toggleSound() {
  if (!player) return
  try {
    if (!audio) audio = new AudioContext({latencyHint:'interactive'})
    sound=!sound
    clearInterval(audioTimer)
    if (sound) {
      await audio.resume()
      if (sound) { pumpAudio(); audioTimer=setInterval(pumpAudio, 25) }
    } else {
      await audio.suspend()
    }
  } catch(e) {
    sound=false
    clearInterval(audioTimer)
    msg('当前浏览器未能启用声音')
  }
  $('sound').classList.toggle('on', sound)
  $('sound').setAttribute('aria-pressed',String(sound))
}
addEventListener('pagehide',()=>{if(audio && sound)audio.suspend()})
addEventListener('pageshow',()=>{if(audio && sound)audio.resume().catch(()=>{})})
function prepareCanvas(canvas, w, h) {
  const k = devicePixelRatio
  if (canvas.width !== Math.round(w*k) || canvas.height !== Math.round(h*k)) {
    canvas.width = Math.round(w*k)
    canvas.height = Math.round(h*k)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(k,0,0,k,0,0)
  ctx.clearRect(0,0,w,h)
  return ctx
}
function disc(ctx, x, y, radius, fill, stroke, thickness) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2*Math.PI)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = thickness
    ctx.stroke()
  }
}
function drawMap(near, at) {
  const w=innerWidth, h=innerHeight
  const compact = w<865 || h<580
  const size = compact ? 23 : 30
  const top = document.querySelector('header').getBoundingClientRect().bottom+6
  const bottom = $('chart').getBoundingClientRect().top-5
  const pos = player.layout(w,h,top,bottom,size,at)
  const stamps = player.stamps()
  const ctx = prepareCanvas($('leaders'),w,h)
  $('pins').style.setProperty('--pin',size+'px')
  $('pins').style.setProperty('--pin-font',(compact?10:12)+'px')
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,top,w,bottom-top)
  ctx.clip()
  $('anchor').hidden = true
  stops.forEach((s,i) => {
    const px=pos[4*i], py=pos[4*i+1], x=pos[4*i+2], y=pos[4*i+3]
    const b=s.b
    b.hidden = x<0
    if (b.hidden) return
    b.style.left=x+'px'
    b.style.top=y+'px'
    b.classList.toggle('active',i===near)
    b.classList.toggle('stamped',!!stamps[i])
    ctx.beginPath()
    ctx.moveTo(px,py)
    ctx.lineTo(x,y)
    ctx.strokeStyle='#04191bc0'
    ctx.lineWidth=3
    ctx.stroke()
    ctx.strokeStyle= i===labelIndex ? '#ffc271' : '#f2fff5ec'
    ctx.lineWidth=1.2
    ctx.stroke()
    disc(ctx,px,py,2.65,'#f4ffec','#052127',1)
    if (i===labelIndex) {
      const tooltip=$('anchor')
      setText('anchor',s.label+'\n'+(s.at/1000).toFixed(2)+' km  ·  '+s.h.toFixed(2)+' m')
      tooltip.hidden=false
      const half=tooltip.offsetWidth/2+4
      tooltip.style.left=Math.max(half, Math.min(w-half,x))+'px'
      tooltip.style.top=(y<top+80?y+size/2+tooltip.offsetHeight+4:y-size/2-4)+'px'
    }
  })
  const [rx,ry,bearing]=pos.subarray(stops.length*4)
  const beat = .5 + .5*Math.sin(performance.now()*.005)
  disc(ctx,rx,ry,9+beat*4,'#8fcafe39','#ccedffa9',1.2)
  disc(ctx,rx,ry,6,'#3488fd','#fff',2)
  ctx.restore()
  if (!compact) {
    ctx.fillStyle='#eefcfc'
    ctx.font='13px sans-serif'
    ctx.fillText('点击彩色路线、驿站或海拔曲线前往  ·  拖动旋转  ·  滚轮缩放',Math.round(w*.03),top+18)
  }
  ctx.save()
  ctx.translate(w*.97-23,top+25)
  disc(ctx,0,0,21,'#08252c79','#e9ffff96',1)
  ctx.rotate(bearing)
  for (const color of ['#ffb573','#e4fcff']) {
    ctx.beginPath()
    ctx.moveTo(0,-14)
    ctx.lineTo(-3.6,0)
    ctx.lineTo(3.6,0)
    ctx.fillStyle=color
    ctx.fill()
    ctx.rotate(Math.PI)
  }
  ctx.translate(0,-20)
  ctx.rotate(-bearing)
  ctx.textAlign='center'
  ctx.fillStyle='#fff'
  ctx.font='bold 11px sans-serif'
  ctx.fillText('N',0,3)
  ctx.restore()
}
function drawChart(dist) {
  const canvas = $('profile')
  const w = canvas.clientWidth, h = canvas.clientHeight
  const ctx=prepareCanvas(canvas,w,h)
  const min=Math.min(...profile), span=Math.max(1,Math.max(...profile)-min)
  const y = v => h-8-(v-min)/span*(h-17)
  const grad=ctx.createLinearGradient(0,0,0,h)
  grad.addColorStop(0,'#73eec6bf')
  grad.addColorStop(1,'#4adfb431')
  ctx.beginPath()
  for (let i=0;i<profile.length;i++) ctx.lineTo(i*w/1024,y(profile[i]))
  ctx.strokeStyle='#96ebcc'
  ctx.lineWidth=1.5
  ctx.stroke()
  ctx.lineTo(w,h)
  ctx.lineTo(0,h)
  ctx.fillStyle=grad
  ctx.fill()
  ctx.fillStyle='#ffc878'
  for (const s of stops) ctx.fillRect(s.at/state[1]*w-1,h-7,2,6)
  const x = dist/state[1]*w
  const height=profile[Math.round(dist/state[1]*1024)]
  ctx.fillStyle='#fff'
  ctx.fillRect(x-.75,0,1.5,h)
  disc(ctx,x,y(height),4,'#ffc878','#fff',1.5)
  const legend=(dist/1000).toFixed(2)+' km · '+height.toFixed(0)+' m'
  canvas.setAttribute('aria-valuetext',legend)
  canvas.setAttribute('aria-valuemax',state[1])
  canvas.setAttribute('aria-valuenow',dist)
  setText('cursor',legend)
}
function hud() {
  const [at,length,v,h,g,map,view,rate,walk,paused,auto,near,stamp,sun,local,missing,tiles,filled,
    orbit,visiting,company,dressing,visible,distance,cat,compose,fov,ev,focus,cadence] = state
  const free = map <= .018 && !dressing
  placeHud(map>.97&&!dressing,free)
  const show = map > .9 && !dressing && !placing()
  document.body.classList.toggle('hide-ui',!visible)
  document.body.classList.toggle('dressing',!!dressing)
  document.body.classList.toggle('composing',!!compose)
  $('compose').hidden=!compose
  if(!compose && document.body.classList.contains('compact-lens')) foldCamera(false)
  $('last-shot').hidden=!compose || !photos.length || !visible
  $('thirds').hidden=!compose || !state[34] || !visible
  $('af').hidden=!compose || state[36]<0 || !visible
  if(compose){
    if (!$('af').hidden){
      $('af').style.left=state[36]*100+'%'
      $('af').style.top=state[37]*100+'%'
    }
    $('guide').setAttribute('aria-pressed',String(!!state[34]))
    $('with-route').hidden=!state[39]
    $('with-route').setAttribute('aria-pressed',String(!!state[40]))
    $('pan').setAttribute('aria-pressed',String(!!state[35]))
    const clock=sun<.305?'晨曦':sun<.46?'清晨':sun<.607?'正午':sun<.739?'午后':sun<.831?'日落':sun<.937?'暮色':'夜晚'
    for (const [id,val,label] of [['sun',sun,clock],['fov',fov,Math.round(fov)+'°'],['ev',ev,ev.toFixed(2)+' EV'],['focus',focus,focus.toFixed(2)]]) {
      const control=$('lens-'+id)
      if (Math.abs(control.valueAsNumber-val) > Number(control.step)*.51) control.value=val
      if (id==='sun' && control.getAttribute('aria-valuetext')!==clock) control.setAttribute('aria-valuetext',clock)
      setText('show-'+id,label)
    }
  }
  $('gear').hidden=!dressing
  $('hud').hidden=!free||!!compose
  $('controls').hidden=!free||!!compose
  $('ride').hidden=!free || !!orbit || !!visiting
  if (!show) {
    labelIndex=-1
    hovering=selecting=false
    $('anchor').hidden=true
  }
  document.body.classList.toggle('map',show)
  $('leaders').hidden=!show
  $('pins').hidden=!show
  $('chart').hidden=!show
  $('notice').hidden=near<0 || map>.03 || !!dressing || !!compose
  const bird=!!state[33]
  $('lens').hidden=!free || !(orbit || visiting || bird)
  setText('lens-label',bird?'点路线落地':compose?(state[35]?'拖动平移':state[36]<0?'点击对焦':'点选对焦'):'拖动环绕')
  $('flight').classList.toggle('on',bird)
  setText('flight',bird?'回地面':'鸟瞰')
  $('orbit').classList.toggle('on',!!orbit)
  setText('visit',visiting?'回到路上':'停靠')
  $('mountain').hidden=!!visiting
  setText('mountain',bird?(distance>1400?'局部':'群山'):(distance>210?'近景':'群山'))
  setText('range',distance>=1000?(distance/1000).toFixed(2)+' km':distance.toFixed(distance<100?1:0)+' m')
  if (dressing) {
    setText('gear-mode',walk?'切换骑行':'切换徒步')
    $('company').checked=!!company
    $('cat').checked=!!cat
    $('poles').checked=!!state[32]
    $('lens-slider').value=distance
    setText('lensval',distance.toFixed(1)+' m')
  }
  if (show && visible) {
    const preview = selecting || hovering ? pick : at
    drawMap(near,preview)
    drawChart(preview)
    return
  }
  setText('speed',v.toFixed(1))
  setText('grade',Math.abs(g)<.05?'0.0':(g>0?'+':'')+g.toFixed(1))
  setText('elev',h.toFixed(0))
  const totalKm=Math.round(length)/1000
  setText('distance',(at/1000).toFixed(2)+' / '+totalKm.toFixed(2)+' km')
  const source = local ? (currentBook?.city==='香港'&&!exploring()?(regionLoaded?'香港地形':'基础地形'):(regionLoaded?'深圳地形':'深圳起点地形')) : tiles ? (currentBook?.pack?'香港高程':'地形估算') : activeTerrain ? '加载地形中' : '程序地貌'
  setText('source',exploring()?viewModes[state[50]]+'  ·  '+(state[52]>0?'地图线形 + 参数延伸':'地形推演') :source+' · '+stops.length+' 站'+(filled?' · 地形补齐 '+filled+' 处':'')+(missing?' · 插值 '+missing+' 处':''))
  setText('rate',rate+'×')
  setText('stop',paused?'继续':'暂停')
  const upland=!exploring() && ['bride','falls','wukau','dragon'].includes(currentBook?.id)
  const activity=walk?(state[38]?'跑步':upland?'山径徒步':'徒步'):upland?(currentBook.id==='bride'?'山路骑行':'山地骑行'):'骑行'
  setText('activity',activity)
  setText('brake',walk?'减速':'刹车')
  setText('go',walk?'加速':'冲刺')
  setText('mode',walk?'换骑行':'换徒步')
  const modeTitle=(walk?'切换为骑行':'切换为徒步')+' · W'
  if($('mode').title!==modeTitle)$('mode').title=modeTitle
  $('jog').hidden=!walk
  $('jog').classList.toggle('on',!!state[38])
  $('jog').setAttribute('aria-pressed',String(!!state[38]))
  setText('jog',state[38]?'跑步中':'跑步')
  setText('camera',view===1 && walk?'目视':names[view])
  setText('light',sun<.49?'清晨':sun<.65?'正午':sun<.9?'日落':'夜间')
  $('auto').classList.toggle('on',!!auto)
  if (near!==lastStation && near>=0) {
    setText('station',stops[near].label+' · '+stops[near].h.toFixed(2)+' m')
    setText('desc',player.desc(near))
  }
  $('stamp').disabled=!!stamp
  if (near>=0) setText('stamp',stamp?'已打卡':stops[near].food?'补给打卡':'打卡')
  lastStation=near
}
function screenControl(){
  const page=document.documentElement
  const enter=page.requestFullscreen||page.webkitRequestFullscreen
  const exit=document.exitFullscreen||document.webkitExitFullscreen
  if(!enter||!exit||!(document.fullscreenEnabled||document.webkitFullscreenEnabled))return
  const current=()=>document.fullscreenElement||document.webkitFullscreenElement
  const refresh=()=>{
    const active=!!current(),label=active?'退出全屏':'全屏游玩'
    for(const b of [$('expand'),$('large-screen')]){
      b.hidden=false
      b.setAttribute('aria-label',label)
      b.setAttribute('aria-pressed',String(active))
      b.title=label
      b.onclick=async()=>{
        try{if(current())await exit.call(document);else await enter.call(page)}
        catch{msg('浏览器未能切换全屏')}
      }
    }
    $('large-screen').textContent=active?'退出全屏':'全屏'
  }
  document.addEventListener('fullscreenchange',refresh)
  document.addEventListener('webkitfullscreenchange',refresh)
  refresh()
}
async function engine() {
  const packed=await window.terraModule
  delete window.terraModule
  if(packed?.ok&&packed.body){
    try{
      const stream=packed.body.pipeThrough(new DecompressionStream('gzip'))
      const module=await WebAssembly.compileStreaming(new Response(stream,{headers:{'Content-Type':'application/wasm'}}))
      return await init({module_or_path:module})
    } catch(e){ console.info('使用兼容加载方式',e?.name) }
  }
  return init()
}
const timing={}
const mark=name=>{timing[name]=Math.round(performance.now());performance.mark('terraslice-'+name)}
let pendingShelf=null
async function start() {
  mark('start')
  const params=new URLSearchParams(location.search)
  // The route shelf is plain HTML. It can be browsed while shaders compile.
  const openBooks=bindBooks({
    depart:ride=>{
      if(state)return depart(ride)
      return new Promise(resolve=>{pendingShelf={ride,resolve}})
    },
    release:()=>{if(player)release()},
    cancel:()=>{stopBooking();if(pendingShelf){pendingShelf.resolve(false);pendingShelf=null}},
    snapshot:()=>state&&currentBook&&!placing()&&!exploring()?{ride:currentBook,metres:state[0],sun:state[13]}:null
  })
  if(params.has('routes')){
    $('open-gpx').disabled=true
    openBooks()
    mark('shelf')
  }
  const preset=location.hash.startsWith('#pin-')?location.hash.slice(1):params.get('scene')
  const ride=byId(preset?'full':params.get('ride'))||byId('full')
  let downloaded
  const payload=prepareBook(ride,AbortSignal.timeout(40000),true).then(x=>downloaded=x).catch(()=>null)
  setText('status','准备出发 · '+(preset?'山海点景':ride.title))
  const retry=new URL(location.href)
  retry.searchParams.set('webgl','1')
  $('boot-help').firstElementChild.href=retry
  // On a direct link the first shot may be far from the start district.
  // Fetch its detail alongside the module. The default start remains small.
  const requestedPlace=preset==='explore'||preset?.startsWith('place-')||preset?.startsWith('way-')||preset?.startsWith('pin-')
  let regional
  const nearby = (preset||ride.id!=='full') && !ride.pack ? fetchRegion('default').then(x=>regional=x) : null
  await engine()
  mark('module')
  if(regional && Player.prime_region(regional)){
    regionLoaded=true
    document.body.dataset.region='ready'
  }
  screenControl()
  const region = nearby ?? (ride.pack ? null : fetchRegion('default'))
  setText('status','正在铺设道路 · '+(preset?'山海点景':ride.section))
  resize()
  let gl = !navigator.gpu || params.has('webgl')
  const initial=downloaded?.data || new Uint8Array()
  try { player = await Player.launch(scene,gl,initial) }
  catch (err) {
    if (gl) throw err
    console.warn('WebGPU',err)
    const fresh=scene.cloneNode()
    scene.replaceWith(fresh)
    scene=fresh
    gl=true
    player=await Player.launch(scene,true,initial)
  }
  mark('gpu')
  const ready=await payload
  if(!preset&&ready){
    installed(ready,params,initial.length>0)
  }else{
    bookLabel(byId('full'))
    if(!ready)msg('这条路书暂未下载成功，已打开深圳全线。')
  }
  if (preset||(ride.id!=='full'&&!ride.pack)) {
    if(requestedPlace)await getPlaces()
    const initial = await Promise.race([region,new Promise(resolve=>setTimeout(resolve,(requestedPlace||preset==='photo'||preset==='avenue-photo')?3000:70))])
    if (!regionLoaded && initial && player.install_region(initial)) {
      regionLoaded=true
      document.body.dataset.region='ready'
    }
  }
  document.body.dataset.backend=gl?'WebGL2':'WebGPU'
  addControls()
  mark('course')
  addEventListener('popstate',()=>location.reload())
  updateRoute()
  if(preset&&!player.scenic_start(preset)&&requestedPlace){player.key('i');msg('附近道路暂未匹配，可点地图按地形生成')}
  let last = performance.now()
  function tick(now) {
    // Freeze simulation as well as the camera while browsing. Keep queued
    // terrain work deferred so it cannot replace an opened course mid-tick.
    if(state&&$('books').open){last=now;requestAnimationFrame(tick);return}
    state=player.frame(Math.min(.05,(now-last)/1000))
    last=now
    hud()
    if (!state[25] && terrainCommits.length) {
      for (const commit of terrainCommits.splice(0)) commit()
    }
    requestAnimationFrame(tick)
  }
  tick(last)
  $('loading').hidden=true
  document.body.dataset.playable='true'
  mark('drawn')
  if(pendingShelf){
    const pending=pendingShelf
    pendingShelf=null
    depart(pending.ride).then(pending.resolve,()=>pending.resolve(false))
  }else $('open-gpx').disabled=false
  requestAnimationFrame(() => requestAnimationFrame(() => {
    mark('presented')
    document.body.dataset.frame='presented'
    document.body.dataset.boot=JSON.stringify(timing)
    loadRegion(region??fetchRegion('default'))
    getPlaces()
  }))
}
start().catch(e => {
  if($('books').open)$('books').close()
  console.error(e)
  setText('status','无法启动 3D 画面，请试试兼容模式或使用新版浏览器。')
  $('boot-help').hidden=false
})
