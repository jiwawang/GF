(() => {
  'use strict'
  const $=id=>document.getElementById('tr'+id)
  const net=window.nycNetwork,{station,point,plan,distance}=nycPlanner(net)
  const map=L.map('trMap',{scrollWheelZoom:false,zoomSnap:.25}).setView([40.77,-73.96],12)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
  const paths=L.layerGroup().addTo(map), vehicles=L.layerGroup().addTo(map)
  const dayLines=[['1','7','M60'],['4','A','C','R','7','1'],['1','F','E','B','D','M'],['C','1'],['1','D','6','7','Q70']]
  const busName = {M60:'M60-SBS',Q70:'Q70-SBS'}
  const colors={'123':'#cf2331','456':'#008054','7':'#8b3498',ACE:'#1659ac',BDFM:'#c34a09',NQRW:'#926700',G:'#54811f',JZ:'#80502a',M60:'#006ca4',Q70:'#006ca4'}
  const color=l=>colors[l]||Object.entries(colors).find(([k])=>k.includes(l))?.[1]||'#454965'
  const name=id=>station(id)?.[0]||id
  const coords=s=>[s.lat,s.lon]
  const places=new Map()
  function addPlace(label,xy){
    if(!places.has(label))$('Places').append(new Option(label,label))
    places.set(label,xy)
    return label
  }
  const stopLabel=s=>s.home?'住处 · W 103 St':s.name
  for(const d of TRIP.days)for(const s of d.stops)if(s.lat!=null)addPlace(stopLabel(s),coords(s))
  for(const g of TRIP.food.groups)for(const s of g.items)if(s.lat!=null)addPlace(s.name,coords(s))
  const linesByStop=new Map()
  for(const r of net.routes)for(const id of r.s){
    const key=id.replace(/[NS]$/,'')
    if(!linesByStop.has(key))linesByStop.set(key,new Set())
    linesByStop.get(key).add(r.l)
  }
  for(const [key,lines] of linesByStop)addPlace(name(key)+' · '+[...lines].join('/')+' ('+key+')',point(key))
  const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'numeric',day:'numeric',year:'numeric',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
  const now=Object.fromEntries(ny.formatToParts().map(x=>[x.type,x.value]))
  const today=TRIP.days.findIndex(d=>d.date===now.month+'/'+now.day)
  let day=0, result,origin,dest,focus='',selection,active=[],pick,revision=0
  const button=(root,text,run)=>{
    const b=document.createElement('button');b.textContent=text;b.type='button';b.onclick=run;root.append(b);return b
  }
  function write(root,text,tag='p'){
    const n=document.createElement(tag);n.textContent=text;root.append(n);return n
  }
  function setDay(i,leg){
    day=i
    Array.from($('Days').children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
    const d=TRIP.days[i],sel=$('Leg')
    sel.replaceChildren()
    d.legs.forEach((l,j)=>{
      if(!['subway','bus'].includes(l.mode))return
      const a=d.stops[j],b=d.stops[j+1]
      sel.add(new Option((l.depart||a.t)+'　'+a.name+' → '+b.name,j))
      if(i===today&&a.t<=now.hour+':'+now.minute)sel.value=j
    })
    if(leg!=null)sel.value=leg
    loadLeg()
  }
  function loadLeg(){
    const d=TRIP.days[day],j=+$('Leg').value
    $('From').value=stopLabel(d.stops[j])
    $('To').value=stopLabel(d.stops[j+1])
    if(d.legs[j].mode==='bus'&&!d.legs[j].rides){
      const inbound=day===0
      $(inbound?'From':'To').value=addPlace('LGA · Terminal B（按实际航站楼调整）',point(inbound?'904417':'904418'))
    }
    run(d.legs[j].rides)
  }
  $('Leg').onchange=loadLeg
  TRIP.days.forEach((d,i)=>{
    button($('Days'),d.date,()=>setDay(i))
    document.querySelectorAll('#day-'+d.id+' .leg .txt').forEach((e,j)=>{
      if(!['subway','bus'].includes(d.legs[j].mode))return
      const b=button(e,'查车与规划 ↗',()=>{setDay(i,j);document.getElementById('transit').scrollIntoView()})
      b.className='trLink'
    })
  })
  function resolve(input){
    const q=input.value.trim()
    if(places.has(q))return places.get(q)
    const matches=[...places.keys()].filter(k=>k.toLowerCase().includes(q.toLowerCase()))
    if(q&&matches.length===1){input.value=matches[0];return places.get(matches[0])}
  }
  function scheduledRoute(a,b,rides){
    const steps=[]
    let from=a
    for(const [line,start,end] of rides){
      const r=net.routes.find(p=>p.l===line&&p.s.includes(start)&&p.s.indexOf(end)>p.s.indexOf(start))
      if(!r)return plan(a,b)
      const i=r.s.indexOf(start),last=r.s.indexOf(end)
      const to=point(start)
      const wait=busName[line]?8:5
      steps.push({from,to,wait,min:wait+Math.ceil(distance(from,to)/60)})
      steps.push({r,i,last,min:r.m[last]-r.m[i]})
      from=point(end)
    }
    steps.push({from,to:b,min:Math.ceil(distance(from,b)/60)})
    return {steps,total:Math.ceil(steps.reduce((sum,s)=>sum+s.min,0))}
  }
  function run(ridesForLeg){
    pick=null
    const a=resolve($('From')),b=resolve($('To'))
    const link=$('Google')
    link.href='https://www.google.com/maps/dir/?api=1&travelmode=transit&origin='+encodeURIComponent(a||$('From').value)+'&destination='+encodeURIComponent(b||$('To').value)
    if(!a||!b){
      result=null;selection=null;active=[];revision++
      paths.clearLayers();vehicles.clearLayers()
      for(const id of ['Steps','Lines','Board','Status'])$(id).replaceChildren()
      $('Bus').hidden=true;$('Embed').open=false
      $('Msg').textContent='请在下拉列表中选一个地点或在地图选点。其他地址可点下方 Google 地图。'
      return
    }
    origin=a;dest=b
    result=Array.isArray(ridesForLeg)?scheduledRoute(a,b,ridesForLeg):plan(a,b)
    $('Msg').textContent=result?'':'超出地铁、M60 和 Q70 的规划范围，请用下方 Google 地图查看其他交通方式。'
    const out=$('Steps');out.replaceChildren()
    const rides=result?.steps.filter(s=>s.r)||[]
    if(result){
      write(out,'约 '+result.total+' 分钟 · '+(rides.length?rides.length===1?'直达':(rides.length-1)+' 次换乘':'步行')+'（估算）','div').className='trSummary'
      for(const s of result.steps){
        if(!s.r){
          const n=s.min-(s.wait||0)
          if(n>0)write(out,'步行约 '+n+' 分钟')
        }else{
          const text=s.r.l+'　'+name(s.r.s[s.i])+' → '+name(s.r.s[s.last])+' · '+(s.last-s.i)+' 站'
          button(out,text,()=>{view(s.r.l,s.r.s[s.i]);$('Map').scrollIntoView({block:'center'})})
          write(out,'往 '+s.r.h+' · 车程约 '+Math.ceil(s.min)+' 分钟')
        }
      }
      if(Array.isArray(ridesForLeg)&&rides.some(s=>s.r.l==='Q70'))write(out,'12:50 从 Malii 出发，14:30 目标抵达 C 航站楼。74 St 换免费 Q70-SBS，跟黄色飞机标志，站号 551576。元旦按周日班次，请预留换乘和堵车时间。','p')
      write(out,'含估算候车时间。步行虚线不代表可通行道路，请核对当日服务与步行导航。','small')
    }
    active=[...new Set([...rides.map(s=>s.r.l),...dayLines[day]])]
    view('')
  }
  $('Go').onclick=run
  $('Swap').onclick=()=>{const a=$('From'),b=$('To');[a.value,b.value]=[b.value,a.value];run()}
  for(const k of ['From','To']){
    $(k).onfocus=()=>$(k).select()
    $(k).onkeydown=e=>{if(e.key==='Enter')run()}
  }
  $('GPS').onclick=()=>{
    const fail=()=>{$('Msg').textContent='定位不可用，请允许定位或在地图选起点。'}
    if(!navigator.geolocation)return fail()
    $('Msg').textContent='正在定位…'
    navigator.geolocation.getCurrentPosition(({coords:c})=>{
      $('From').value=addPlace('我的位置',[c.latitude,c.longitude]);run()
    },fail,{timeout:10000,enableHighAccuracy:true})
  }
  function pickPoint(which){
    pick=which
    $('Msg').textContent='请点地图设置'+(pick==='From'?'起点':'终点')
    $('Map').scrollIntoView({block:'center'})
  }
  $('PickA').onclick=()=>pickPoint('From')
  $('PickB').onclick=()=>pickPoint('To')
  map.on('click',e=>setPoint([e.latlng.lat,e.latlng.lng]))
  function setPoint(xy){
    if(!pick)return
    $(pick).value=addPlace('地图 · '+xy.map(x=>x.toFixed(5)).join(', '),xy);run()
  }
  const groups={'1234567GS':'','ACEH':'-ace','BDFM':'-bdfm','NQRW':'-nqrw','G':'-g','JZ':'-jz','L':'-l'}
  const group=l=>l==='G'?'-g':Object.entries(groups).find(([k])=>k.includes(l))?.[1]
  function marker(xy,label,c,layer,desc){
    const html='<span class="trainPin" style="--route:'+c+'">'+label+'</span>'
    return L.marker(xy,{icon:L.divIcon({className:'',html,iconSize:[26,26]}),title:desc}).bindPopup(write(document.createDocumentFragment(),desc,'span')).addTo(layer)
  }
  function showStop(l,id){
    selection={l,id}
    render()
    if(busName[l]){
      $('Board').replaceChildren()
      write($('Board'),name(id)+' · 站号 '+id,'strong')
      const a=write($('Board'),'查本站实时公交 ↗','a')
      a.href='https://bustime.mta.info/?search='+id
      a.target='_blank';a.rel='noopener'
    }
  }
  function draw(r,start,end){
    const c=color(r.l)
    const path=r.path.slice(r.idx[start],r.idx[end]+1)
    L.polyline(path,{color:c,weight:5,opacity:.83}).addTo(paths)
    for(let j=start;j<=end;j++){
      const id=r.s[j]
      L.circleMarker(point(id),{radius:5,color:c,fillColor:'white',weight:2,fillOpacity:1,bubblingMouseEvents:false})
        .bindTooltip(name(id)).on('click',()=>{if(!pick)showStop(r.l,id);else setPoint(point(id))}).addTo(paths)
    }
    return path
  }
  function view(line,boarding){
    focus=line;selection=null;revision++
    paths.clearLayers();vehicles.clearLayers();$('Lines').replaceChildren()
    for(const l of ['',...active]){
      const b=button($('Lines'),busName[l]||l||'本段路线',()=>view(l))
      if(l){b.className='routeBadge';b.style.setProperty('--route',color(l))}
      b.setAttribute('aria-pressed',l===focus)
    }
    $('Steps').hidden=!!focus
    const pts=[],rides=result?.steps.filter(s=>s.r)||[]
    if(focus){
      for(const r of net.routes.filter(r=>r.l===focus))pts.push(...draw(r,0,r.s.length-1))
      const first=rides.find(s=>s.r.l===focus)
      const id=boarding||first?.r.s[first.i]||(focus==='Q70'?'551576':null)||net.routes.filter(r=>r.l===focus).flatMap(r=>r.s).sort((a,b)=>distance(origin,point(a))-distance(origin,point(b)))[0]
      if(id)selection={l:focus,id}
      if(busName[focus]){
        const branch=net.routes.find(r=>r.l===focus&&r.s.includes(id))
        if(branch){
          const stop=id
          marker(point(stop),'站','#006ca4',paths,name(stop))
        }
      }
    }else{
      pts.push(origin,dest)
      for(const s of result?.steps||[]){
        if(s.r)pts.push(...draw(s.r,s.i,s.last))
        else L.polyline([s.from,s.to],{color:'#413953',dashArray:'4 6',weight:4}).addTo(paths)
      }
      marker(origin,'起','#147365',paths,$('From').value)
      marker(dest,'终','#bd4035',paths,$('To').value)
      if(rides.length)selection={l:rides[0].r.l,id:rides[0].r.s[rides[0].i]}
    }
    if(pts.length)map.fitBounds(pts,{padding:[24,24],maxZoom:16,animate:false})
    const bus=busName[focus||rides.find(s=>busName[s.r.l])?.r.l]
    const panel=$('Bus'), link=panel.querySelector('a'), frame=panel.querySelector('iframe')
    panel.hidden=!bus
    if(!bus||bus!==panel.dataset.line){
      $('Embed').open=false
      frame.removeAttribute('src')
    }
    panel.dataset.line=bus||''
    if(bus){
      link.href='https://bustime.mta.info/?search='+bus
      link.textContent=bus+' · 打开 MTA Bus Time 看车辆 ↗'
      frame.title=bus+' 实时公交位置'
    }
    refresh()
  }
  const cache=new Map(),pending=new Map()
  function fetchGroup(g,force){
    if(pending.has(g))return pending.get(g)
    if(!force&&Date.now()-cache.get(g)?.loaded<20000)return Promise.resolve()
    const url='https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs'+g
    const task=fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)})
      .then(res=>{if(!res.ok)throw Error(res.status);return res.arrayBuffer()})
      .then(buf=>cache.set(g,{...railFeed(buf),loaded:Date.now()}))
      .catch(()=>cache.delete(g)).finally(()=>pending.delete(g))
    pending.set(g,task)
    return task
  }
  function shown(){
    if(focus)return [focus]
    const lines=result?.steps.filter(s=>s.r).map(s=>s.r.l)||[]
    return [...new Set(lines.length?lines:active)]
  }
  async function refresh(force=false){
    const rev=++revision
    const feeds=[...new Set(shown().map(group).filter(g=>g!==undefined))]
    render()
    if(!feeds.length){if(busName[selection?.l])showStop(selection.l,selection.id);return}
    if(!feeds.some(g=>cache.has(g)))$('Status').textContent='正在向 MTA 获取列车位置…'
    await Promise.all(feeds.map(g=>fetchGroup(g,force)))
    if(rev===revision)render()
  }
  function render(){
    vehicles.clearLayers()
    const board=$('Board');board.replaceChildren()
    const now=Date.now()/1000
    let count=0,times=[],missing=[]
    for(const l of shown()){
      if(busName[l])continue
      const data=cache.get(group(l))
      if(!data?.time||Math.abs(now-data.time)>150){missing.push(l);continue}
      times.push(data.time)
      const trains=data.trains.filter(t=>t.trip.line===l&&station(t.stop)&&(!t.ts||Math.abs(now-t.ts)<240))
      count+=trains.length
      for(const t of trains){
        const text=l+' 线 · '+(['进站','停靠','驶向'][t.status]||'接近')+' '+name(t.stop)
        const terminal=t.calls.at(-1)?.stop
        const m=marker(point(t.stop),l+(t.stop.endsWith('N')?'↑':'↓'),color(l),vehicles,text+(terminal?' · 预计终点 '+name(terminal):''))
        m.on('click',()=>{if(pick)setPoint(point(t.stop));else {showStop(l,t.stop);write($('Board'),text+(terminal?' · 预计终点 '+name(terminal):''),'strong')}})
      }
      if(selection?.l!==l)continue
      write(board,l+' 线 · '+name(selection.id)+' 预计到站','strong')
      const base=selection.id.replace(/[NS]$/,'')
      for(const suffix of ['N','S']){
        const id=base+suffix
        const r=net.routes.find(r=>r.l===l&&r.s.includes(id))
        if(!r||r.s.at(-1)===id)continue
        const arrivals=[]
        for(const [trip,calls] of data.calls){
          if(data.lineByTrip.get(trip)!==l)continue
          const call=calls.find(c=>c.stop===id&&c.time>=now-15)
          if(call)arrivals.push(Math.max(0,Math.round((call.time-now)/60)))
        }
        const mins=arrivals.sort((a,b)=>a-b).slice(0,3)
        write(board,(suffix==='N'?'↑ ':'↓ ')+'往 '+r.h+'　'+(mins.length?mins.map(n=>n?n+' 分':'即将到站').join(' · '):'暂无预测'))
      }
      write(board,'方向按常规终点标注，支线及短线请核对车头。','small')
    }
    const stamp=times.length?new Date(Math.min(...times)*1000).toLocaleTimeString('zh-CN',{timeZone:'America/New_York',hour12:false}):''
    $('Status').textContent=[
      stamp?'纽约 '+stamp+' · MTA 报告 '+count+' 列 · 每 30 秒更新。图标为当前站或下一站，点站看预测。':'',
      missing.length?missing.join('/')+' 线数据过期或暂不可用。':'',
      !$('Bus').hidden?'公交线路图 · 点下方 MTA 链接看车辆位置与服务提醒。':''
    ].join(' ')
  }
  $('Embed').ontoggle=()=>{
    const f=$('Bus').querySelector('iframe')
    if($('Embed').open)f.src=$('Bus').querySelector('a').href
    else f.removeAttribute('src')
  }
  $('Refresh').onclick=()=>{
    if($('Embed').open)$('Bus').querySelector('iframe').src=$('Bus').querySelector('a').href
    refresh(true)
  }
  setInterval(()=>{if(!document.hidden)refresh(true)},30000)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true)})
  const requested=TRIP.days.findIndex(d=>['#'+d.id,'#day-'+d.id].includes(location.hash))
  setDay(requested>=0?requested:Math.max(0,today))
})()
