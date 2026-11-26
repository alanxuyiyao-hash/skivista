import * as THREE from 'three';

function randomFor(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// An atlas of one physical spray, with tips separated by alpha. The solid hipped
// outline of the whole tree comes from dozens of arched boughs around its trunk.
export function spruceSpray() {
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
  const ctx=canvas.getContext('2d'),rnd=randomFor(6627);
  ctx.lineCap='round';ctx.lineJoin='round';
  function line(ax,ay,bx,by,width,color){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(bx,by);ctx.stroke();
  }
  line(129,253,125,6,4.4,'#605548');
  for(let j=0;j<31;j++){
    const t=(j+.4)/31, by=249-t*233;
    for(const direction of [-1,1]){
      const length=(19+90*Math.sin(Math.PI*Math.pow(t,.82)))*(.82+rnd()*.24);
      const rise=length*(.41+.30*rnd());
      const sx=127+2*Math.sin(t*9), tip=sx+direction*length;
      line(sx,by,tip,by-rise,2.3,'#545849');
      const snowed=rnd()>.29;
      for(let k=0;k<12;k++){
        const u=(k+.55)/12,x=sx+(tip-sx)*u,y=by-rise*u,span=(3+12*(1-u))*(.75+rnd()*.52);
        line(x-direction*1.6,y+1,x+direction*(span*.75),y-span*(.75+rnd()*.4),1.15+rnd()*1.4,rnd()>.4?'#536557':'#384940');
        line(x,y,x+direction*(span*.9),y+span*.26,1.15+rnd()*1.05,'#65715d');
        if(snowed&&u<.96&&rnd()>.16){
          line(x,y-1.5,x+direction*(span*.67),y-span*.55,1.6+rnd()*3.6,rnd()>.32?'#c7cebd':'#e2e3d7');
        }
      }
    }
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;return map;
}

export function makeFir(seed) {
  const rnd=randomFor(seed), pos=[],uv=[],indices=[],colors=[];
  function vertex(x,y,z,u,v,tone) {pos.push(x,y,z);uv.push(u,v);colors.push(tone,tone,tone);return pos.length/3-1;}
  const tiers=8;
  for(let tier=0;tier<tiers;tier++){
    const t=tier/(tiers-1),level=.19+.76*t;
    const count=Math.round(8-4*t)+(seed%3===1?1:0),phase=tier*2.39+rnd()*.26;
    for(let j=0;j<count;j++){
      const angle=phase+Math.PI*2*(j+(rnd()-.5)*.29)/count;
      const dx=Math.cos(angle),dz=Math.sin(angle),length=(.31-.27*t)*(.71+rnd()*.53);
      const width=length*(.41+rnd()*.14),height=level+(rnd()-.5)*.045;
      const droop=length*(.28+rnd()*.28),lean=(rnd()-.5)*.075,shade=.77+rnd()*.2;
      const first=pos.length/3;
      for(let k=0;k<3;k++){
        const r=k/2,along=.01+r*length,centerY=height-droop*r*r+.036*(1-r)*(1-t);
        for(let side=-1;side<=1;side+=2){
          const cross=side*width;
          vertex(dx*along-dz*cross+lean*r*r,centerY-width*(.27+side*.09),dz*along+dx*cross,(side+1)*.5,r,shade*(1-Math.abs(side)*.08));
        }
      }
      for(let row=0;row<2;row++){
        const a=first+row*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);
      }
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();return geo;
}

