import * as THREE from 'three';

const CENTER_X = 370;
const CENTER_Z = -490;
const STEPS_X = 112;
const STEPS_Z = 106;

// Four cut faces, each with a subtly different outline. Coordinates are metres
// in the same local reference frame as the trails, lifts and terrain sampler.
const north = [[-393,-1173],[-95,-1317],[653,-1336],[1051,-1210]];
const south = [[-461,107],[-233,329],[640,374],[1137,170]];
const west = [north[0],[-575,-937],[-562,-175],south[0]];
const east = [north[3],[1317,-915],[1319,-170],south[3]];

function edge(controls, t) {
  const a=1-t, weights=[a*a*a,3*a*a*t,3*a*t*t,t*t*t];
  let x=0,z=0;
  for(let i=0;i<4;i++){x+=weights[i]*controls[i][0];z+=weights[i]*controls[i][1];}
  return [x,z];
}

function groundMaterial(terrain) {
  const loader=new THREE.TextureLoader();
  const winter=loader.load('real/wanda-winter-20240130.webp');
  winter.colorSpace=THREE.SRGBColorSpace;
  const cover=loader.load('real/winter-cover.webp');
  winter.anisotropy=4;cover.anisotropy=4;
  const snowGrain=loader.load('real/snow_01_nor_gl_1k.webp');
  snowGrain.wrapS=snowGrain.wrapT=THREE.RepeatWrapping;snowGrain.anisotropy=4;
  const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.94,metalness:0,normalMap:snowGrain});
  // Slope heat-map: mix 0..1, and a scan plane (height, metres above datum) that sweeps down from the summit.
  const slope={mix:{value:0},scan:{value:1e4}};material.userData.slope=slope;
  material.onBeforeCompile=shader=>{
    shader.uniforms.slopeMix=slope.mix;shader.uniforms.slopeScan=slope.scan;
    shader.uniforms.reliefWinter={value:winter};
    shader.uniforms.reliefCover={value:cover};
    shader.uniforms.reliefGrain={value:snowGrain};
    shader.uniforms.reliefDatum={value:terrain.REF??terrain.meta?.reference_elevation_m??0};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 reliefPosition; varying vec2 reliefUV;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nreliefPosition=position; reliefUV=uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 reliefPosition; varying vec2 reliefUV;
      uniform sampler2D reliefWinter; uniform sampler2D reliefCover; uniform sampler2D reliefGrain; uniform float reliefDatum; uniform float slopeMix; uniform float slopeScan;
      float reliefIso(float height,float spacing,float weight){
        float phase=abs(fract(height/spacing+.5)-.5)*spacing;
        float aa=max(.035,fwidth(height));
        return (1.-smoothstep(aa*weight,aa*(weight+1.),phase))*(1.-smoothstep(spacing*.25,spacing*.65,aa));
      }`)
      .replace('#include <normal_fragment_maps>',`
        vec2 grainUV=reliefPosition.xz;
        vec2 nFine=texture2D(reliefGrain,grainUV*.19).rg*2.-1.;
        vec2 nDrift=texture2D(reliefGrain,vec2(grainUV.x*.059+grainUV.y*.017,grainUV.y*.032)).rg*2.-1.;
        float pixelSpan=max(fwidth(grainUV.x),fwidth(grainUV.y));
        normal=normalize(tbn*normalize(vec3((nFine*.58+nDrift*.42)*(1.-smoothstep(.09,1.9,pixelSpan)),1.)));`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float canopy=texture2D(reliefCover,reliefUV).r;
        float observed=dot(texture2D(reliefWinter,reliefUV).rgb,vec3(.27,.55,.18));
        float january=clamp(pow(max(0.,observed),.71),0.,1.);
        vec3 darkFir=vec3(.105,.145,.138), snow=vec3(.94,.964,.951);
        vec3 aerial=mix(darkFir,snow,smoothstep(.065,.94,january));
        vec3 ground=mix(snow,vec3(.19,.252,.244),canopy);
        vec3 surface=mix(aerial,ground,.44);
        vec2 g=reliefPosition.xz;
        vec2 grain=texture2D(reliefGrain,g*.107).rg*2.-1.;
        vec2 drift=texture2D(reliefGrain,mat2(.83,.56,-.56,.83)*g*.031).rg*2.-1.;
        float glaze=smoothstep(.16,.8,dot(surface,vec3(.27,.55,.18)))*(1.-canopy*.6);
        float grit=dot(grain*.7+drift*.45,vec2(-.65,.76));
        surface*=1.+glaze*(grit*.24+drift.x*.07);
        float elevation=reliefPosition.y+reliefDatum;
        float fine=reliefIso(elevation,10.,.10), mainLine=reliefIso(elevation,50.,.38);
        float lightness=dot(surface,vec3(.27,.55,.18));
        vec3 ink=mix(vec3(.54,.61,.55),vec3(.125,.168,.148),smoothstep(.09,.62,lightness));
        diffuseColor.rgb*=mix(surface,ink,clamp(.21*fine+.33*mainLine,0.,.44)*(.38+.62*smoothstep(.12,2.5,max(fwidth(g.x),fwidth(g.y)))));
        if(slopeMix>0.){
          // Surface slope from the DEM geometry (screen-space derivatives of the true positions).
          vec3 faceN=normalize(cross(dFdx(reliefPosition),dFdy(reliefPosition)));
          float deg=degrees(acos(clamp(abs(faceN.y),0.,1.)));
          vec3 heat=deg<8.?mix(vec3(.16,.62,.47),vec3(.47,.74,.38),deg/8.)
                  :deg<15.?mix(vec3(.93,.80,.27),vec3(.97,.66,.20),(deg-8.)/7.)
                  :deg<25.?mix(vec3(.96,.52,.18),vec3(.92,.30,.14),(deg-15.)/10.)
                  :vec3(.80,.14,.12);
          float reached=smoothstep(slopeScan-3.,slopeScan+3.,reliefPosition.y);
          vec3 tinted=heat*(.62+.38*smoothstep(.0,.9,dot(surface,vec3(.27,.55,.18))))+ink*.0;
          diffuseColor.rgb=mix(diffuseColor.rgb,tinted*(.86+.14*(1.-fine)),slopeMix*reached);
          // The scan line itself: a bright band riding down the mountain.
          float band=1.-smoothstep(0.,7.,abs(reliefPosition.y-slopeScan));
          diffuseColor.rgb+=vec3(1.,.95,.8)*band*slopeMix*.9;
        }`);
  };
  return material;
}

function cutMaterial() {
  const strata=new THREE.TextureLoader().load('islands/schist.webp');
  strata.colorSpace=THREE.SRGBColorSpace;
  strata.wrapS=strata.wrapT=THREE.RepeatWrapping;strata.anisotropy=6;
  const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.92,metalness:.035});
  material.onBeforeCompile=shader=>{
    shader.uniforms.reliefStone={value:strata};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 rockSection;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nrockSection=uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 rockSection; uniform sampler2D reliefStone;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float along=rockSection.x,h=rockSection.y;
        vec2 uv=vec2(along/37.,h/21.);
        float macro=dot(texture2D(reliefStone,uv*.31+vec2(.47,.12)).rgb,vec3(.30,.55,.15));
        vec3 chips=texture2D(reliefStone,uv+vec2(macro*.12,macro*.32)).rgb;
        float fracture=dot(chips,vec3(.30,.55,.15));
        float bent=h+3.2*sin(along*.0037)+3.1*sin(along*.009)+macro*4.;
        float layers=.5+.5*sin(bent*.35+sin(bent*.051));
        float grain=.5+.5*sin(along*.16+bent*.83)*sin(bent*1.3-along*.048);
        vec3 slate=mix(vec3(.028,.037,.041),vec3(.065,.074,.072),.24+.50*layers+.19*grain);
        float dist=abs(fract((bent+1.)/16.8+.5)-.5)*16.8;
        float aa=max(.11,fwidth(bent));
        float vein=1.-smoothstep(.22,.22+aa,dist);
        slate*=.59+clamp(fracture*4.,0.,2.1);
        slate+=chips*vec3(.14,.133,.107);
        slate=mix(slate,vec3(.15,.158,.141),vein*(.13+.33*smoothstep(.05,.24,macro)));
        slate*=.78+.22*smoothstep(.022,.12,fracture);
        // Daylight studio: a weathered stone section instead of a graphite slab.
        slate=slate*2.35+vec3(.026,.028,.027);
        diffuseColor.rgb*=slate;`);
  };
  return material;
}

export function buildReliefTerrain(terrain, fullExtent=false) {
  const {heightAt,X_MIN,X_MAX,Z_MIN,Z_MAX}=terrain;
  // The full survey uses the same cut and shading as the two featured corridors.
  // Keep outer corners inside the source DEM; altitude and imagery use world coordinates.
  const fitX=x=>fullExtent?terrain.X_MIN+(x+575)/1894*(terrain.X_MAX-terrain.X_MIN):x;
  const fitZ=z=>fullExtent?terrain.Z_MIN+(z+1336)/1710*(terrain.Z_MAX-terrain.Z_MIN):z;
  const centerX=fitX(CENTER_X),centerZ=fitZ(CENTER_Z);
  const group=new THREE.Group();group.name='长白山实地剖块';
  const topPosition=[],topUV=[],topIndices=[];
  const columns=STEPS_X+1;
  const ns=Array.from({length:columns},(_,i)=>[edge(north,i/STEPS_X),edge(south,i/STEPS_X)]);
  let minimum=Infinity;
  for(let j=0;j<=STEPS_Z;j++){
    const v=j/STEPS_Z,[lx,lz]=edge(west,v),[rx,rz]=edge(east,v);
    for(let i=0;i<=STEPS_X;i++){
      const u=i/STEPS_X,[n,s]=ns[i];
      const bilinear=(axis)=>(1-v)*((1-u)*north[0][axis]+u*north[3][axis])+v*((1-u)*south[0][axis]+u*south[3][axis]);
      const x=fitX((1-v)*n[0]+v*s[0]+(1-u)*lx+u*rx-bilinear(0));
      const z=fitZ((1-v)*n[1]+v*s[1]+(1-u)*lz+u*rz-bilinear(1));
      const y=heightAt(x,z);
      topPosition.push(x,y,z);topUV.push((x-X_MIN)/(X_MAX-X_MIN),1-(z-Z_MIN)/(Z_MAX-Z_MIN));
      minimum=Math.min(minimum,y);
      if(i<STEPS_X&&j<STEPS_Z){
        const a=j*columns+i,b=a+1,c=a+columns,d=c+1;
        topIndices.push(a,c,b,b,c,d);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(topPosition,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(topUV,2));geometry.setIndex(topIndices);geometry.computeVertexNormals();
  const top=new THREE.Mesh(geometry,groundMaterial(terrain));top.name='实测高程与冬季地表';top.receiveShadow=true;group.add(top);

  const rim=[];
  function take(i,j){
    const k=(j*columns+i)*3;rim.push([topPosition[k],topPosition[k+1],topPosition[k+2]]);
  }
  for(let i=0;i<=STEPS_X;i++)take(i,0);
  for(let j=1;j<=STEPS_Z;j++)take(STEPS_X,j);
  for(let i=STEPS_X-1;i>=0;i--)take(i,STEPS_Z);
  for(let j=STEPS_Z-1;j>0;j--)take(0,j);
  const bottom=minimum-43;
  const sidePositions=[],sideUV=[],sideIndices=[],baseOutline=[],capPosition=[centerX,bottom,centerZ],capIndices=[];
  let along=0;
  for(let i=0;i<=rim.length;i++){
    const [x,y,z]=rim[i%rim.length];
    const insetX=centerX+(x-centerX)*.990,insetZ=centerZ+(z-centerZ)*.990;
    sidePositions.push(x,y,z, x,bottom+8,z, insetX,bottom,insetZ);
    sideUV.push(along,y,along,bottom+8,along,bottom);
    if(i<rim.length){
      const next=rim[(i+1)%rim.length],a=i*3;
      for(let k=0;k<2;k++)sideIndices.push(a+k,a+k+3,a+k+1,a+k+3,a+k+4,a+k+1);
      baseOutline.push(insetX,bottom+.3,insetZ);
      capPosition.push(insetX,bottom,insetZ);capIndices.push(0,i+1,(i+1)%rim.length+1);
      along+=Math.hypot(next[0]-x,next[2]-z);
    }
  }
  const sidesGeometry=new THREE.BufferGeometry();sidesGeometry.setAttribute('position',new THREE.Float32BufferAttribute(sidePositions,3));
  sidesGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(sideUV,2));sidesGeometry.setIndex(sideIndices);sidesGeometry.computeVertexNormals();
  const sides=new THREE.Mesh(sidesGeometry,cutMaterial());sides.name='石墨色地层剖面';sides.castShadow=true;sides.receiveShadow=true;group.add(sides);
  const cap=new THREE.BufferGeometry();cap.setAttribute('position',new THREE.Float32BufferAttribute(capPosition,3));cap.setIndex(capIndices);cap.computeVertexNormals();
  group.add(new THREE.Mesh(cap,new THREE.MeshStandardMaterial({color:0x5d6668,roughness:.96})));
  const foot=new THREE.BufferGeometry();foot.setAttribute('position',new THREE.Float32BufferAttribute(baseOutline,3));
  group.add(new THREE.LineLoop(foot,new THREE.LineBasicMaterial({color:0x737c71,transparent:true,opacity:.49})));

  // The boundary is convex. A positive margin is a true perpendicular offset in metres.
  const planes=rim.map(([x,,z],i)=>{const next=rim[(i+1)%rim.length],dx=next[0]-x,dz=next[2]-z,d=Math.hypot(dx,dz);return [-dz/d,dx/d,(dz*x-dx*z)/d];});
  function inside(x,z,margin=0) {
    for(const [a,b,c] of planes)if(a*x+b*z+c<margin-1e-5)return false;
    return true;
  }
  top.geometry.computeBoundingBox();
  return {group,inside,slope:top.material.userData.slope,heightRange:[top.geometry.boundingBox.min.y,top.geometry.boundingBox.max.y]};
}
