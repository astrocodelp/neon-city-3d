// Short-lived pulse-fire tracers and impact sparks. Pooled meshes/lines so combat never allocates
// during a firefight and the same effect works for foot officers and helicopters.
export function createPoliceFx({ scene, THREE, tracers = 18, sparks = 12 } = {}) {
  const shots = [];
  const sparksList = [];
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const sparkGeo = new THREE.SphereGeometry(0.09, 6, 4);
  function init() {
    if (shots.length || sparksList.length) return;
    for (let i = 0; i < tracers; i++) {
      const mat = new THREE.LineBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0, depthWrite: false });
      const line = new THREE.Line(lineGeo.clone(), mat);
      line.visible = false; line.frustumCulled = false; line.name = 'police_tracer';
      scene.add(line);
      shots.push({ line, mat, life: 0, ttl: 0.14 });
    }
    for (let i = 0; i < sparks; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false; mesh.name = 'police_impact';
      scene.add(mesh);
      sparksList.push({ mesh, mat, life: 0, ttl: 0.22 });
    }
  }
  function next(pool) {
    let best = pool[0];
    for (const item of pool) if (item.life < best.life) best = item;
    return best;
  }
  function spawn(from, to, { color = 0xffe6a0, hit = false } = {}) {
    if (!from || !to) return;
    if (!shots.length) init();
    if (!shots.length) return;
    const shot = next(shots);
    const pos = shot.line.geometry.getAttribute('position');
    pos.setXYZ(0, from.x, from.y ?? 1.3, from.z);
    pos.setXYZ(1, to.x, to.y ?? 1.3, to.z);
    pos.needsUpdate = true;
    shot.mat.color.setHex(color);
    shot.mat.opacity = 0.95;
    shot.life = shot.ttl;
    shot.line.visible = true;
    if (hit) impact(to);
  }
  function impact(at) {
    if (!at) return;
    if (!sparksList.length) init();
    if (!sparksList.length) return;
    const spark = next(sparksList);
    spark.mesh.position.set(at.x, at.y ?? 1.3, at.z);
    spark.mat.opacity = 1;
    spark.life = spark.ttl;
    spark.mesh.visible = true;
  }
  function update(dt) {
    for (const shot of shots) {
      if (shot.life <= 0) continue;
      shot.life = Math.max(0, shot.life - dt);
      shot.mat.opacity = 0.95 * (shot.life / shot.ttl);
      if (shot.life === 0) shot.line.visible = false;
    }
    for (const spark of sparksList) {
      if (spark.life <= 0) continue;
      spark.life = Math.max(0, spark.life - dt);
      const f = spark.life / spark.ttl;
      spark.mat.opacity = f;
      spark.mesh.scale.setScalar(0.5 + (1 - f) * 2.2);
      if (spark.life === 0) spark.mesh.visible = false;
    }
  }
  function clear() {
    for (const shot of shots) { shot.life = 0; shot.line.visible = false; }
    for (const spark of sparksList) { spark.life = 0; spark.mesh.visible = false; }
  }
  return { init, spawn, impact, update, clear, get activeShots() { return shots.filter(s => s.life > 0).length; } };
}
