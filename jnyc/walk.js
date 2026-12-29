(() => {
  'use strict'
  const ui = k => document.getElementById('walk'+k)
  const ny = {timeZone:'America/New_York'}
  const date = new Intl.DateTimeFormat('sv-SE',ny)
  const clock = new Intl.DateTimeFormat('zh-CN',{...ny,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const today = () => date.format(Date.now())
  const day = ui('Day'), start = ui('Start'), end = ui('End'), info = ui('Info')
  const follow = ui('Follow'), awake = ui('Awake')
  let db,watch=null,paused=false,cut=true,version=0,loading=false,lock=null
  let points=[],meters=0,seconds=0,seen=new Set(),map,group,line,lastDot
  const places=(window.TRIP?.days||[]).flatMap(d=>d.stops).filter(s=>Number.isFinite(s.lat)&&!s.home)
  const xy=p=>[p.lat,p.lon]
  const dist=(p,q)=>Math.hypot((p.lat-q.lat)*111200,(p.lon-q.lon)*111200*Math.cos(p.lat*Math.PI/180))
  const active=()=>watch!==null
  function controls(){
    const live=active(), busy=live||paused
    day.disabled=busy||loading
    start.disabled=!db||loading||(!busy&&day.value!==today())
    start.textContent=live?'暂停记录':paused?'继续记录':points.length?'接着记录':'开始记录'
    end.hidden=!busy
    ui('State').textContent=live?'● 记录中':paused?'已暂停':points.length?'已保存':'未开始'
    ui('Nav').classList.toggle('active',live)
    ui('Nav').textContent=live?'● 足迹 '+(meters/1000).toFixed(2)+' km':'👣 足迹'
    ui('Km').textContent=(meters/1000).toFixed(2)
    ui('Count').textContent=points.length
    ui('Time').textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,Math.floor(seconds%60)].map(n=>String(n).padStart(2,'0')).join(':')
    ui('Delete').disabled=busy||loading||!points.length
    ui('Export').disabled=loading||!points.length
    ui('Fit').disabled=!points.length
  }
  function initMap(){
    if(map||!window.L)return
    map=L.map('walkMap',{scrollWheelZoom:false}).setView([40.757,-73.97],11)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
    group=L.layerGroup().addTo(map)
    map.on('dragstart',()=>follow.setAttribute('aria-pressed','false'))
  }
  function fit(){
    if(!map||!points.length)return
    map.invalidateSize()
    map.fitBounds(points.map(xy),{padding:[25,25],maxZoom:17,animate:false})
  }
  function visit(p){
    for(const s of places){
      const key=s.lat.toFixed(4)+","+s.lon.toFixed(4)
      if(seen.has(key)||dist(p,s)>85)continue
      const box=ui('Visits')
      if(!seen.size){
        const h=document.createElement('b');h.textContent='轨迹附近的行程地点 · 点名称定位';box.append(h)
      }
      seen.add(key)
      const b=document.createElement('button')
      b.textContent=clock.format(p.t)+' '+s.name
      b.onclick=()=>{
        follow.setAttribute('aria-pressed','false')
        if(map)map.setView(xy(p),17)
        ui('Map').scrollIntoView({block:'center'})
      }
      box.append(b)
    }
  }
  function append(p){
    const prev=points.at(-1)
    if(prev&&!p.cut){
      meters+=dist(p,prev)
      seconds+=(p.t-prev.t)/1000
    }
    points.push(p)
    visit(p)
    if(!map)return
    if(!line||p.cut){
      line=L.polyline([],{color:'#0c7967',weight:5,opacity:.9}).addTo(group)
      L.circleMarker(xy(p),{radius:5,color:'white',fillColor:'#0c7967',fillOpacity:1,weight:2}).addTo(group).bindPopup('起步 · '+clock.format(p.t))
    }
    line.addLatLng(xy(p))
    if(!lastDot)lastDot=L.circleMarker(xy(p),{radius:7,color:'white',fillColor:'#2453d1',fillOpacity:1,weight:2}).addTo(group)
    lastDot.setLatLng(xy(p)).bringToFront().bindPopup('最后记录 · '+clock.format(p.t))
  }
  function reset(){
    points=[];meters=seconds=0;line=lastDot=null;cut=true;seen.clear()
    group?.clearLayers();ui('Visits').replaceChildren()
  }
  function choose(key){
    if(!Array.from(day.options).some(o=>o.value===key))day.add(new Option(key,key),0)
    day.value=key
  }
  function load(){
    loading=true;reset();controls()
    const req=db.transaction('track').objectStore('track').index('day').getAll(day.value)
    req.onsuccess=()=>{
      req.result.sort((a,b)=>a.t-b.t).forEach(append)
      loading=false;controls();fit()
      info.textContent=points.length?'已读取本机轨迹，最后记录于 '+clock.format(points.at(-1).t)+'。': '点开始并允许精确定位。仅从开始时记录，无法补回之前的路程。'
    }
    req.onerror=()=>{info.textContent='读取失败，请重新打开网页。'}
  }
  async function power(){
    const want=()=>awake.checked&&active()&&!document.hidden
    if(!want()){
      const old=lock;lock=null;ui('Power').textContent=''
      if(old)await old.release().catch(()=>{})
      return
    }
    if(lock)return
    try{
      const token=await navigator.wakeLock.request('screen')
      if(!want()||lock){await token.release();return}
      lock=token;ui('Power').textContent='已保持亮屏，会增加耗电。'
      token.addEventListener('release',()=>{
        if(token===lock){lock=null;ui('Power').textContent='系统已解除亮屏，请注意锁屏。'}
      })
    }catch{ui('Power').textContent='系统未允许保持亮屏，请手动保持屏幕开启。'}
  }
  function stop(pause,message){
    version++
    if(active())navigator.geolocation.clearWatch(watch)
    watch=null;paused=pause;cut=true
    info.textContent=message
    controls();power()
  }
  function locate(pos){
    const c=pos.coords
    if(!Number.isFinite(c.accuracy)||c.accuracy>45||Math.abs(Date.now()-pos.timestamp)>30000){
      info.textContent='正在等更准确的定位，请到开阔处。';return
    }
    const p={lat:c.latitude,lon:c.longitude,t:Math.round(pos.timestamp),day:date.format(pos.timestamp),cut}
    if(p.day!==day.value){
      if(p.day!==today())return
      choose(p.day);reset();p.cut=true
    }
    const prev=points.at(-1)
    if(c.speed!=null&&c.speed>3.5){cut=true;info.textContent='移动较快，已跳过这个点。乘车请暂停。';return}
    if(prev&&!p.cut){
      const dt=(p.t-prev.t)/1000, d=dist(p,prev)
      if(dt<=0)return
      if(dt>90)p.cut=true
      else if(d<Math.max(6,c.accuracy*.65)||dt<3)return
      else if(d/dt>3.5){if(d>80)cut=true;return}
    }
    cut=false
    const tx=db.transaction('track','readwrite')
    tx.objectStore('track').add(p)
    tx.onabort=()=>stop(false,'本机保存失败，请立即导出当前轨迹并检查剩余空间。')
    append(p);controls()
    if(map&&follow.getAttribute('aria-pressed')==='true')map.setView(xy(p),Math.max(16,map.getZoom()),{animate:false})
    info.textContent=clock.format(p.t)+' · 定位精度约 '+Math.round(c.accuracy)+' 米 · 自动保存到本机'
  }
  start.onclick=()=>{
    if(active()){stop(true,'已暂停。继续时将另起一段，不计暂停期间的距离。');return}
    if(!navigator.geolocation){info.textContent='当前浏览器不支持定位，请用手机 Safari 或 Chrome 打开。';return}
    if(!paused&&day.value!==today()){choose(today());load();return}
    const id=++version
    cut=true;paused=false
    follow.setAttribute('aria-pressed','true')
    info.textContent='正在定位，请允许此网站使用精确位置…'
    try{
      watch=navigator.geolocation.watchPosition(p=>{if(id===version)locate(p)},err=>{
        if(id!==version)return
        if(err.code===1)stop(false,'未获得定位权限。请在浏览器的网站设置里允许定位，再点开始。')
        else {cut=true;info.textContent='暂时没有定位信号，正在重试。'}
      },{enableHighAccuracy:true,maximumAge:0,timeout:25000})
      controls();power()
    }catch{stop(false,'无法启动定位，请检查浏览器权限。')}
  }
  end.onclick=()=>{stop(false,points.length?'已结束。可按日期回看或导出 GPX。':'已结束，本次未取得有效定位。');fit()}
  day.onchange=load
  ui('Fit').onclick=()=>{follow.setAttribute('aria-pressed','false');fit()}
  follow.onclick=()=>{
    const on=follow.getAttribute('aria-pressed')!=='true'
    follow.setAttribute('aria-pressed',String(on))
    if(map&&on&&points.length)map.setView(xy(points.at(-1)),17)
  }
  awake.onchange=power
  document.addEventListener('visibilitychange',()=>{
    power()
    if(active()&&document.hidden)cut=true
    if(!document.hidden&&!active()&&!paused&&!loading&&db&&!Array.from(day.options).some(o=>o.value===today())){choose(today());load()}
  })
  setInterval(()=>{
    if(!db||loading||paused||active()||document.hidden)return
    if(!Array.from(day.options).some(o=>o.value===today())){choose(today());load()}
  },30000)
  window.addEventListener('pagehide',()=>{if(active())stop(false,'页面已离开，点击接着记录。')})
  ui('Export').onclick=()=>{
    const rows=['<?xml version="1.0" encoding="UTF-8"?>','<gpx version="1.1" creator="NYC Walk" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>'+day.value+'</name><trkseg>']
    points.forEach((p,i)=>{
      if(i&&p.cut)rows.push('</trkseg><trkseg>')
      rows.push('<trkpt lat="'+p.lat+'" lon="'+p.lon+'"><time>'+new Date(p.t).toISOString()+'</time></trkpt>')
    })
    rows.push('</trkseg></trk></gpx>')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([rows.join('\n')],{type:'application/gpx+xml'}))
    a.download='NYC-'+day.value+'.gpx';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }
  ui('Delete').onclick=()=>{
    if(active()||paused||!confirm('永久删除 '+day.value+' 在此浏览器的全部步行轨迹？'))return
    const tx=db.transaction('track','readwrite')
    const cursor=tx.objectStore('track').index('day').openCursor(day.value)
    cursor.onsuccess=()=>{const c=cursor.result;if(c){c.delete();c.continue()}}
    loading=true;controls()
    tx.oncomplete=()=>{day.remove(day.selectedIndex);choose(today());load()}
    tx.onabort=()=>{loading=false;controls();info.textContent='删除失败，请重试。'}
  }
  initMap()
  const failed=()=>{start.disabled=true;info.textContent='无法使用本机存储，请退出无痕模式或允许网站保存数据。'}
  try{
    const request=indexedDB.open('jnyc-walk',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('track',{autoIncrement:true}).createIndex('day','day')
    request.onerror=failed
    request.onsuccess=()=>{
      db=request.result
      const q=db.transaction('track').objectStore('track').index('day').openKeyCursor(null,'nextunique')
      q.onerror=failed
      q.onsuccess=()=>{const c=q.result;if(c){choose(c.key);c.continue()}else{choose(today());load()}}
    }
  }catch{failed()}
})()
