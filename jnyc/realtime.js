// Fields from GTFS Realtime FeedMessage. Pbf skips unknown fields.
window.railFeed = function (bytes) {
  const trip = (k,o,p) => {
    if(k===1)o.id=p.readString()
    if(k===5)o.line=p.readString()
  }
  const event=(k,o,p)=>{if(k===2)o.time=p.readVarint()}
  const stop=(k,o,p)=>{
    if(k===4)o.stop=p.readString()
    if(k===2||k===3)o.time=p.readMessage(event,{}).time||o.time
    if(k===5)o.skipped=p.readVarint()===1
  }
  const update=(k,o,p)=>{
    if(k===1)o.trip=p.readMessage(trip,{})
    if(k===2)o.calls.push(p.readMessage(stop,{}))
  }
  const vehicle=(k,o,p)=>{
    if(k===1)o.trip=p.readMessage(trip,{})
    if(k===4)o.status=p.readVarint()
    if(k===5)o.ts=p.readVarint()
    if(k===7)o.stop=p.readString()
  }
  const trains=[], calls=new Map(), lineByTrip=new Map()
  const entity=(k,o,p)=>{
    if(k===3){
      const u=p.readMessage(update,{calls:[]})
      if(u.trip)lineByTrip.set(u.trip.id,u.trip.line)
      if(u.trip)calls.set(u.trip.id,u.calls.filter(c=>!c.skipped))
    }
    if(k===4)trains.push(p.readMessage(vehicle,{status:2}))
  }
  const header=(k,o,p)=>{if(k===3)o.ts=p.readVarint()}
  const feed = new Pbf(new Uint8Array(bytes)).readFields((k,o,p)=>{
    if(k===1)o.ts=p.readMessage(header,{}).ts
    if(k===2)p.readMessage(entity,{})
  },{})
  return {time:feed.ts, calls, lineByTrip, trains:trains.filter(t=>t.trip&&t.stop).map(t=>({...t,calls:calls.get(t.trip.id)||[]}))}
}
