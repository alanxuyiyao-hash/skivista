import * as THREE from 'three';

// Facade bays have a real-world scale; short returns use solid timber.
// 0..1, raised at night: dark glazing in the facade scans glows warm (lit rooms).
export const villageNight={value:0};
export function lodgeFacades() {
  const styles=['balcony','glazing','masonry','cedar','roof','gable'];
  const buckets=styles.map(()=>({positions:[],uv:[],colors:[]}));
  const group=new THREE.Group();
  const roofStates=[];
  function panel(style,a,b,bottom,top,repeats,rows,shade=0xffffff) {
    if(top<=bottom||repeats<=0)return;
    const part=buckets[styles.indexOf(style)], c=new THREE.Color(shade);
    const verts=[[a,bottom,0,0],[b,bottom,repeats,0],[a,top,0,rows],[b,bottom,repeats,0],[b,top,repeats,rows],[a,top,0,rows]];
    for(const [p,y,u,v] of verts){part.positions.push(p[0],y,p[1]);part.uv.push(u,v);part.colors.push(c.r,c.g,c.b);}
  }
  function gable(a,b,eaves,topA,topB,start,shade) {
    const part=buckets[5], tone=new THREE.Color(shade);
    const end=start+Math.hypot(b[0]-a[0],b[1]-a[1]);
    for(const [p,y,u] of [[a,eaves,start],[b,eaves,end],[a,topA,start],[a,topA,start],[b,eaves,end],[b,topB,end]]){
      part.positions.push(p[0],y,p[1]);part.uv.push(u/3.7,(y-eaves)/3.2);part.colors.push(tone.r,tone.g,tone.b);
    }
  }
  function roof(positions,axis,shade,load=.65,seed=0) {
    const part=buckets[4],tone=new THREE.Color(shade);
    for(let i=0;i<positions.length;i+=3){
      const x=positions[i],y=positions[i+1],z=positions[i+2];
      part.positions.push(x,y,z);part.colors.push(tone.r,tone.g,tone.b);
      part.uv.push((x*axis[0]+z*axis[1])/4.7,(-x*axis[1]+z*axis[0])/4.9);
      roofStates.push(load,seed);
    }
  }
  function finish(){
    for(const [i,data] of buckets.entries()){
      if(!data.positions.length)continue;const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));geo.computeVertexNormals();
      const tex=new THREE.TextureLoader().load('real/lodge-'+(styles[i]==='gable'?'cedar':styles[i])+'.webp');tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
      const mat=new THREE.MeshStandardMaterial({map:tex,vertexColors:true,roughness:i<2?.66:.9,metalness:i<2?.05:0,side:THREE.DoubleSide});
      if(styles[i]==='glazing'||styles[i]==='balcony'){
        mat.onBeforeCompile=shader=>{
          shader.uniforms.villageNight=villageNight;
          shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float villageNight;')
            .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
              float glass=1.-smoothstep(.08,.32,dot(texture2D(map,vMapUv).rgb,vec3(.3,.55,.15)));
              totalEmissiveRadiance+=vec3(2.6,1.55,.62)*glass*villageNight;`);
        };
      }
      if(styles[i]==='gable'){
        // Lift pale timber out from under the eave, keeping the grain of the
        // cedar scan and straight battens that follow the timber frame.
        mat.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
            vec3 wood=texture2D(map,vMapUv).rgb;
            float grain=dot(wood,vec3(.30,.57,.13));
            // Weathered rather than freshly oiled: lower chroma, the per-building tint does the rest.
            vec3 planks=mix(vec3(.25,.205,.165),vec3(.66,.575,.47),clamp(grain*2.8,0.,1.));
            float joint=abs(fract(vMapUv.x*2.8)-.5);
            float sunward=smoothstep(.442,.468,joint)*(1.-smoothstep(.477,.495,joint));
            diffuseColor.rgb*=planks*(1.-.32*smoothstep(.467,.494,joint))+.12*sunward;
          `);
        };
      }
      if(styles[i]==='roof'){
        geo.setAttribute('snowLoad',new THREE.Float32BufferAttribute(roofStates,2));
        mat.onBeforeCompile=shader=>{
          shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 snowLoad; varying vec2 vRoofLoad;')
            .replace('#include <begin_vertex>','#include <begin_vertex>\nvRoofLoad=snowLoad;');
          shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
            varying vec2 vRoofLoad;
            float hashRoof(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.55);}
            float noiseRoof(vec2 x){vec2 i=floor(x);vec2 q=fract(x);q=q*q*(3.-2.*q);
              return mix(mix(hashRoof(i),hashRoof(i+vec2(1.,0.)),q.x),mix(hashRoof(i+vec2(0.,1.)),hashRoof(i+1.),q.x),q.y);}`)
          .replace('#include <map_fragment>',`
            vec2 uv=vMapUv;vec2 p=uv*vec2(4.7,4.9)+vec2(vRoofLoad.y*7.3);
            float drift=noiseRoof(p*vec2(.12,.032))*.65+noiseRoof(p*.326)*.24+noiseRoof(p*.884)*.11;
            float load=smoothstep(.34,.60,drift+vRoofLoad.x-.52);
            vec3 scan=texture2D(map,uv).rgb;
            float seam=dot(scan,vec3(.3,.55,.15));
            vec3 metal=mix(vec3(.102,.122,.136),vec3(.29,.31,.32),clamp(seam,0.,1.));
            vec3 cover=mix(vec3(.67,.744,.79),vec3(.98,.99,1.),smoothstep(.16,.78,seam)*.42+.56*drift);
            diffuseColor.rgb*=mix(metal,cover,load);`);
        };
      }
      const mesh=new THREE.Mesh(geo,mat);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    }
    return group;
  }
  return {panel,gable,roof,finish};
}
