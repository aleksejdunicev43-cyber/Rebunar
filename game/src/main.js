import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/controls/OrbitControls.js';

const viewport = document.querySelector('#viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x17232b);
scene.fog = new THREE.Fog(0x17232b, 850, 1900);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 5000);
camera.position.set(560, 560, 700);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 130;
controls.maxDistance = 1450;
controls.target.set(0, 25, 0);

scene.add(new THREE.HemisphereLight(0xdcecff, 0x536447, 2.0));
const sun = new THREE.DirectionalLight(0xfff1d5, 2.0);
sun.position.set(-350, 700, 250);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

const R = 300;
const SQRT3 = Math.sqrt(3);
const hexVertices = Array.from({length:6}, (_,i) => new THREE.Vector2(
  R * Math.cos(i * Math.PI / 3),
  R * Math.sin(i * Math.PI / 3)
));

function hexPoint(ring, side, t, segments) {
  const a = hexVertices[side], b = hexVertices[(side+1)%6];
  const edge = new THREE.Vector2().lerpVectors(a,b,t);
  return edge.multiplyScalar(ring / segments);
}

// River centreline: crosses the region diagonally through a shallow valley.
const riverCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-330,0,-175),
  new THREE.Vector3(-220,0,-135),
  new THREE.Vector3(-100,0,-75),
  new THREE.Vector3(10,0,-12),
  new THREE.Vector3(125,0,55),
  new THREE.Vector3(235,0,125),
  new THREE.Vector3(330,0,165)
]);

function riverDistance(x,z) {
  let best = Infinity;
  const pts = riverCurve.getPoints(180);
  for (const p of pts) best = Math.min(best, Math.hypot(x-p.x,z-p.z));
  return best;
}
function terrainHeight(x,z) {
  const hill = 54 * Math.exp(-(((x+65)**2)/(2*118**2) + ((z-30)**2)/(2*100**2)));
  const shoulder = 17 * Math.exp(-(((x-115)**2)/(2*155**2) + ((z+100)**2)/(2*115**2)));
  const valley = 23 * Math.exp(-(riverDistance(x,z)**2)/(2*24**2));
  const rolling = 5*Math.sin(x*0.018)*Math.cos(z*0.015) + 3*Math.sin((x+z)*0.032);
  return Math.max(1, 13 + hill + shoulder + rolling - valley);
}

// Continuous terrain mesh sampled in concentric hexagonal rings.
const rings = 34, segments = 34;
const positions = [], colors = [], indices = [];
const centerY = terrainHeight(0,0);
positions.push(0,centerY,0);
colors.push(0.39,0.52,0.29);
const ringCount = rings * 6 * segments;
for (let ring=1; ring<=rings; ring++) {
  for (let side=0; side<6; side++) {
    for (let j=0; j<segments; j++) {
      const p = hexPoint(ring,side,j/segments,rings);
      const y = terrainHeight(p.x,p.y);
      positions.push(p.x,y,p.y);
      const tint = THREE.MathUtils.clamp((y-8)/65,0,1);
      colors.push(0.32 + tint*0.12, 0.43 + tint*0.13, 0.25 + tint*0.08);
    }
  }
}
const perRing = 6*segments;
for(let j=0;j<perRing;j++) indices.push(0,1+j,1+(j+1)%perRing);
for(let ring=1;ring<rings;ring++){
  const inner=1+(ring-1)*perRing, outer=1+ring*perRing;
  for(let j=0;j<perRing;j++){
    const a=inner+j,b=inner+(j+1)%perRing,c=outer+j,d=outer+(j+1)%perRing;
    indices.push(a,c,b,b,c,d);
  }
}
const terrainGeo = new THREE.BufferGeometry();
terrainGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
terrainGeo.setIndex(indices); terrainGeo.computeVertexNormals();
const terrain = new THREE.Mesh(terrainGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
terrain.receiveShadow=true; terrain.castShadow=true; scene.add(terrain);

// Thin hex outline: a logical boundary only, not a wall.
const boundaryPts = hexVertices.map(p=>new THREE.Vector3(p.x, terrainHeight(p.x,p.y)+1.2, p.y));
boundaryPts.push(boundaryPts[0].clone());
const boundary = new THREE.Line(new THREE.BufferGeometry().setFromPoints(boundaryPts),new THREE.LineBasicMaterial({color:0xe4c56a}));
scene.add(boundary);

// Six neighboring regions are deliberately only faint outlines at this stage.
const neighbors = new THREE.Group();
for(let d=0;d<6;d++){
  const angle=d*Math.PI/3;
  const cx=SQRT3*R*Math.cos(angle), cz=SQRT3*R*Math.sin(angle);
  const pts=hexVertices.map(p=>new THREE.Vector3(cx+p.x,2,cz+p.y)); pts.push(pts[0].clone());
  neighbors.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0x7d9aab,transparent:true,opacity:.5})));
}
scene.add(neighbors);

// River ribbon follows the terrain valley and visibly exits both sides of the hex.
const riverPts = riverCurve.getPoints(160).map(p=>new THREE.Vector3(p.x,terrainHeight(p.x,p.z)+1.0,p.z));
const river = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(riverPts),180,7.5,8,false),new THREE.MeshStandardMaterial({color:0x286f91,roughness:.24,metalness:.05}));
river.castShadow=false; scene.add(river);

// Spawn area sits on the raised hill, with markers spread over a broad buildable plateau.
const spawnCenter = new THREE.Vector3(-65,terrainHeight(-65,30)+2,30);
const spawnRing = new THREE.Mesh(new THREE.RingGeometry(42,44,64),new THREE.MeshBasicMaterial({color:0xf2bd42,side:THREE.DoubleSide}));
spawnRing.rotation.x=-Math.PI/2; spawnRing.position.set(spawnCenter.x,spawnCenter.y,spawnCenter.z); scene.add(spawnRing);
const spawnGroup = new THREE.Group();
const spawnPoints = [[-92,8],[-70,-2],[-45,12],[-105,38],[-75,54],[-38,42],[-12,20],[-52,-35],[-100,-22],[-20,-18],[-125,4],[-5,55]];
for(const [x,z] of spawnPoints){
  const y=terrainHeight(x,z)+3;
  const marker=new THREE.Mesh(new THREE.SphereGeometry(2.8,10,8),new THREE.MeshBasicMaterial({color:0xffd45c}));
  marker.position.set(x,y,z); spawnGroup.add(marker);
}
scene.add(spawnGroup);

// A simple dark cave mouth embedded in the eastern slope.
const caveGroup = new THREE.Group();
const caveX=88, caveZ=48, caveY=terrainHeight(caveX,caveZ)+1;
const mouth=new THREE.Mesh(new THREE.CircleGeometry(10,24),new THREE.MeshBasicMaterial({color:0x111719,side:THREE.DoubleSide}));
mouth.position.set(caveX,caveY+1,caveZ); mouth.rotation.x=-Math.PI/2; caveGroup.add(mouth);
const rim=new THREE.Mesh(new THREE.TorusGeometry(10,1.8,8,28),new THREE.MeshStandardMaterial({color:0x696b5b,roughness:1}));
rim.position.set(caveX,caveY+1,caveZ); rim.rotation.x=-Math.PI/2; caveGroup.add(rim);
scene.add(caveGroup);

// Sparse tree clusters; no buildings, roads or prebuilt village.
const treeGroup = new THREE.Group();
function addTree(x,z,scale=1){
  const y=terrainHeight(x,z);
  if(riverDistance(x,z)<22 || Math.hypot(x-spawnCenter.x,z-spawnCenter.z)<66) return;
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.8*scale,1.2*scale,7*scale,5),new THREE.MeshStandardMaterial({color:0x66503a}));
  trunk.position.set(x,y+3.5*scale,z); trunk.castShadow=true; treeGroup.add(trunk);
  const crown=new THREE.Mesh(new THREE.ConeGeometry(5.5*scale,15*scale,7),new THREE.MeshStandardMaterial({color:0x315b38,roughness:1}));
  crown.position.set(x,y+12*scale,z); crown.castShadow=true; treeGroup.add(crown);
}
for(let i=0;i<115;i++){
  const a=i*2.399963, r=90+((i*37)%175);
  const x=Math.cos(a)*r-15, z=Math.sin(a)*r+5;
  addTree(x,z,.65+((i*13)%45)/100);
}
scene.add(treeGroup);

// Neutral ground outside the active tile gives the impression of a larger continuous map.
const outer = new THREE.Mesh(new THREE.CircleGeometry(1150,96),new THREE.MeshStandardMaterial({color:0x506e43,roughness:1}));
outer.rotation.x=-Math.PI/2; outer.position.y=-1; scene.add(outer);

function setViewTop(){ camera.position.set(0,900,0.01); controls.target.set(0,15,0); controls.update(); }
function setViewOverview(){ camera.position.set(560,560,700); controls.target.set(0,25,0); controls.update(); }
document.querySelector('#overview').addEventListener('click',setViewOverview);
document.querySelector('#top').addEventListener('click',setViewTop);
document.querySelector('#reset').addEventListener('click',setViewOverview);
document.querySelector('#hex').addEventListener('change',e=>{boundary.visible=e.target.checked;neighbors.visible=e.target.checked;});
document.querySelector('#spawns').addEventListener('change',e=>{spawnGroup.visible=e.target.checked;spawnRing.visible=e.target.checked;});
document.querySelector('#cave').addEventListener('change',e=>caveGroup.visible=e.target.checked);
document.querySelector('#trees').addEventListener('change',e=>treeGroup.visible=e.target.checked);

addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);}
animate();
document.querySelector('#loading').classList.add('hidden');
