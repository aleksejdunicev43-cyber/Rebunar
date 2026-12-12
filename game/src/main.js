import * as THREE from 'three';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/controls/OrbitControls.js';

const viewport = document.querySelector('#viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x17232b);
scene.fog = new THREE.Fog(0x17232b, 1250, 2700);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 5000);
camera.position.set(560, 560, 700);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI - 0.015;
controls.minPolarAngle = 0.015;
controls.minDistance = 8;
controls.maxDistance = 2400;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.touches.ONE = THREE.TOUCH.ROTATE;
controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
controls.target.set(0, 25, 0);

scene.add(new THREE.HemisphereLight(0xdcecff, 0x536447, 2.0));
const sun = new THREE.DirectionalLight(0xfff1d5, 2.0);
sun.position.set(-350, 700, 250);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

const R = 380; // Half-width: a wider 760 x 760 metre region.
// Natural river corridor: a broad meander follows the lowest part of the valley.
const riverCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-330,8.2,-205),
  new THREE.Vector3(-255,7.4,-165),
  new THREE.Vector3(-205,6.8,-92),
  new THREE.Vector3(-125,6.1,-58),
  new THREE.Vector3(-62,5.5,-92),
  new THREE.Vector3(8,4.9,-72),
  new THREE.Vector3(72,4.2,-12),
  new THREE.Vector3(135,3.7,24),
  new THREE.Vector3(172,3.2,95),
  new THREE.Vector3(245,2.7,142),
  new THREE.Vector3(330,2.2,195)
],false,'catmullrom',0.42);
const riverSamples = riverCurve.getPoints(240);
function riverDistance(x,z) {
  let best=Infinity;
  for(const p of riverSamples) best=Math.min(best,Math.hypot(x-p.x,z-p.z));
  return best;
}
function gauss(x,z,cx,cz,sx,sz){return Math.exp(-(((x-cx)**2)/(2*sx*sx)+((z-cz)**2)/(2*sz*sz)));}
function terrainHeight(x,z) {
  // Mountainous region: several connected massifs surround a broad central valley.
  const centralHighland = 31*gauss(x,z,8,-112,128,112);

  const westernMassif =
    92*gauss(x,z,-270,-32,78,132) +
    43*gauss(x,z,-220,112,62,88);
  const northernRange =
    88*gauss(x,z,-78,-278,116,72) +
    66*gauss(x,z,92,-270,82,92);
  const easternMassif =
    112*gauss(x,z,274,58,78,132) +
    52*gauss(x,z,218,-132,78,100);
  const southernRange =
    76*gauss(x,z,-92,282,132,72) +
    48*gauss(x,z,132,268,92,76);

  // Secondary ridges create connected mountain shoulders instead of isolated bumps.
  const ridgeLines =
    22*gauss(x,z,-330,65,38,190) +
    19*gauss(x,z,330,-40,42,190) +
    17*gauss(x,z,12,-340,210,34) +
    16*gauss(x,z,-20,340,220,32);

  // A wider, deeper valley remains open between the mountain groups.
  const riverCut = 28*Math.exp(-(riverDistance(x,z)**2)/(2*48*48));
  const tributaryCut = 10*Math.exp(-((x+145)**2+(z+116)**2)/(2*34*34));
  const basin = 8*gauss(x,z,15,12,175,145);

  const broadUndulations =
    2.4*Math.sin(x*.012)*Math.cos(z*.014) +
    1.6*Math.sin((x+z)*.019) +
    1.1*Math.cos((x-2*z)*.016);
  const fineNaturalVariation =
    .55*Math.sin(x*.052+z*.023)*Math.cos(z*.047);

  const variation = broadUndulations+fineNaturalVariation;
  const edgeDistance = Math.max(Math.abs(x),Math.abs(z));
  const edgeBlend = THREE.MathUtils.smoothstep(edgeDistance,335,380);
  const mountainMass = centralHighland+westernMassif+northernRange+
    easternMassif+southernRange+ridgeLines;
  const elevation = 9+mountainMass-riverCut-tributaryCut-basin+variation;
  const naturalEdge = 3+mountainMass*.12;
  return Math.max(1.2,THREE.MathUtils.lerp(elevation,naturalEdge,edgeBlend));
}
// Set the river surface to the actual valley floor, with a gentle downstream fall.
riverCurve.points.forEach((p,i)=>{
  p.y=terrainHeight(p.x,p.z)+.72-(i/(riverCurve.points.length-1))*.85;
});

// Rebuilt terrain surface: a fresh, regular square height grid.
// Each cell is split into two triangles; the surface itself remains continuous.
const GRID_CELLS = 200;
const GRID_SIZE = R * 2;
const GRID_STEP = GRID_SIZE / GRID_CELLS;
const GRID_POINTS = GRID_CELLS + 1;
const positions = [], colors = [], indices = [];
for(let iz=0;iz<GRID_POINTS;iz++){
  const z=-R+iz*GRID_STEP;
  for(let ix=0;ix<GRID_POINTS;ix++){
    const x=-R+ix*GRID_STEP;
    const y=terrainHeight(x,z);
    positions.push(x,y,z);
    const tint=THREE.MathUtils.clamp((y-8)/65,0,1);
    colors.push(0.32+tint*.12,0.43+tint*.13,0.25+tint*.08);
  }
}
for(let iz=0;iz<GRID_CELLS;iz++){
  for(let ix=0;ix<GRID_CELLS;ix++){
    const a=iz*GRID_POINTS+ix;
    const b=a+1;
    const c=a+GRID_POINTS;
    const d=c+1;
    // Consistent upward-facing triangles on every square cell.
    indices.push(a,c,b,b,c,d);
  }
}
const terrainGeo=new THREE.BufferGeometry();
terrainGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
terrainGeo.setIndex(indices);terrainGeo.computeVertexNormals();
const terrain=new THREE.Mesh(terrainGeo,new THREE.MeshBasicMaterial({color:0xc2cbd0,wireframe:true,side:THREE.DoubleSide}));
terrain.receiveShadow=true;terrain.castShadow=true;scene.add(terrain);
// Broad, gently winding water ribbon with a shallow transparent shoreline.
function makeWaterRibbon(curve,width,segments,material){
  const verts=[],uvs=[],indices=[];
  const pts=curve.getPoints(segments);
  for(let i=0;i<pts.length;i++){
    const p=pts[i],before=pts[Math.max(0,i-1)],after=pts[Math.min(pts.length-1,i+1)];
    const dx=after.x-before.x,dz=after.z-before.z,len=Math.hypot(dx,dz)||1;
    const nx=-dz/len,nz=dx/len;
    const bank=width*(.82+.18*Math.sin(i*.31));
    verts.push(p.x+nx*bank,p.y,p.z+nz*bank,p.x-nx*bank,p.y,p.z-nz*bank);
    uvs.push(0,i/segments,1,i/segments);
    if(i<pts.length-1){const a=i*2,b=a+1,c=a+2,d=a+3;indices.push(a,b,c,b,d,c);}
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  return new THREE.Mesh(geo,material);
}
const waterMat=new THREE.MeshStandardMaterial({color:0x398fb0,roughness:.2,metalness:.08,side:THREE.DoubleSide});
const river=makeWaterRibbon(riverCurve,8.5,220,waterMat);
scene.add(river);

// A narrow tributary descends from the northern hillside and joins the river in a small cascade.
const fallTop=new THREE.Vector3(-145,terrainHeight(-145,-116)+.9,-116);
const fallBottom=new THREE.Vector3(-112,terrainHeight(-112,-78)+.65,-78);
const fallCurve=new THREE.CatmullRomCurve3([
  new THREE.Vector3(-170,fallTop.y+5,-142),fallTop,
  new THREE.Vector3(-136,fallTop.y-1,-101),fallBottom
]);
const tributary=makeWaterRibbon(fallCurve,2.6,54,new THREE.MeshStandardMaterial({color:0x4ba5c1,roughness:.18,metalness:.05,side:THREE.DoubleSide}));
scene.add(tributary);
// Vertical sheet at the lip: a real drop rather than a blue tube.
const fallDir=new THREE.Vector3(fallBottom.x-fallTop.x,0,fallBottom.z-fallTop.z).normalize();
const fallSide=new THREE.Vector3(-fallDir.z,0,fallDir.x);
const fallGeo=new THREE.BufferGeometry();
const fallW=5.2, fallH=7.5;
fallGeo.setAttribute('position',new THREE.Float32BufferAttribute([
  fallTop.x-fallSide.x*fallW/2,fallTop.y,fallTop.z-fallSide.z*fallW/2,
  fallTop.x+fallSide.x*fallW/2,fallTop.y,fallTop.z+fallSide.z*fallW/2,
  fallBottom.x+fallSide.x*fallW/2,fallBottom.y,fallBottom.z+fallSide.z*fallW/2,
  fallBottom.x-fallSide.x*fallW/2,fallBottom.y,fallBottom.z-fallSide.z*fallW/2
],3));
fallGeo.setIndex([0,1,2,0,2,3]);fallGeo.computeVertexNormals();
const waterfall=new THREE.Mesh(fallGeo,new THREE.MeshStandardMaterial({color:0x75c9dc,transparent:true,opacity:.82,roughness:.16,side:THREE.DoubleSide}));
scene.add(waterfall);
const plungePool=new THREE.Mesh(new THREE.CircleGeometry(7.5,32),new THREE.MeshStandardMaterial({color:0x347f9b,roughness:.22,transparent:true,opacity:.9,side:THREE.DoubleSide}));
plungePool.rotation.x=-Math.PI/2;plungePool.position.set(fallBottom.x,fallBottom.y+.15,fallBottom.z);scene.add(plungePool);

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

// Dense low-poly grass: enough individual clumps to read clearly from player height.
const grassGeo=new THREE.BufferGeometry();
const grassVerts=[],grassFaces=[];
for(let blade=0;blade<4;blade++){
  const a=blade*Math.PI/4 + (blade%2)*.18;
  const dx=Math.cos(a),dz=Math.sin(a),px=-dz,pz=dx;
  const base=grassVerts.length/3;
  const h=.72+(blade%3)*.13,w=.105;
  // A tapered blade with a slight lean, rooted just above the terrain.
  grassVerts.push(-px*w,0,-pz*w, px*w,0,pz*w, dx*.19,h,dz*.19);
  grassFaces.push(base,base+1,base+2,base+2,base+1,base);
}
grassGeo.setAttribute('position',new THREE.Float32BufferAttribute(grassVerts,3));
grassGeo.setIndex(grassFaces);grassGeo.computeVertexNormals();
const grassMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,side:THREE.DoubleSide});
const grass=new THREE.InstancedMesh(grassGeo,grassMat,16000);
grass.instanceMatrix.setUsage(THREE.StaticDrawUsage);
const grassDummy=new THREE.Object3D();
let grassCount=0;
let seed=731;
function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
while(grassCount<16000){
  const x=(rand()*2-1)*R*.91,z=(rand()*2-1)*R*.91;
  if(Math.hypot(x,z)>R*.91 || riverDistance(x,z)<14)continue;
  // Keep the main building clearings open, but leave natural grass around their edges.
  if(Math.hypot(x+40,z-115)<70 || Math.hypot(x-150,z-15)<60 || Math.hypot(x+190,z+10)<46)continue;
  const y=terrainHeight(x,z);
  grassDummy.position.set(x,y+.035,z);
  grassDummy.rotation.set(0,rand()*Math.PI*2,0);
  const scale=.8+rand()*.75;
  grassDummy.scale.set(scale,scale,scale);
  grassDummy.updateMatrix();
  grass.setMatrixAt(grassCount,grassDummy.matrix);
  // Several natural green tones prevent a repeated carpet pattern.
  const shade=.78+rand()*.42;
  grass.setColorAt(grassCount,new THREE.Color().setRGB(.34*shade,.59*shade,.24*shade));
  grassCount++;
}
grass.count=grassCount;
grass.instanceMatrix.needsUpdate=true;
if(grass.instanceColor)grass.instanceColor.needsUpdate=true;
grass.castShadow=false;grass.receiveShadow=true;scene.add(grass);

// Varied forest edges leave the broad valley floor open for future construction.
const treeGroup = new THREE.Group();
function addTree(x,z,scale=1){
  const y=terrainHeight(x,z);
  if(riverDistance(x,z)<19 || (Math.hypot(x+40,z-115)<76) || (Math.hypot(x-150,z-15)<65) || (Math.hypot(x+190,z+10)<48)) return;
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.28*scale,.42*scale,2.7*scale,6),new THREE.MeshStandardMaterial({color:0x69513a}));
  trunk.position.set(x,y+1.35*scale,z);trunk.castShadow=true;treeGroup.add(trunk);
  const crownMat=new THREE.MeshStandardMaterial({color:[0x315e3d,0x3c7044,0x527b48][Math.floor((x*x+z*z)%3)],roughness:1});
  const crown=new THREE.Mesh(new THREE.ConeGeometry(1.65*scale,5.8*scale,7),crownMat);
  crown.position.set(x,y+4.1*scale,z);crown.castShadow=true;treeGroup.add(crown);
}
for(let i=0;i<190;i++){
  const a=i*2.399963,r=105+((i*47)%180);
  const x=Math.cos(a)*r-5,z=Math.sin(a)*r+8;
  addTree(x,z,.72+((i*17)%55)/100);
}
scene.add(treeGroup);

// Natural boulders: irregular low-poly silhouettes, varied orientation and scale.
const rockGroup=new THREE.Group();
const rockMat=new THREE.MeshStandardMaterial({color:0x77796c,roughness:1,flatShading:true});
for(let i=0;i<48;i++){
  const a=i*2.399963,r=75+((i*29)%205);
  const x=Math.cos(a)*r+15,z=Math.sin(a)*r-5;
  if(riverDistance(x,z)<17 || (Math.hypot(x+40,z-115)<85) || (Math.hypot(x-150,z-15)<72))continue;
  const y=terrainHeight(x,z);
  const geo=new THREE.IcosahedronGeometry(2.2+((i*7)%13)*.38,0);
  const rock=new THREE.Mesh(geo,rockMat);
  rock.scale.set(.85+((i*3)%7)*.12,.55+((i*5)%5)*.12,.8+((i*11)%6)*.13);
  rock.rotation.set((i%5)*.17,(i*1.7)%6.28,(i%7)*.11);
  rock.position.set(x,y+rock.scale.y*1.8,z);rock.castShadow=true;rock.receiveShadow=true;rockGroup.add(rock);
}
scene.add(rockGroup);

// Neutral ground outside the active tile gives the impression of a larger continuous map.
const outer = new THREE.Mesh(new THREE.CircleGeometry(1150,96),new THREE.MeshStandardMaterial({color:0x506e43,roughness:1}));
outer.rotation.x=-Math.PI/2; outer.position.y=-1; scene.add(outer);


// Simple block character. It remains visible in map modes and is hidden in first person.
const player = new THREE.Group();
const skinMat = new THREE.MeshStandardMaterial({color:0xd9ad83,roughness:.9});
const shirtMat = new THREE.MeshStandardMaterial({color:0x477b9a,roughness:.95});
const pantsMat = new THREE.MeshStandardMaterial({color:0x303d55,roughness:.95});
const bootMat = new THREE.MeshStandardMaterial({color:0x292a28,roughness:1});
function block(w,h,d,mat,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;player.add(m);return m;}
// Human-scale proportions: total height about 1.8 world units (metres).
block(.46,.58,.27,shirtMat,0,1.12,0);       // torso
block(.38,.40,.38,skinMat,0,1.62,0);        // head
block(.19,.62,.22,shirtMat,-.34,1.10,0);    // left arm
block(.19,.62,.22,shirtMat,.34,1.10,0);     // right arm
block(.22,.66,.25,pantsMat,-.13,.43,0);     // legs
block(.22,.66,.25,pantsMat,.13,.43,0);
block(.24,.14,.34,bootMat,-.13,.09,-.045);
block(.24,.14,.34,bootMat,.13,.09,-.045);

player.position.set(-65,terrainHeight(-65,30),30);
scene.add(player);

// First world collectible: a small glowing crystal placed beside the starting path.
const pickupCrystal=new THREE.Group();
const pickupCrystalX=-58,pickupCrystalZ=10;
pickupCrystal.position.set(pickupCrystalX,terrainHeight(pickupCrystalX,pickupCrystalZ),pickupCrystalZ);
const pickupCore=new THREE.Mesh(
  new THREE.OctahedronGeometry(.62,0),
  new THREE.MeshStandardMaterial({color:0x69d8f0,emissive:0x1686a8,emissiveIntensity:1.35,metalness:.28,roughness:.22})
);
pickupCore.position.y=1.05;pickupCore.rotation.set(.18,.35,.12);pickupCore.castShadow=true;pickupCrystal.add(pickupCore);
const pickupHalo=new THREE.Mesh(
  new THREE.TorusGeometry(.92,.045,8,36),
  new THREE.MeshBasicMaterial({color:0x8beaff,transparent:true,opacity:.8})
);
pickupHalo.rotation.x=Math.PI/2;pickupHalo.position.y=.12;pickupCrystal.add(pickupHalo);
const pickupLight=new THREE.PointLight(0x54d9ff,1.4,8);pickupLight.position.y=1.35;pickupCrystal.add(pickupLight);
scene.add(pickupCrystal);

// Two more discoveries for the first region. They are placed as small landmarks,
// not as harvestable terrain resources.
function makePickupRelic(x,z,kind){
  const group=new THREE.Group();
  group.position.set(x,terrainHeight(x,z),z);
  if(kind==='seal'){
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.68,.78,.16,8),new THREE.MeshStandardMaterial({color:0x9a7842,metalness:.72,roughness:.32}));
    base.position.y=.24;group.add(base);
    const rune=new THREE.Mesh(new THREE.TorusGeometry(.43,.075,8,6),new THREE.MeshStandardMaterial({color:0xdec47a,emissive:0x60451a,emissiveIntensity:.4,metalness:.7,roughness:.3}));
    rune.position.y=.36;rune.rotation.x=Math.PI/2;group.add(rune);
    const glow=new THREE.PointLight(0xd6aa55,.7,5);glow.position.y=.8;group.add(glow);
  }else{
    const shard=new THREE.Mesh(new THREE.TetrahedronGeometry(.72,0),new THREE.MeshStandardMaterial({color:0xd9a6ff,emissive:0x7540a5,emissiveIntensity:.85,metalness:.65,roughness:.24}));
    shard.position.y=.78;shard.rotation.set(.3,.6,.2);group.add(shard);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.9,.035,6,32),new THREE.MeshBasicMaterial({color:0xc58cff,transparent:true,opacity:.72}));
    ring.position.y=.16;ring.rotation.x=Math.PI/2;group.add(ring);
    const glow=new THREE.PointLight(0xb875ff,.9,6);glow.position.y=1;group.add(glow);
  }
  scene.add(group);return group;
}
const pickupSeal=makePickupRelic(-91,46,'seal');
const pickupStarMetal=makePickupRelic(-31,68,'star');

const markerShape = new THREE.Shape();
markerShape.moveTo(0, 11); markerShape.lineTo(-6, -7); markerShape.lineTo(0, -3); markerShape.lineTo(6, -7); markerShape.closePath();
const markerGeo = new THREE.ShapeGeometry(markerShape);
markerGeo.rotateX(-Math.PI/2);
const mapMarker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({color:0xffdf55, side:THREE.DoubleSide, depthTest:false}));
mapMarker.renderOrder=20; mapMarker.visible=false; scene.add(mapMarker);
 
// Lightweight 2D minimap: no second WebGL renderer, so it stays inexpensive on phones.
const minimapCanvas=document.querySelector('#minimap-canvas');
const minimapCtx=minimapCanvas.getContext('2d');
let minimapLastDraw=0;
function drawMinimap(now){
  if(!minimapCtx || !firstPerson || mapMode)return;
  if(now-minimapLastDraw<90)return;
  minimapLastDraw=now;
  const ctx=minimapCtx, size=minimapCanvas.width, center=size/2, radius=size*.46;
  const range=155, scale=radius/range;
  ctx.clearRect(0,0,size,size);
  ctx.save();
  ctx.beginPath();ctx.arc(center,center,radius,0,Math.PI*2);ctx.clip();
  ctx.fillStyle='#243a32';ctx.fillRect(0,0,size,size);
  // Height-colored terrain cells around the player.
  const cell=10;
  for(let px=0;px<size;px+=cell){
    for(let py=0;py<size;py+=cell){
      const wx=player.position.x+(px+cell/2-center)/scale;
      const wz=player.position.z+(py+cell/2-center)/scale;
      const h=terrainHeight(wx,wz);
      const t=THREE.MathUtils.clamp((h-5)/65,0,1);
      const g=Math.round(72+t*48);
      ctx.fillStyle=`rgb(${Math.round(42+t*22)},${g},${Math.round(38+t*8)})`;
      ctx.fillRect(px,py,cell+1,cell+1);
    }
  }
  // River line in the same local coordinate system.
  ctx.beginPath();
  riverSamples.forEach((p,i)=>{
    const x=center+(p.x-player.position.x)*scale;
    const y=center+(p.z-player.position.z)*scale;
    if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  });
  ctx.strokeStyle='#4aa5c5';ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
  ctx.strokeStyle='rgba(180,230,245,.5)';ctx.lineWidth=1.5;ctx.stroke();
  // Nearby trees, sampled from the existing tree geometry.
  ctx.fillStyle='#173e2b';
  for(let i=0;i<treeGroup.children.length;i+=2){
    const t=treeGroup.children[i];
    const x=center+(t.position.x-player.position.x)*scale;
    const y=center+(t.position.z-player.position.z)*scale;
    if(Math.hypot(x-center,y-center)<radius-3){
      ctx.beginPath();ctx.arc(x,y,2.1,0,Math.PI*2);ctx.fill();
    }
  }
  // Player arrow always stays in the center and points in the direction of travel/view.
  ctx.save();ctx.translate(center,center);ctx.rotate(-yaw);
  ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(-6,7);ctx.lineTo(0,4);ctx.lineTo(6,7);ctx.closePath();
  ctx.fillStyle='#ffe36a';ctx.strokeStyle='#18221d';ctx.lineWidth=2;ctx.fill();ctx.stroke();ctx.restore();
  // Compass marks.
  ctx.fillStyle='rgba(255,255,255,.82)';ctx.font='bold 10px system-ui';ctx.textAlign='center';
  ctx.fillText('N',center,13);
  ctx.restore();
}


let firstPerson=false, yaw=0, pitch=-0.08;
const keys={forward:false,back:false,left:false,right:false};
const joystick={x:0,y:0,pointerId:null};
let jumpVelocity=0,jumpHeight=0;
let lookPointer=null,lastX=0,lastY=0;
let lastTapTime=0,lastTapX=0,lastTapY=0;
const panel=document.querySelector('.panel');
const touchControls=document.querySelector('#touch-controls');

function enterFirstPerson(){
  firstPerson=true; app.classList.add('first-person'); controls.enabled=false; player.visible=false;
  panel.classList.add('first-person'); touchControls.classList.add('active'); hideFloatingJoystick();
  camera.fov=75; camera.updateProjectionMatrix();
}
function exitFirstPerson(){
  firstPerson=false; app.classList.remove('first-person'); controls.enabled=true; player.visible=true;
  panel.classList.remove('first-person'); touchControls.classList.remove('active'); hideFloatingJoystick(); touchPointers.clear();
  camera.fov=42; camera.updateProjectionMatrix();
  camera.position.set(560,560,700); controls.target.set(0,25,0); controls.update();
}
const keyMap={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
addEventListener('keydown',e=>{if(keyMap[e.code]&&firstPerson){keys[keyMap[e.code]]=true;e.preventDefault();}});
addEventListener('keyup',e=>{if(keyMap[e.code])keys[keyMap[e.code]]=false;});
// Fixed touch controls: the joystick stays in the lower-left; the right side looks around.
const stickBase=document.querySelector('#joystick-base');
const stickKnob=document.querySelector('#joystick-knob');
const touchPointers=new Map();
function showFloatingJoystick(){/* The base is fixed on screen; never move it to the finger. */}
function hideFloatingJoystick(){
  joystick.pointerId=null;joystick.x=0;joystick.y=0;
  stickKnob.style.transform='translate(-50%,-50%)';
}
function updateJoystick(e){
  const rect=stickBase.getBoundingClientRect();
  const dx=e.clientX-(rect.left+rect.width/2),dy=e.clientY-(rect.top+rect.height/2);
  const radius=rect.width*.34,distance=Math.hypot(dx,dy)||1,scale=Math.min(1,radius/distance);
  joystick.x=THREE.MathUtils.clamp(dx/radius,-1,1);
  joystick.y=THREE.MathUtils.clamp(dy/radius,-1,1);
  stickKnob.style.transform=`translate(calc(-50% + ${dx*scale}px),calc(-50% + ${dy*scale}px))`;
}
function startJump(){if(jumpHeight<=0.01)jumpVelocity=6.2;}
renderer.domElement.addEventListener('pointerdown',e=>{
  if(!firstPerson||mapMode||profileOpen)return;
  const stickRect=stickBase.getBoundingClientRect();
  const onStick=e.clientX>=stickRect.left&&e.clientX<=stickRect.right&&e.clientY>=stickRect.top&&e.clientY<=stickRect.bottom;
  if(onStick&&joystick.pointerId===null){
    e.preventDefault();renderer.domElement.setPointerCapture(e.pointerId);
    joystick.pointerId=e.pointerId;
    touchPointers.set(e.pointerId,{kind:'move',startX:e.clientX,startY:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,startTime:performance.now()});
    updateJoystick(e);
  }else if(e.clientX>=innerWidth*.5){
    e.preventDefault();renderer.domElement.setPointerCapture(e.pointerId);
    lookPointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;
    touchPointers.set(e.pointerId,{kind:'look',startX:e.clientX,startY:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,startTime:performance.now()});
  }
});
renderer.domElement.addEventListener('pointermove',e=>{
  const p=touchPointers.get(e.pointerId); if(!firstPerson||!p)return;
  e.preventDefault();
  const dx=e.clientX-p.lastX,dy=e.clientY-p.lastY;
  if(Math.hypot(e.clientX-p.startX,e.clientY-p.startY)>10)p.moved=true;
  p.lastX=e.clientX;p.lastY=e.clientY;
  if(p.kind==='move')updateJoystick(e);
  else{yaw-=dx*.004;pitch-=dy*.003;pitch=THREE.MathUtils.clamp(pitch,-1.25,1.15);}
});
function endTouchPointer(e){
  const p=touchPointers.get(e.pointerId);if(!p)return;touchPointers.delete(e.pointerId);
  if(p.kind==='move'&&joystick.pointerId===e.pointerId)hideFloatingJoystick();
  if(p.kind==='look'){
    lookPointer=null;const duration=performance.now()-p.startTime;
    if(!p.moved&&duration<240){
      const now=performance.now();
      if(now-lastTapTime<330&&Math.hypot(e.clientX-lastTapX,e.clientY-lastTapY)<72){startJump();lastTapTime=0;}
      else{lastTapTime=now;lastTapX=e.clientX;lastTapY=e.clientY;}
    }
  }
}
renderer.domElement.addEventListener('pointerup',endTouchPointer);
renderer.domElement.addEventListener('pointercancel',endTouchPointer);
function updatePlayer(dt){
  if(!firstPerson)return;
  const forward=-joystick.y;
  const strafe=joystick.x;
  const length=Math.hypot(forward,strafe)||1;
  const speed=7.5;
  const fx=-Math.sin(yaw),fz=-Math.cos(yaw);
  const rx=Math.cos(yaw),rz=-Math.sin(yaw);
  const nx=player.position.x+(fx*forward+rx*strafe)/Math.max(1,length)*speed*dt;
  const nz=player.position.z+(fz*forward+rz*strafe)/Math.max(1,length)*speed*dt;
  // Keep the first prototype inside the active hex region.
  if(Math.hypot(nx,nz)<R-8){player.position.x=nx;player.position.z=nz;}
  player.position.y=terrainHeight(player.position.x,player.position.z);
  if(jumpHeight>0 || jumpVelocity>0){
    jumpVelocity-=15*dt;jumpHeight=Math.max(0,jumpHeight+jumpVelocity*dt);
    if(jumpHeight===0)jumpVelocity=0;
  }
  camera.position.set(player.position.x,player.position.y+1.62+jumpHeight,player.position.z);
  mapMarker.position.set(player.position.x,player.position.y+2.2,player.position.z);
  mapMarker.rotation.y=yaw;
  const lookDir=new THREE.Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  camera.lookAt(camera.position.clone().add(lookDir));
}


let mapMode=false;
let savedMapView=null;
const app=document.querySelector('#app');
const savedTouchOne=controls.touches.ONE;
const savedTouchTwo=controls.touches.TWO;
const savedRotate=controls.enableRotate;
function openMapMode(){
  if(mapMode)return;
  savedMapView={
    firstPerson,
    position:camera.position.clone(),
    quaternion:camera.quaternion.clone(),
    up:camera.up.clone(),
    fov:camera.fov,
    target:controls.target.clone(),
    controlsEnabled:controls.enabled,
    enableRotate:controls.enableRotate,
    touchOne:controls.touches.ONE,
    touchTwo:controls.touches.TWO
  };
  mapMode=true;
  firstPerson=false;
  player.visible=true;
  mapMarker.visible=true;
  touchControls.classList.remove('active');
  hideFloatingJoystick(); touchPointers.clear();
  panel.classList.remove('first-person');
  camera.fov=42;
  camera.up.set(0,0,-1);
  controls.target.set(player.position.x,terrainHeight(player.position.x,player.position.z),player.position.z);
  camera.position.set(player.position.x,1050,player.position.z+0.01);
  camera.lookAt(controls.target);
  camera.updateProjectionMatrix();
  // In map mode: one finger pans, two fingers pan and zoom. Rotation is disabled
  // so the map remains north-up and easy to navigate.
  controls.enabled=true;
  controls.enablePan=true;
  controls.enableZoom=true;
  controls.enableRotate=false;
  controls.touches.ONE=THREE.TOUCH.PAN;
  controls.touches.TWO=THREE.TOUCH.DOLLY_PAN;
  controls.update();
  app.classList.add('map-mode');
  document.querySelector('#minimap-button').classList.add('selected');
}
function closeMapMode(){
  if(!mapMode)return;
  mapMode=false;
  mapMarker.visible=false;
  app.classList.remove('map-mode');
  document.querySelector('#minimap-button').classList.remove('selected');
  camera.up.copy(savedMapView.up);
  camera.fov=savedMapView.fov;
  camera.updateProjectionMatrix();
  controls.target.copy(savedMapView.target);
  camera.position.copy(savedMapView.position);
  camera.quaternion.copy(savedMapView.quaternion);
  controls.enableRotate=savedMapView.enableRotate;
  controls.touches.ONE=savedMapView.touchOne;
  controls.touches.TWO=savedMapView.touchTwo;
  firstPerson=false;
  controls.enabled=true;
  player.visible=true;
  if(savedMapView.firstPerson){
    enterFirstPerson();
  }else{
    controls.enabled=savedMapView.controlsEnabled;
    controls.update();
  }
  savedMapView=null;
}
document.querySelector('#minimap-button').addEventListener('click',()=>{if(mapMode)closeMapMode();else openMapMode();});

// Profile and avatar preview share the existing WebGL renderer. This avoids
// creating a second WebGL context on memory-constrained phones.
let profileOpen=false;
let profilePreviousControlsEnabled=true;
const profileScreen=document.querySelector('#profile-screen');
const profileButton=document.querySelector('#profile-button');
const profileBack=document.querySelector('#profile-back');
const profilePhotoButton=document.querySelector('#profile-photo-button');
const profilePhotoInput=document.querySelector('#profile-photo-input');
const profilePhotoImage=document.querySelector('#profile-avatar-image');
const profilePhotoPlaceholder=document.querySelector('#profile-avatar-placeholder');
const profilePhotoPreview=document.querySelector('#profile-photo-preview');
const profilePhotoPreviewPlaceholder=document.querySelector('#profile-photo-preview-placeholder');
const profileRemovePhoto=document.querySelector('#profile-remove-photo');
const profileNameInput=document.querySelector('#profile-name');
const profileSaveStatus=document.querySelector('#profile-save-status');
const avatarStage=document.querySelector('#avatar-stage');
const avatarConfig={
  hairStyle:document.querySelector('#avatar-hair-style'),
  hairColor:document.querySelector('#avatar-hair-color'),
  eyeColor:document.querySelector('#avatar-eye-color'),
  skin:document.querySelector('#avatar-skin'),
  outfit:document.querySelector('#avatar-outfit')
};
const PROFILE_KEY='hex-game-profile-v1';
const profileDefaults={name:'Игрок',photo:'',hairStyle:'short',hairColor:'black',eyeColor:'dark',skin:'light',outfit:'blue'};
let profileData={...profileDefaults};
try{
  const saved=JSON.parse(localStorage.getItem(PROFILE_KEY)||'null');
  if(saved&&typeof saved==='object')profileData={...profileDefaults,...saved};
}catch(_err){}
function saveProfile(){
  try{
    localStorage.setItem(PROFILE_KEY,JSON.stringify(profileData));
    profileSaveStatus.textContent='Сохранено на этом устройстве';
    return true;
  }catch(_err){
    profileSaveStatus.textContent='Не удалось сохранить: возможно, не хватает места';
    return false;
  }
}
function applyProfileUI(){
  profileNameInput.value=profileData.name||'';
  const shownName=document.querySelector('#profile-player-name');if(shownName)shownName.textContent=profileData.name||'Игрок';
  for(const [key,control] of Object.entries(avatarConfig))control.value=profileData[key]||profileDefaults[key];
  if(profileData.photo){
    profilePhotoImage.src=profileData.photo;
    profilePhotoImage.style.display='block';
    profilePhotoPlaceholder.style.display='none';
    profilePhotoPreview.src=profileData.photo;
    profilePhotoPreview.style.display='block';
    profilePhotoPreviewPlaceholder.style.display='none';
  }else{
    profilePhotoImage.removeAttribute('src');
    profilePhotoImage.style.display='none';
    profilePhotoPlaceholder.style.display='block';
    profilePhotoPreview.removeAttribute('src');
    profilePhotoPreview.style.display='none';
    profilePhotoPreviewPlaceholder.style.display='block';
  }
  profileRemovePhoto.disabled=!profileData.photo;
  profileRemovePhoto.style.opacity=profileData.photo?'1':'.45';
}
const avatarScene=new THREE.Scene();
avatarScene.background=null;
avatarScene.add(new THREE.HemisphereLight(0xe4f0e6,0x596354,2.1));
const avatarKey=new THREE.DirectionalLight(0xffe6c8,2.5);
avatarKey.position.set(-3,6,5);avatarKey.castShadow=true;avatarScene.add(avatarKey);
const avatarFill=new THREE.DirectionalLight(0xb4d9ed,1.05);
avatarFill.position.set(4,2,-4);avatarScene.add(avatarFill);
const avatarCamera=new THREE.PerspectiveCamera(34,1,.1,50);
let avatarDistance=4.2,avatarPitch=-.035,avatarDragging=null;
const avatarRoot=new THREE.Group();
avatarScene.add(avatarRoot);
const avatarFloor=new THREE.Mesh(new THREE.CircleGeometry(5,64),new THREE.MeshStandardMaterial({color:0x263a32,roughness:1}));
avatarFloor.rotation.x=-Math.PI/2;avatarFloor.position.y=-.12;avatarFloor.receiveShadow=true;avatarScene.add(avatarFloor);
const avatarPlatform=new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.12,.12,48),new THREE.MeshStandardMaterial({color:0x526b58,roughness:.72,metalness:.08}));
avatarPlatform.position.y=-.055;avatarPlatform.receiveShadow=true;avatarPlatform.castShadow=true;avatarScene.add(avatarPlatform);
const avatarPlatformRing=new THREE.Mesh(new THREE.TorusGeometry(1.07,.018,8,64),new THREE.MeshStandardMaterial({color:0xb5c98d,metalness:.2,roughness:.45}));
avatarPlatformRing.rotation.x=Math.PI/2;avatarPlatformRing.position.y=.012;avatarScene.add(avatarPlatformRing);
function updateAvatarCamera(){
  const targetY=1.02;
  avatarCamera.position.set(0,targetY+Math.sin(avatarPitch)*avatarDistance,-Math.cos(avatarPitch)*avatarDistance);
  avatarCamera.lookAt(0,targetY,0);
}
function makeAvatarMaterial(color,roughness=.88){return new THREE.MeshStandardMaterial({color,roughness});}
function avatarMesh(geometry,material,x,y,z,parent=avatarRoot){
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function buildAvatar(){
  while(avatarRoot.children.length){
    const old=avatarRoot.children[avatarRoot.children.length-1];avatarRoot.remove(old);
    old.traverse(obj=>{if(obj.geometry)obj.geometry.dispose();if(obj.material){for(const m of (Array.isArray(obj.material)?obj.material:[obj.material]))m.dispose();}});
  }
  const skinColors={light:0xe2b995,medium:0xc9926e,tan:0x986548,deep:0x603e30};
  const hairColors={black:0x171a1b,brown:0x493024,blond:0xc6a15c,red:0x91452e,silver:0x9a9fa1};
  const outfitColors={blue:0x496b7d,green:0x456b4c,black:0x343b3c,red:0x713e43};
  const skin=makeAvatarMaterial(skinColors[profileData.skin]||skinColors.light);
  const hair=makeAvatarMaterial(hairColors[profileData.hairColor]||hairColors.black);
  const shirt=makeAvatarMaterial(outfitColors[profileData.outfit]||outfitColors.blue);
  const pants=makeAvatarMaterial(0x303b43);
  const shoes=makeAvatarMaterial(0x242a29);
  const eyeColors={dark:0x25221f,brown:0x65402b,blue:0x4c86a8,green:0x527b54};
  const eyes=makeAvatarMaterial(eyeColors[profileData.eyeColor]||eyeColors.dark,.48);
  const white=makeAvatarMaterial(0xf0e9dc,.55);
  const neck=avatarMesh(new THREE.CylinderGeometry(.105,.12,.19,12),skin,0,1.37,0);
  avatarMesh(new THREE.CapsuleGeometry(.245,.43,5,12),shirt,0,1.02,0);
  avatarMesh(new THREE.SphereGeometry(.245,16,12),shirt,0,.79,0);
  // Arms rest naturally at the sides instead of sticking straight out.
  for(const side of [-1,1]){
    const arm=avatarMesh(new THREE.CapsuleGeometry(.085,.48,4,10),shirt,side*.305,1.02,0);
    arm.rotation.z=-side*.08;
    const hand=avatarMesh(new THREE.SphereGeometry(.09,12,10),skin,side*.32,.70,-.005);
    const leg=avatarMesh(new THREE.CapsuleGeometry(.105,.48,4,10),pants,side*.125,.39,0);
    leg.rotation.z=side*.015;
    avatarMesh(new THREE.SphereGeometry(.125,12,10),shoes,side*.125,.105,-.055);
    avatarMesh(new THREE.SphereGeometry(.105,12,10),skin,side*.255,1.55,0);
  }
  const head=avatarMesh(new THREE.SphereGeometry(1,24,18),skin,0,1.62,0);
  head.scale.set(.255,.31,.235);
  // Hair cap and side locks are separate so the hairstyle can be changed.
  const cap=avatarMesh(new THREE.SphereGeometry(1,20,14),hair,0,1.82,.012);
  cap.scale.set(.263,.16,.246);
  const style=profileData.hairStyle||'short';
  if(style!=='buzz'){
    const fringe=avatarMesh(new THREE.SphereGeometry(1,14,10),hair,0,1.76,-.19);
    fringe.scale.set(.17,.085,.075);
    if(style==='medium'||style==='long'){
      for(const side of [-1,1]){
        const lock=avatarMesh(new THREE.CapsuleGeometry(.055,style==='long'?.39:.18,4,8),hair,side*.225,style==='long'?1.49:1.61,.015);
        lock.rotation.z=side*.06;
      }
    }
    if(style==='long'){
      const back=avatarMesh(new THREE.SphereGeometry(1,16,12),hair,0,1.49,.12);
      back.scale.set(.22,.31,.13);
    }
  }
  // Face details point toward the front (-Z).
  for(const side of [-1,1]){
    const eyeWhite=avatarMesh(new THREE.SphereGeometry(.044,12,10),white,side*.092,1.65,-.207);
    eyeWhite.scale.set(1,.82,.48);
    const pupil=avatarMesh(new THREE.SphereGeometry(.022,10,8),eyes,side*.092,1.65,-.228);
    pupil.scale.set(1,.9,.55);
    const brow=avatarMesh(new THREE.CapsuleGeometry(.018,.075,3,6),hair,side*.09,1.715,-.207);
    brow.rotation.z=side*.08;
  }
  const nose=avatarMesh(new THREE.SphereGeometry(.035,10,8),skin,0,1.565,-.239);
  nose.scale.set(.8,1,.75);
  const mouthCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.052,1.505,-.221),new THREE.Vector3(0,1.495,-.236),new THREE.Vector3(.052,1.505,-.221)
  ]);
  avatarMesh(new THREE.TubeGeometry(mouthCurve,8,.008,5,false),makeAvatarMaterial(0x70483c),0,0,0);
  avatarRoot.position.y=0;
  updateAvatarCamera();
}
function openProfile(){
  if(profileOpen)return;
  profileOpen=true;
  hideFloatingJoystick();touchPointers.clear();
  app.classList.add('profile-open');
  profileScreen.classList.add('open');
  profileScreen.setAttribute('aria-hidden','false');
  applyProfileUI();
  buildAvatar();
  avatarStage.appendChild(renderer.domElement);
  const width=Math.max(1,avatarStage.clientWidth),height=Math.max(1,avatarStage.clientHeight);
  // setSize(..., true) updates both the drawing buffer and the canvas CSS size;
  // otherwise the old full-screen inline dimensions spill over the editor panel.
  renderer.setSize(width,height,true);
  avatarCamera.aspect=width/height;avatarCamera.updateProjectionMatrix();
  profilePreviousControlsEnabled=controls.enabled;
  controls.enabled=false;
}
function closeProfile(){
  if(!profileOpen)return;
  profileOpen=false;
  profileScreen.classList.remove('open');
  profileScreen.setAttribute('aria-hidden','true');
  app.classList.remove('profile-open');
  viewport.appendChild(renderer.domElement);
  renderer.setSize(innerWidth,innerHeight,true);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  controls.enabled=profilePreviousControlsEnabled;
  if(controls.enabled)controls.update();
}
profileButton.addEventListener('click',openProfile);
profileBack.addEventListener('click',closeProfile);
profilePhotoButton.addEventListener('click',()=>profilePhotoInput.click());
profilePhotoInput.addEventListener('change',()=>{
  const file=profilePhotoInput.files?.[0];
  if(!file)return;
  if(!file.type.startsWith('image/')){profileSaveStatus.textContent='Выбери файл изображения.';return;}
  if(file.size>12*1024*1024){profileSaveStatus.textContent='Файл слишком большой. Максимум 12 МБ.';return;}
  const reader=new FileReader();
  reader.onload=()=>{
    const image=new Image();
    image.onload=()=>{
      const scale=Math.min(1,512/Math.max(image.width,image.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.width*scale));
      canvas.height=Math.max(1,Math.round(image.height*scale));
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      profileData.photo=canvas.toDataURL('image/jpeg',.82);
      applyProfileUI();saveProfile();
    };
    image.onerror=()=>{profileSaveStatus.textContent='Не удалось прочитать это изображение.';};
    image.src=reader.result;
  };
  reader.onerror=()=>{profileSaveStatus.textContent='Не удалось открыть файл.';};
  reader.readAsDataURL(file);
  profilePhotoInput.value='';
});
profileRemovePhoto.addEventListener('click',()=>{
  profileData.photo='';applyProfileUI();saveProfile();
});
profileNameInput.addEventListener('change',()=>{
  profileData.name=profileNameInput.value.trim().slice(0,24)||'Игрок';
  profileNameInput.value=profileData.name;saveProfile();
});
for(const [key,control] of Object.entries(avatarConfig)){
  control.addEventListener('change',()=>{
    profileData[key]=control.value;buildAvatar();saveProfile();
  });
}
renderer.domElement.addEventListener('pointerdown',e=>{
  if(!profileOpen)return;
  avatarDragging={id:e.pointerId,x:e.clientX,y:e.clientY};
  renderer.domElement.setPointerCapture(e.pointerId);
  e.preventDefault();
});
renderer.domElement.addEventListener('pointermove',e=>{
  if(!profileOpen||!avatarDragging||avatarDragging.id!==e.pointerId)return;
  const dx=e.clientX-avatarDragging.x,dy=e.clientY-avatarDragging.y;
  avatarDragging.x=e.clientX;avatarDragging.y=e.clientY;
  avatarRoot.rotation.y+=dx*.012;
  avatarPitch=THREE.MathUtils.clamp(avatarPitch+dy*.004,-.38,.38);
  updateAvatarCamera();
});
function endAvatarDrag(e){if(avatarDragging&&avatarDragging.id===e.pointerId)avatarDragging=null;}
renderer.domElement.addEventListener('pointerup',endAvatarDrag);
renderer.domElement.addEventListener('pointercancel',endAvatarDrag);
renderer.domElement.addEventListener('wheel',e=>{
  if(!profileOpen)return;
  e.preventDefault();
  avatarDistance=THREE.MathUtils.clamp(avatarDistance+Math.sign(e.deltaY)*.22,2.8,6.2);
  updateAvatarCamera();
},{passive:false});
addEventListener('keydown',e=>{if(profileOpen&&e.key==='Escape')closeProfile();});

// Profile navigation and all visible profile actions.
const profileModal=document.querySelector('#profile-modal');
const profileModalTitle=document.querySelector('#profile-modal-title');
const profileModalText=document.querySelector('#profile-modal-text');
const profileModalActions=document.querySelector('#profile-modal-actions');
const profilePlayerId=document.querySelector('#profile-player-id');
const PLAYER_ID_KEY='rebunar-local-player-id';
let localPlayerId=localStorage.getItem(PLAYER_ID_KEY);
if(!localPlayerId){localPlayerId='RBNR-'+Math.random().toString(36).slice(2,10).toUpperCase();try{localStorage.setItem(PLAYER_ID_KEY,localPlayerId);}catch(_err){}}
profilePlayerId.textContent=localPlayerId;
function showProfileModal(title,message,actions=[]){
  profileModalTitle.textContent=title;profileModalText.textContent=message;profileModalActions.replaceChildren();
  for(const item of actions){const b=document.createElement('button');b.type='button';b.textContent=item.label;b.addEventListener('click',()=>{item.run?.();});profileModalActions.appendChild(b);}
  profileModal.classList.add('open');profileModal.setAttribute('aria-hidden','false');
}
function closeProfileModal(){profileModal.classList.remove('open');profileModal.setAttribute('aria-hidden','true');}
document.querySelector('#profile-modal-close').addEventListener('click',closeProfileModal);
profileModal.addEventListener('click',e=>{if(e.target===profileModal)closeProfileModal();});
function setProfileTab(tab){
  document.querySelectorAll('[data-profile-tab]').forEach(b=>b.classList.toggle('active',b.dataset.profileTab===tab));
  document.querySelectorAll('[data-profile-page]').forEach(p=>p.classList.toggle('active',p.dataset.profilePage===tab));
  avatarStage.classList.toggle('appearance-mode',tab==='appearance');
}
document.querySelectorAll('[data-profile-tab]').forEach(b=>b.addEventListener('click',()=>setProfileTab(b.dataset.profileTab)));
document.querySelectorAll('[data-profile-tab-link]').forEach(b=>b.addEventListener('click',()=>setProfileTab(b.dataset.profileTabLink)));
document.querySelector('#profile-name-edit').addEventListener('click',()=>{
  const next=prompt('Какое имя показать в профиле?',profileData.name||'Игрок');
  if(next===null)return;
  profileData.name=next.trim().slice(0,24)||'Игрок';applyProfileUI();saveProfile();
});
document.querySelector('#profile-copy-id').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(localPlayerId);showProfileModal('ID скопирован','Твой локальный ID: '+localPlayerId);}
  catch(_err){showProfileModal('Твой ID',localPlayerId);}
});
document.querySelectorAll('.profile-resource').forEach(b=>b.addEventListener('click',()=>showProfileModal(b.dataset.resource,'Количество ресурса пока не подключено к игровой экономике. Здесь появится баланс и история получения ресурса.')));
document.querySelectorAll('.profile-stat-card').forEach(b=>b.addEventListener('click',()=>showProfileModal(b.dataset.profileDetail,'Подробная статистика появится здесь, когда соответствующая игровая система будет подключена.')));
document.querySelectorAll('[data-achievement]').forEach(b=>b.addEventListener('click',()=>showProfileModal(b.dataset.achievement,'Условия и прогресс этого достижения будут рассчитываться по реальным действиям игрока в мире.')));
document.querySelector('#profile-help').addEventListener('click',()=>showProfileModal('Профиль Rebunar','Здесь собраны твоя игровая карточка, внешний вид персонажа, достижения и показатели развития.'));
document.querySelector('#profile-avatar-frame').addEventListener('click',()=>showProfileModal('Рамка аватара','Слот рамки подготовлен. Позже сюда подключим выбор и загрузку собственных рамок.'));
document.querySelector('#profile-emblem').addEventListener('click',()=>showProfileModal('Герб профиля','Слот герба подготовлен. Позже здесь можно будет выбрать эмблему игрока или альянса.'));
document.querySelector('#profile-team-card').addEventListener('click',()=>setProfileTab('alliance'));
document.querySelector('#profile-alliance-card').addEventListener('click',()=>setProfileTab('alliance'));
document.querySelector('#profile-server-card').addEventListener('click',()=>showProfileModal('Сервер','Сейчас игра работает как локальный прототип. Онлайн-сервер и его номер появятся после создания сетевой части.'));
document.querySelector('#profile-rewards').addEventListener('click',()=>showProfileModal('Награды','Здесь будут отображаться награды за уровень, достижения и участие в развитии мира.'));
document.querySelector('#profile-share').addEventListener('click',async()=>{
  const shareText='Мой профиль в Rebunar · '+(profileData.name||'Игрок')+' · '+localPlayerId;
  if(navigator.share){try{await navigator.share({title:'Профиль Rebunar',text:shareText});}catch(_err){}}
  else{try{await navigator.clipboard.writeText(shareText);showProfileModal('Профиль скопирован','Текст профиля скопирован.');}catch(_err){showProfileModal('Поделиться профилем',shareText);}}
});
document.querySelector('#profile-more').addEventListener('click',()=>showProfileModal('Дополнительно','Дополнительные действия профиля появятся по мере разработки.',[{label:'Настройки',run:()=>{closeProfileModal();setProfileTab('settings');}},{label:'Закрыть',run:closeProfileModal}]));
document.querySelector('#avatar-rotate-button').addEventListener('click',()=>{avatarRoot.rotation.y+=Math.PI/2;});
document.querySelector('#profile-reset-view').addEventListener('click',()=>{setProfileTab('overview');showProfileModal('Готово','Отображение профиля возвращено к обзору.');});
setProfileTab('overview');

applyProfileUI();


/* Local inventory foundation. Server sync can replace this storage adapter later. */
const INVENTORY_KEY='rebunar-inventory-v1';
const INVENTORY_CAPACITY=40;
const inventoryCatalog={
  'wayfinder-shard':{id:'wayfinder-shard',name:'Путевой осколок',category:'artifacts',rarity:'rare',icon:'✧',description:'Небольшой осколок неизвестного происхождения. Он едва заметно светится в темноте.',source:'Неизвестно',stack:1},
  'field-notes':{id:'field-notes',name:'Полевые заметки',category:'other',rarity:'common',icon:'▤',description:'Заметки путешественника. Пока в них нет записей, но однажды они помогут сохранить открытия.',source:'Стартовый предмет',stack:1},
  'glimmer-crystal':{id:'glimmer-crystal',name:'Светящийся кристалл',category:'materials',rarity:'uncommon',icon:'✧',description:'Небольшой кристалл, найденный среди травы. Внутри мерцает мягкий голубой свет. Для чего он нужен — ещё предстоит выяснить.',source:'Найден в Первом регионе',stack:99},
  'old-seal':{id:'old-seal',name:'Старая печать',category:'artifacts',rarity:'rare',icon:'♧',description:'Тяжёлая металлическая печать с почти стёртым знаком. Похоже, когда-то она принадлежала неизвестному ордену.',source:'Найден в Первом регионе',stack:1},
  'star-metal':{id:'star-metal',name:'Обломок звёздного металла',category:'materials',rarity:'epic',icon:'✦',description:'Фиолетовый металлический осколок с необычной структурой. Он не похож ни на одну обычную породу.',source:'Найден в Первом регионе',stack:10}
};
let inventoryItems=[];
try{const saved=JSON.parse(localStorage.getItem(INVENTORY_KEY)||'[]');if(Array.isArray(saved))inventoryItems=saved.filter(x=>x&&inventoryCatalog[x.id]&&Number.isFinite(x.quantity)&&x.quantity>0);}catch(_err){}
let inventoryCategory='all',selectedInventoryId=null;
const inventoryScreen=document.querySelector('#inventory-screen');
const inventoryGrid=document.querySelector('#inventory-grid');
const inventoryDetail=document.querySelector('#inventory-detail');
const inventoryCount=document.querySelector('#inventory-count');
const inventoryTotal=document.querySelector('#inventory-total-count');
const inventoryCapacityFill=document.querySelector('#inventory-capacity-fill');
const inventoryButton=document.querySelector('#inventory-button');
const rarityLabels={common:'Обычный',uncommon:'Необычный',rare:'Редкий',epic:'Эпический',legendary:'Легендарный'};
const categoryLabels={all:'Все предметы',materials:'Материалы',equipment:'Экипировка',artifacts:'Артефакты',other:'Разное'};
function saveInventory(){
  try{localStorage.setItem(INVENTORY_KEY,JSON.stringify(inventoryItems));return true;}
  catch(_err){showInventoryToast('Не удалось сохранить инвентарь: не хватает места.');return false;}
}
function inventoryUsedSlots(){return inventoryItems.length;}
function inventoryFilteredItems(){
  return inventoryItems.filter(entry=>inventoryCategory==='all'||inventoryCatalog[entry.id]?.category===inventoryCategory)
    .sort((a,b)=>({legendary:5,epic:4,rare:3,uncommon:2,common:1}[inventoryCatalog[b.id]?.rarity]||0)-({legendary:5,epic:4,rare:3,uncommon:2,common:1}[inventoryCatalog[a.id]?.rarity]||0));
}
function showInventoryToast(message){
  const toast=document.querySelector('#inventory-toast');if(!toast)return;
  toast.textContent=message;toast.classList.add('visible');clearTimeout(showInventoryToast.timer);
  showInventoryToast.timer=setTimeout(()=>toast.classList.remove('visible'),2200);
}
function renderInventory(){
  const used=inventoryUsedSlots();
  inventoryCount.textContent=used;inventoryTotal.textContent=inventoryItems.reduce((sum,x)=>sum+x.quantity,0);
  inventoryCapacityFill.style.width=(used/INVENTORY_CAPACITY*100)+'%';
  inventoryButton.querySelector('small').textContent=inventoryItems.reduce((sum,x)=>sum+x.quantity,0);
  const items=inventoryFilteredItems();
  document.querySelector('#inventory-category-title').textContent=categoryLabels[inventoryCategory];
  inventoryGrid.replaceChildren();
  if(!items.length){
    const empty=document.createElement('div');empty.className='inventory-empty';
    empty.innerHTML='<span>◇</span><b>Пока здесь пусто</b><small>Находки, материалы и предметы, которые ты получишь в мире, будут появляться здесь.</small>';
    inventoryGrid.appendChild(empty);
  }else{
    for(const entry of items){
      const item=inventoryCatalog[entry.id],button=document.createElement('button');
      button.type='button';button.className='inventory-slot rarity-'+item.rarity+(selectedInventoryId===item.id?' selected':'');
      button.setAttribute('aria-label',item.name+', количество '+entry.quantity);
      const icon=document.createElement('span');icon.className='inventory-slot-icon';icon.textContent=item.icon;
      const name=document.createElement('small');name.textContent=item.name;
      const quantity=document.createElement('b');quantity.textContent=entry.quantity>1?'×'+entry.quantity:'';
      button.append(icon,name,quantity);button.addEventListener('click',()=>selectInventoryItem(item.id));inventoryGrid.appendChild(button);
    }
  }
  if(selectedInventoryId&&!inventoryItems.some(x=>x.id===selectedInventoryId))selectedInventoryId=null;
  renderInventoryDetail();
}
function selectInventoryItem(id){selectedInventoryId=id;renderInventory();}
function renderInventoryDetail(){
  inventoryDetail.replaceChildren();
  const entry=inventoryItems.find(x=>x.id===selectedInventoryId),item=entry&&inventoryCatalog[entry.id];
  if(!entry||!item){
    const empty=document.createElement('div');empty.className='inventory-detail-empty';
    empty.innerHTML='<span>◇</span><b>Выбери предмет</b><small>Здесь появятся его описание, количество и свойства.</small>';
    inventoryDetail.appendChild(empty);return;
  }
  const icon=document.createElement('div');icon.className='inventory-detail-icon rarity-'+item.rarity;icon.textContent=item.icon;
  const title=document.createElement('h3');title.textContent=item.name;
  const rarity=document.createElement('div');rarity.className='inventory-rarity rarity-text-'+item.rarity;rarity.textContent=rarityLabels[item.rarity];
  const description=document.createElement('p');description.textContent=item.description;
  const quantity=document.createElement('div');quantity.className='inventory-detail-row';quantity.innerHTML='<span>Количество</span><b>'+entry.quantity+'</b>';
  const source=document.createElement('div');source.className='inventory-detail-row';source.innerHTML='<span>Источник</span><b></b>';source.lastElementChild.textContent=item.source;
  inventoryDetail.append(icon,title,rarity,description,quantity,source);
}
function openInventory(){
  if(profileOpen||mapMode)return;
  inventoryScreen.classList.add('open');inventoryScreen.setAttribute('aria-hidden','false');
  app.classList.add('inventory-open');renderInventory();
}
function closeInventory(){
  inventoryScreen.classList.remove('open');inventoryScreen.setAttribute('aria-hidden','true');app.classList.remove('inventory-open');
}
inventoryButton.addEventListener('click',openInventory);
document.querySelector('#inventory-close').addEventListener('click',closeInventory);
inventoryScreen.addEventListener('click',e=>{if(e.target===inventoryScreen)closeInventory();});
document.querySelectorAll('[data-inventory-category]').forEach(button=>button.addEventListener('click',()=>{
  inventoryCategory=button.dataset.inventoryCategory;
  document.querySelectorAll('[data-inventory-category]').forEach(b=>b.classList.toggle('active',b===button));
  selectedInventoryId=null;renderInventory();
}));
addEventListener('keydown',e=>{if(e.key==='Escape'&&inventoryScreen.classList.contains('open'))closeInventory();if((e.key==='i'||e.key==='I')&&!profileOpen&&!mapMode)openInventory();});
// Public local API for future gathering, creature drops, crafting and quest rewards.
window.RebunarInventory={
  addItem(id,quantity=1){
    const item=inventoryCatalog[id];if(!item||!Number.isInteger(quantity)||quantity<1)return false;
    const existing=inventoryItems.find(x=>x.id===id);
    if(!existing&&inventoryUsedSlots()>=INVENTORY_CAPACITY){showInventoryToast('Инвентарь заполнен.');return false;}
    if(existing)existing.quantity+=quantity;else inventoryItems.push({id,quantity});
    saveInventory();renderInventory();showInventoryToast('Получено: '+item.name+' ×'+quantity);return true;
  },

  getItems(){return inventoryItems.map(x=>({...x}));}
};

// Local discovery state; server-side persistence will replace this prototype adapter later.
const WORLD_PICKUPS_KEY='rebunar-world-pickups-v1';
let collectedWorldPickups=[];
try{const saved=JSON.parse(localStorage.getItem(WORLD_PICKUPS_KEY)||'[]');if(Array.isArray(saved))collectedWorldPickups=saved;}catch(_err){}
const nearbyPickup=document.querySelector('#nearby-pickup');
const pickupButton=document.querySelector('#pickup-button');
const pickupTitle=nearbyPickup.querySelector('.pickup-hint b');
const pickupSubtitle=nearbyPickup.querySelector('.pickup-hint small');
const worldDiscoveries=[
  {key:'first-region-glimmer',id:'glimmer-crystal',name:'Светящийся кристалл',hint:'Мерцает мягким голубым светом',group:pickupCrystal,animate(now){pickupCore.rotation.y=now*.0008;pickupCore.position.y=1.05+Math.sin(now*.0025)*.09;pickupHalo.rotation.z=now*.00045;pickupLight.intensity=1.15+Math.sin(now*.003)*.25;}},
  {key:'first-region-seal',id:'old-seal',name:'Старая печать',hint:'Старинный металлический знак',group:pickupSeal,animate(now){pickupSeal.rotation.y=now*.00025;pickupSeal.position.y=terrainHeight(-91,46)+.05+Math.sin(now*.0018)*.04;}},
  {key:'first-region-star-metal',id:'star-metal',name:'Обломок звёздного металла',hint:'Внутри мерцает фиолетовый свет',group:pickupStarMetal,animate(now){pickupStarMetal.rotation.y=now*.0004;pickupStarMetal.position.y=terrainHeight(-31,68)+.08+Math.sin(now*.002)*.07;}}
];
let pickupAvailable=null;
function setPickupVisible(discovery){
  pickupAvailable=discovery;
  const visible=!!discovery;
  nearbyPickup.classList.toggle('visible',visible);
  nearbyPickup.setAttribute('aria-hidden',visible?'false':'true');
  if(discovery){pickupTitle.textContent='Найдена вещь';pickupSubtitle.textContent=discovery.hint;pickupButton.innerHTML='<span>✧</span> Подобрать';}
}
function updateNearbyPickup(now){
  let nearest=null,nearestDistance=Infinity;
  for(const discovery of worldDiscoveries){
    if(collectedWorldPickups.includes(discovery.key)){discovery.group.visible=false;continue;}
    discovery.group.visible=true;discovery.animate(now);
    const dx=player.position.x-discovery.group.position.x,dz=player.position.z-discovery.group.position.z;
    const distance=Math.hypot(dx,dz);
    if(distance<nearestDistance){nearestDistance=distance;nearest=discovery;}
  }
  const canInteract=firstPerson&&!mapMode&&!profileOpen&&!inventoryScreen.classList.contains('open')&&nearest&&nearestDistance<5.2;
  setPickupVisible(canInteract?nearest:null);
}
function collectNearbyPickup(){
  const discovery=pickupAvailable;
  if(!discovery||collectedWorldPickups.includes(discovery.key))return;
  if(!window.RebunarInventory.addItem(discovery.id,1))return;
  collectedWorldPickups.push(discovery.key);
  try{localStorage.setItem(WORLD_PICKUPS_KEY,JSON.stringify(collectedWorldPickups));}
  catch(_err){showInventoryToast('Предмет получен, но состояние находки не удалось сохранить.');}
  discovery.group.visible=false;setPickupVisible(null);renderJournal();
  showInventoryToast('Найдено: '+discovery.name+' ×1');
}

pickupButton.addEventListener('click',collectNearbyPickup);

// Discovery journal: entries unlock when the corresponding world object is collected.
const journalScreen=document.querySelector('#journal-screen');
const journalButton=document.querySelector('#journal-button');
const journalList=document.querySelector('#journal-list');
const journalEntries=[
  {key:'first-region-glimmer',title:'Светящийся кристалл',type:'Необычная находка',icon:'✧',text:'Небольшой голубой кристалл. Его внутреннее свечение не похоже на отражение света.'},
  {key:'first-region-seal',title:'Старая печать',type:'Старинный артефакт',icon:'♧',text:'Металлическая печать со стёртым знаком. Возможно, она связана с историей неизвестного ордена.'},
  {key:'first-region-star-metal',title:'Обломок звёздного металла',type:'Редкий материал',icon:'✦',text:'Фиолетовый фрагмент с необычной структурой. Его происхождение пока неизвестно.'}
];
function renderJournal(){
  const count=journalEntries.filter(entry=>collectedWorldPickups.includes(entry.key)).length;
  document.querySelector('#journal-progress-value').textContent=count+'/'+journalEntries.length;
  journalButton.querySelector('small').textContent=count+'/'+journalEntries.length;
  journalList.replaceChildren();
  for(const entry of journalEntries){
    const found=collectedWorldPickups.includes(entry.key);
    const card=document.createElement('article');card.className='journal-entry'+(found?' found':' locked');
    const icon=document.createElement('span');icon.className='journal-entry-icon';icon.textContent=found?entry.icon:'?';
    const body=document.createElement('div');body.className='journal-entry-body';
    const title=document.createElement('b');title.textContent=found?entry.title:'Неизвестная находка';
    const type=document.createElement('small');type.textContent=found?entry.type:'Запись ещё не открыта';
    const desc=document.createElement('p');desc.textContent=found?entry.text:'Исследуй окрестности и найди этот предмет.';
    body.append(title,type,desc);card.append(icon,body);journalList.appendChild(card);
  }
}
function openJournal(){renderJournal();journalScreen.classList.add('open');journalScreen.setAttribute('aria-hidden','false');app.classList.add('journal-open');}
function closeJournal(){journalScreen.classList.remove('open');journalScreen.setAttribute('aria-hidden','true');app.classList.remove('journal-open');}
journalButton.addEventListener('click',openJournal);
document.querySelector('#journal-close').addEventListener('click',closeJournal);
journalScreen.addEventListener('click',e=>{if(e.target===journalScreen)closeJournal();});


// Two modest starter items make the first inventory screen tangible; later gameplay will award items through the same API.
if(!inventoryItems.length){
  inventoryItems=[{id:'wayfinder-shard',quantity:1},{id:'field-notes',quantity:1}];
  saveInventory();
}
renderInventory();
const inventoryToast=document.createElement('div');inventoryToast.id='inventory-toast';inventoryToast.setAttribute('role','status');app.appendChild(inventoryToast);

document.querySelector('#spawns').addEventListener('change',e=>{spawnGroup.visible=e.target.checked;spawnRing.visible=e.target.checked;});
document.querySelector('#cave').addEventListener('change',e=>caveGroup.visible=e.target.checked);
document.querySelector('#trees').addEventListener('change',e=>treeGroup.visible=e.target.checked);

addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  if(profileOpen){const width=Math.max(1,avatarStage.clientWidth),height=Math.max(1,avatarStage.clientHeight);renderer.setSize(width,height,true);avatarCamera.aspect=width/height;avatarCamera.updateProjectionMatrix();}
  else renderer.setSize(innerWidth,innerHeight);
});
// TEMPORARY TERRAIN OBSERVER: keep only the heightfield mesh and lighting.
const observerLights=scene.children.filter(object=>object.isLight);
scene.clear();
scene.add(terrain,...observerLights);
terrain.castShadow=false;terrain.receiveShadow=false;
terrain.material.wireframe=true;
controls.enabled=true;
firstPerson=false;
player.visible=false;
mapMarker.visible=false;
camera.position.set(520,460,590);
controls.target.set(0,8,0);
controls.update();
app.classList.add('observer-mode');

const altitudeStep=24;
function changeObserverAltitude(direction){
  camera.position.y=Math.max(3,Math.min(1500,camera.position.y+direction*altitudeStep));
  controls.target.y=Math.max(-100,Math.min(300,controls.target.y+direction*altitudeStep));
  controls.update();
}
document.querySelector('#observer-up').addEventListener('click',()=>changeObserverAltitude(1));
document.querySelector('#observer-down').addEventListener('click',()=>changeObserverAltitude(-1));
addEventListener('keydown',e=>{
  const forward=new THREE.Vector3();
  camera.getWorldDirection(forward);forward.y=0;forward.normalize();
  const right=new THREE.Vector3().crossVectors(forward,new THREE.Vector3(0,1,0)).normalize();
  const movement=new THREE.Vector3();
  if(e.code==='KeyW'||e.code==='ArrowUp')movement.add(forward);
  if(e.code==='KeyS'||e.code==='ArrowDown')movement.sub(forward);
  if(e.code==='KeyD'||e.code==='ArrowRight')movement.add(right);
  if(e.code==='KeyA'||e.code==='ArrowLeft')movement.sub(right);
  if(movement.lengthSq()){
    movement.normalize().multiplyScalar(18);
    camera.position.add(movement);controls.target.add(movement);controls.update();
  }
  if(e.code==='KeyQ')changeObserverAltitude(1);
  if(e.code==='KeyE')changeObserverAltitude(-1);
});
let previousTime=performance.now();
function animate(now=performance.now()){requestAnimationFrame(animate);const dt=Math.min((now-previousTime)/1000,.05);previousTime=now;if(profileOpen){renderer.render(avatarScene,avatarCamera);}else{if(firstPerson)updatePlayer(dt);else controls.update();updateNearbyPickup(now);drawMinimap(now);renderer.render(scene,camera);}}
animate();
document.querySelector('#loading').classList.add('hidden');


// The fullscreen control is a true toggle: enter fullscreen, then tap again to leave.
const fullscreenButton=document.querySelector('#fullscreen-button');
function updateFullscreenButton(){
  const active=!!document.fullscreenElement;
  fullscreenButton.textContent=active?'⤢':'⛶';
  fullscreenButton.setAttribute('aria-label',active?'Вернуть обычный размер':'Полный экран');
  fullscreenButton.title=active?'Вернуть обычный размер':'Развернуть на весь экран';
}
fullscreenButton.addEventListener('click',async()=>{
  try{
    if(document.fullscreenElement){
      if(document.exitFullscreen)await document.exitFullscreen();
      if(screen.orientation?.unlock)screen.orientation.unlock();
    }else if(document.documentElement.requestFullscreen){
      await document.documentElement.requestFullscreen();
      if(screen.orientation?.lock)await screen.orientation.lock('landscape');
    }
  }catch(_err){
    // Fullscreen is browser-controlled; unsupported browsers keep the page at its normal size.
  }
  updateFullscreenButton();
});
document.addEventListener('fullscreenchange',updateFullscreenButton);
updateFullscreenButton();
