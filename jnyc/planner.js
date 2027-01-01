// Plan on the device. Ride edges are directed; each boarding adds a wait allowance.
window.nycPlanner = function({stations,routes}) {
  const station=id=>stations[id.replace(/[NS]$/,'')]
  const point=id=>station(id).slice(1)
  const distance=(a,b)=>Math.hypot((a[0]-b[0])*111200,(a[1]-b[1])*84300)
  const walk=(a,b)=>Math.ceil(distance(a,b)*1.28/76)
  const stops=[]
  for(const r of routes){
    if(['FX','6X','7X','Z','SI'].includes(r.l))continue
    r.s.forEach((id,i)=>stops.push({id,i,r,xy:point(id)}))
  }
  function plan(a,b){
    // One node per platform and service. Keep the best arrival and its predecessor.
    const end=stops.length, cost=Array(end+1).fill(Infinity), prev=[],done=new Set()
    function relax(j,k,step){
      const c=(j<0?0:cost[j])+step.min
      if(c<cost[k]){cost[k]=c;prev[k]={j,step}}
    }
    function board(j,xy,k){
      const v=stops[k], meters=distance(xy,v.xy)
      if(meters>(j<0?1400:420))return
      if(v.id==='904246' && v.r.l==='Q70')return // drop-off only
      const wait=['M60','Q70'].includes(v.r.l)?8:5
      relax(j,k,{from:xy,to:v.xy,wait,min:walk(xy,v.xy)+wait})
    }
    stops.forEach((_,k)=>board(-1,a,k))
    if(distance(a,b)<1800)relax(-1,end,{from:a,to:b,min:walk(a,b)})
    while(true){
      let j=end
      for(let k=0;k<end;k++)if(!done.has(k)&&cost[k]<cost[j])j=k
      if(j===end)break
      done.add(j)
      const {r,i,xy}=stops[j]
      if(distance(xy,b)<1400)relax(j,end,{from:xy,to:b,min:walk(xy,b)})
      if(i+1<r.s.length)relax(j,j+1,{r,i,last:i+1,min:Math.max(.5,r.m[i+1]-r.m[i])})
      if(prev[j].step.r)stops.forEach((s,k)=>{if(s.r!==r)board(j,xy,k)})
    }
    if(!prev[end])return null
    const steps=[]
    for(let k=end;k>=0;k=prev[k].j){
      const s=prev[k].step
      if(s.r&&steps[0]?.r===s.r){steps[0].i=s.i;steps[0].min+=s.min}
      else steps.unshift(s)
    }
    return {steps,total:Math.ceil(cost[end])}
  }
  return {station,point,plan,distance}
}
