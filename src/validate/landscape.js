import { winterBirch } from './birch.js';
import * as THREE from 'three';

const BASE = 'real/';
const EXTENT = 18000,
  DIM = 241;
const loadTexture = (name) => new THREE.TextureLoader().loadAsync(BASE + name);

function coverageSampler(texture, bounds) {
  const canvas = document.createElement('canvas');
  const { width, height } = texture.image;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(texture.image, 0, 0);
  const values = ctx.getImageData(0, 0, width, height).data;
  return (x, z) => {
    const u = THREE.MathUtils.clamp((x - bounds.X_MIN) / (bounds.X_MAX - bounds.X_MIN), 0, 1);
    const v = THREE.MathUtils.clamp((z - bounds.Z_MIN) / (bounds.Z_MAX - bounds.Z_MIN), 0, 1);
    return values[4 * (Math.round(v * (height - 1)) * width + Math.round(u * (width - 1)))] / 255;
  };
}

function regionalHills(array, map, winter, bounds, localHeight) {
  const geometry = new THREE.PlaneGeometry(EXTENT * 2, EXTENT * 2, DIM - 1, DIM - 1);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const outside = Math.max(bounds.X_MIN - x, x - bounds.X_MAX, bounds.Z_MIN - z, z - bounds.Z_MAX, 0);
    const blend = THREE.MathUtils.smoothstep(outside, 0, 350);
    const margin = Math.min(x - bounds.X_MIN, bounds.X_MAX - x, z - bounds.Z_MIN, bounds.Z_MAX - z);
    const h = THREE.MathUtils.lerp(localHeight(x, z) - 1.5, array[i] - 800, blend);
    pos.setY(i, h - THREE.MathUtils.smoothstep(margin, 0, 200) * 120);
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ map, roughness: 1, color: 0xffffff });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWinter = { value: winter };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uWinter;')
      .replace(
        '#include <map_fragment>',
        `float forest=texture2D(map,vMapUv).r;
      vec3 obs=texture2D(uWinter,vMapUv).rgb;float luminance=dot(obs,vec3(.27,.55,.18));
      vec3 aerial=mix(vec3(.074,.104,.125),vec3(.89,.91,.91),pow(luminance,.81));
      vec3 mapped=mix(mix(vec3(.73,.78,.80),vec3(.14,.17,.17),forest),aerial,.84);
      #ifdef USE_FOG
        // At a grazing angle distant imagery compresses into stripes. Keep the relief
        // geometry unchanged and let winter air separate the valley from the piste.
        float depthFade=smoothstep(800.,4800.,vFogDepth);
        mapped=mix(mapped,vec3(.39,.50,.59),.27+.48*depthFade);
      #endif
      diffuseColor.rgb*=mapped;`,
      )
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float airPath=max(0.,vFogDepth-fogNear)/max(fogFar-fogNear,1.);
          float valleyFog=smoothstep(fogNear,fogFar,vFogDepth);
          float ridgeFog=1.-exp(-1.48*airPath);
          float haze=max(mix(valleyFog,ridgeFog,smoothstep(.34,1.,airPath)),1.-exp(-vFogDepth/2500.));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze);
        #endif`);
  };
  return new THREE.Mesh(geometry, material);
}

export async function loadLandscape(bounds, heightAt) {
  const [cover, regional, binary, groom, skyMap, localWinter, regionalWinter, ...trees] = await Promise.all(
    [
      loadTexture('winter-cover.webp'),
      loadTexture('valley-cover.webp'),
      fetch(BASE + 'changbaishan-valley.bin').then((r) => {
        if (!r.ok) throw Error('山谷高程 ' + r.status);
        return r.arrayBuffer();
      }),
      loadTexture('groom.webp'),
      loadTexture('winter-sky.webp'),
      loadTexture('wanda-winter-20240130.webp'),
      loadTexture('valley-winter-20240130.webp'),
      ...[0, 1, 2].map((i) => loadTexture('winter-tree-' + i + '.webp')),
    ],
  );
  groom.wrapS = groom.wrapT = THREE.RepeatWrapping;
  groom.anisotropy = 8;
  const extent = new THREE.Vector4(
    bounds.X_MIN,
    bounds.Z_MIN,
    bounds.X_MAX - bounds.X_MIN,
    bounds.Z_MAX - bounds.Z_MIN,
  );
  localWinter.colorSpace = regionalWinter.colorSpace = THREE.SRGBColorSpace;
  localWinter.anisotropy = regionalWinter.anisotropy = 4;
  const forestAt = coverageSampler(cover, bounds);
  // Bake soft canopy occlusion at the existing tree roots. This affects the snow
  // beneath a crown even outside the close-range directional shadow map.
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = contactCanvas.height = 1024;
  const contactCtx = contactCanvas.getContext('2d');
  contactCtx.fillStyle = '#fff';
  contactCtx.fillRect(0, 0, 1024, 1024);
  const contact = new THREE.CanvasTexture(contactCanvas);
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 48;
  const sc = stamp.getContext('2d');
  const canopy = sc.createRadialGradient(24, 24, 0, 24, 24, 24);
  canopy.addColorStop(0, 'rgba(0,0,0,0.39)');
  canopy.addColorStop(.34, 'rgba(0,0,0,0.25)');
  canopy.addColorStop(1, 'rgba(0,0,0,0)');
  sc.fillStyle = canopy;
  sc.fillRect(0, 0, 48, 48);
  const makeTerrain = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uWinter = { value: localWinter };
      sh.uniforms.uCover = { value: cover };
      sh.uniforms.uCanopy = { value: contact };
      sh.uniforms.uExtent = { value: extent };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldLand;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWorldLand=(modelMatrix*vec4(position,1.)).xyz;',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
        varying vec3 vWorldLand; uniform vec4 uExtent; uniform sampler2D uCover; uniform sampler2D uWinter; uniform sampler2D uCanopy;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 uvLand=(vWorldLand.xz-uExtent.xy)/uExtent.zw;
          float timber=texture2D(uCover,vec2(uvLand.x,1.-uvLand.y)).r;
          float distLand=distance(vWorldLand,cameraPosition);
          float dap=.50+.21*sin(vWorldLand.z*.063+sin(vWorldLand.x*.063)*1.8)+.15*cos(dot(vWorldLand.xz,vec2(.12,.14)));
          vec3 forestGround=mix(vec3(.19,.235,.235),vec3(.37,.411,.402),dap);
          vec3 localGround=mix(vec3(.99,.995,1.),forestGround,timber*(.48+.4*smoothstep(120.,670.,distLand)));
          vec3 obs=texture2D(uWinter,vec2(uvLand.x,1.-uvLand.y)).rgb;
          float lum=dot(obs,vec3(.27,.55,.18));
          vec3 january=mix(vec3(.065,.086,.098),vec3(.98,.985,.973),pow(lum,.84));
          float rootLight=texture2D(uCanopy,vec2(uvLand.x,1.-uvLand.y)).r;
          diffuseColor.rgb*=mix(localGround,january,smoothstep(55.,600.,distLand)*.91);
          diffuseColor.rgb*=mix(vec3(.89,.95,1.)*rootLight,vec3(1.),rootLight*rootLight);`,
        );
    };
  };
  const palette = trees.map((texture, idx) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const h = idx === 2 ? 9.6 : 10.2,
      w = (h * texture.image.width) / texture.image.height;
    const geom = new THREE.PlaneGeometry(w, h, 4, 3);
    geom.translate(0, h / 2, 0);
    const p = geom.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(p.getX(i)) / (w / 2),
        ny = p.getY(i) / h;
      p.setZ(i, (1 - nx * nx) * Math.sin(ny * Math.PI) * w * 0.135);
    }
    const orient = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        vec3 base=instanceMatrix[3].xyz;
        vec2 facing=normalize(cameraPosition.xz-base.xz+vec2(0.00001,0.0));
        vec2 across=vec2(facing.y,-facing.x);
        float wide=length(instanceMatrix[0].xyz),tall=length(instanceMatrix[1].xyz);
        float seed=fract(sin(dot(base.xz,vec2(.113,.169)))*43758.5);
        float crown=clamp(position.y*.1,0.,1.);
        float bow=(seed-.5)*1.42*crown*crown;
        float spread=1.+(seed-.5)*.34*sin(3.14159*crown);
        vec2 profile=across*(position.x*spread+bow)+facing*position.z;
        #ifdef USE_MAP
          if(seed>.50) vMapUv.x=1.-vMapUv.x;
        #endif
        vec3 branch=vec3(profile.x,0.,profile.y)*wide;
        branch.y=position.y*tall;
        vec4 mvPosition=modelViewMatrix*vec4(base+branch,1.);
        gl_Position=projectionMatrix*mvPosition;`,
      );
    };
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      color: idx === 2 ? 0xe1e7e4 : 0xe9ede9,
    });
    mat.onBeforeCompile = orient;
    const depth = new THREE.MeshDepthMaterial({
      map: texture,
      alphaTest: 0.38,
      depthPacking: THREE.RGBADepthPacking,
      side: THREE.DoubleSide,
    });
    depth.onBeforeCompile = orient;
    const farGeom = new THREE.PlaneGeometry(w,h,2,1);
    farGeom.translate(0,h/2,0);
    return { geom, farGeom, mat, depth };
  });
  skyMap.colorSpace = THREE.SRGBColorSpace;
  skyMap.wrapS = THREE.RepeatWrapping;
  const barkGeometry = [winterBirch(51), winterBirch(234)];
  const barkMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  function renderTrees(instances, cast, group, add) {
    const species = [[], [], []],
      bare = [[], []];
    for (const item of instances) {
      // Stable stand composition and variations in crown tint/height, shared by every camera.
      const h = Math.sin(item.p.x * 0.53 + item.p.z * 0.71) * 43758.5453;
      const r = h - Math.floor(h),
        i = r < 0.39 ? 0 : r < 0.69 ? 1 : 2;
      if (cast && i < 2 && Math.abs(Math.sin(item.p.z * 9.44)) < 0.62) {
        bare[i].push({ ...item, tint: new THREE.Color(0xf2eee7), wide: 0.88 });
        continue;
      }
      const c =
        i === 2
          ? new THREE.Color().setScalar(0.78 + r * 0.23)
          : new THREE.Color().setRGB(0.6 + r * 0.39, 0.68 + r * 0.31, 0.7 + r * 0.27);
      if (!cast) c.multiplyScalar(i === 2 ? 0.74 : 0.49 + ((r * 0.93) % 1) * 0.49);
      species[i].push({ ...item, tint: c, wide: Math.min(1.04, item.wide || 1) * (0.78 + 0.36 * r) });
    }
    for (let i = 0; i < 2; i++) add(barkGeometry[i], barkMaterial, bare[i], cast, null, group);
    for (let i = 0; i < 3; i++) {
      const v = palette[i];
      add(cast ? v.geom : v.farGeom, v.mat, species[i], cast, v.depth, group);
    }
  }
  function splitByView(instances, parent, makeNear, makeFar) {
    const cells = new Map(),
      width = 110;
    for (const item of instances) {
      const key = Math.floor(item.p.x / width) + ',' + Math.floor(item.p.z / width);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(item);
    }
    for (const items of cells.values()) {
      const center = items
        .reduce((v, p) => v.add(p.p), new THREE.Vector3())
        .multiplyScalar(1 / items.length);
      const lod = new THREE.LOD();
      lod.position.copy(center);
      const near = new THREE.Group(),
        far = new THREE.Group();
      near.position.copy(center).negate();
      far.position.copy(near.position);
      makeNear(items, near);
      makeFar(items, far);
      lod.addLevel(near, 0);
      lod.addLevel(far, 158, 0.14);
      parent.add(lod);
    }
  }
  function plant(instances, cast, group, add) {
    for (const tree of instances) {
      const radius = 4.2 * tree.scale;
      const x = (tree.p.x - radius - extent.x) * 1024 / extent.z;
      const y = (tree.p.z - radius - extent.y) * 1024 / extent.w;
      contactCtx.drawImage(stamp, x, y, 2 * radius * 1024 / extent.z, 2 * radius * 1024 / extent.w);
    }
    contact.needsUpdate = true;
    if (!cast) {
      renderTrees(instances, false, group, add);
      return;
    }
    splitByView(
      instances,
      group,
      (items, near) => renderTrees(items, true, near, add),
      (items, far) => renderTrees(items, false, far, add),
    );
  }

  return {
    forestAt,
    groom,
    skyMap,
    plant,
    splitByView,
    makeTerrain,
    hills: regionalHills(new Int16Array(binary), regional, regionalWinter, bounds, heightAt),
  };
}
