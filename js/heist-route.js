// Flood once per destination. Conservative 1m cells include the half-cell
// margin so connecting their centres cannot cut through a building.
const N=221, mid=110;
const index=(x,z)=>x+mid+(z+mid)*N;
const point=i=>({x:i%N-mid,z:Math.floor(i/N)-mid});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function router(walls, driving=false){
  const blocked=new Uint8Array(N*N), margin=driving?2.9:0.96;
  for(const c of walls){
    for(let z=Math.max(-mid,Math.ceil(c.z-c.hz-margin));z<=Math.min(mid,c.z+c.hz+margin);z++){
      for(let x=Math.max(-mid,Math.ceil(c.x-c.hx-margin));x<=Math.min(mid,c.x+c.hx+margin);x++) blocked[index(x,z)]=1;
    }
  }
  const next=new Int32Array(N*N), queue=new Int32Array(N*N);
  let goal=-1;
  function nearest(p,reachable=false){
    const x=Math.max(-107,Math.min(107,Math.round(p.x))),z=Math.max(-107,Math.min(107,Math.round(p.z)));
    const i=index(x,z);
    if(!blocked[i]&&(!reachable||next[i]>=0))return i;
    let d=Infinity, best=-1;
    for(let j=0;j<blocked.length;j++){
      if(blocked[j]||(reachable&&next[j]<0))continue;
      const q=point(j);if(Math.max(Math.abs(q.x),Math.abs(q.z))>107)continue;
      const r=distance(q,p);if(r<d){best=j;d=r;}
    }
    return best;
  }
  return (start,end)=>{
    const target=nearest(end);
    if(target<0)return [];
    if(target!==goal){
      goal=target;next.fill(-1);next[goal]=goal;queue[0]=goal;
      let count=1;
      for(let k=0;k<count;k++){
        const i=queue[k];
        for(const j of [i+1,i-1,i+N,i-N]){
          if(j<0||j>=N*N||blocked[j]||next[j]>=0)continue;
          const q=point(j);if(Math.max(Math.abs(q.x),Math.abs(q.z))>107)continue;
          next[j]=i;queue[count++]=j;
        }
      }
    }
    let i=nearest(start,true), previous=0;
    if(i<0||distance(point(i),start)>4)return [];
    const path=[start];
    while(i>=0&&i!==goal){
      const delta=next[i]-i;
      if(previous!==delta)path.push(point(i));
      previous=delta;i=next[i];
    }
    path.push(point(goal));return path;
  };
}

export function guidance(h,player,car,cars,room,doors,touch){
  const s=h.stage();if(!s)return null;
  const door=doors.find(d=>d.file===s.room);
  const use=touch?'Use / Car':'E';
  if(room){
    const task=room.door===door;
    return {target:room.spawn, action:task?s.action:'Exit '+room.door.name,key:task?(touch?'Task':'R'):(touch?'Exit':'E'),inside:true};
  }
  if(door){return {target:door,action:car?'Park and exit':'Enter '+door.name,key:touch&&!car?'Enter':use};}
  if(s.kind==='getaway'&&!car){
    const target=cars.reduce((best,c)=>!best||distance(c,player)<distance(best,player)?c:best,null);
    return {target:target||s,action:target?'Get in the marked car':'Find a stopped car',key:use};
  }
  if(s.kind==='handover'&&h.heat>=45)return {target:s,action:'Wait for heat below 45',key:'Heat '+Math.ceil(h.heat)};
  return {target:s,action:s.kind==='getaway'?'Stop in the gold ring':s.action,key:use};
}
