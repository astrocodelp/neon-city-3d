// One roll per incident, not one roll per nearby patrol per frame.
export function witnessed(point, traffic, responders, blocked, random = Math.random) {
  const near = car => Math.hypot(point.x-car.x, point.z-car.z) <= 32 && !blocked(car, point);
  return (traffic.some(c => c.model === 'Cop' && near(c)) || responders.some(near)) && random() < .75;
}

export function segmentBlocked(a,b,grid,pad=0) {
  const n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/.25);
  for(let i=1;i<=n;i++) {
    const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n;
    if(grid.near(x,z).some(c=>Math.abs(x-c.x)<c.hx+pad && Math.abs(z-c.z)<c.hz+pad)) return true;
  }
  return false;
}
