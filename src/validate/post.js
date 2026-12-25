import * as THREE from 'three';

// 雪瞰 · one post-processing pass for the mountain page.
// The frame renders into a multisampled half-float target, then a small chain adds:
//   bloom (threshold → ¼-res blur), tilt-shift (½-res soft copy mixed in away from a focus band),
//   radial speed blur, vignette and film grain, and finally tone mapping + output colour space.
const quad = new THREE.PlaneGeometry(2, 2);
const vert = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

function pass(fragmentShader, uniforms) {
  const material = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(quad, material));
  return { material, scene, uniforms };
}

export function createPost(renderer, { reduced = false, mobile = false } = {}) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const cap = renderer.capabilities;
  const hasHF = cap.isWebGL2
    ? (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))
    : renderer.extensions.has('EXT_color_buffer_half_float');
  const rtType = hasHF ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const opts = { type: rtType, depthBuffer: false };
  // Mobile WebGL (especially iOS Safari & WeChat WebView) can OOM or render black on 4x MSAA HalfFloat FBOs.
  const main = new THREE.WebGLRenderTarget(1, 1, { type: rtType, samples: (!mobile && cap.isWebGL2) ? 4 : 0 });
  const half = [new THREE.WebGLRenderTarget(1, 1, opts), new THREE.WebGLRenderTarget(1, 1, opts)];
  const quarter = [new THREE.WebGLRenderTarget(1, 1, opts), new THREE.WebGLRenderTarget(1, 1, opts)];

  const bright = pass(`varying vec2 vUv;uniform sampler2D src;uniform float threshold;
    void main(){vec3 c=texture2D(src,vUv).rgb;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(threshold,threshold*1.6,l),1.);}`,
    { src: { value: null }, threshold: { value: 1 } });
  const copy = pass(`varying vec2 vUv;uniform sampler2D src;void main(){gl_FragColor=texture2D(src,vUv);}`, { src: { value: null } });
  const blur = pass(`varying vec2 vUv;uniform sampler2D src;uniform vec2 step;
    void main(){vec4 c=texture2D(src,vUv)*.227;
      c+=(texture2D(src,vUv+step*1.385)+texture2D(src,vUv-step*1.385))*.316;
      c+=(texture2D(src,vUv+step*3.231)+texture2D(src,vUv-step*3.231))*.070;gl_FragColor=c;}`,
    { src: { value: null }, step: { value: new THREE.Vector2() } });
  const grade = pass(`varying vec2 vUv;
    uniform sampler2D scene;uniform sampler2D soft;uniform sampler2D glow;
    uniform float bloom,tilt,focus,band,speed,vignette,grain,time,aspect,night,sunGlow,contrast,sat,split,expo;uniform vec2 sunUv;
    float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec3 c=texture2D(scene,vUv).rgb;
      // Radial speed blur towards the centre of travel.
      if(speed>.001){
        // Only the rim streaks; the line of sight in the middle stays sharp.
        vec2 dir=vUv-vec2(.5,.46);float rim=smoothstep(.18,.62,length(dir*vec2(aspect,1.)));
        vec2 d=dir*speed*.011;vec3 acc=c;for(int i=1;i<8;i++)acc+=texture2D(scene,vUv-d*float(i)).rgb;c=mix(c,acc/8.,rim);}
      // Tilt-shift: blend in the soft copy outside a horizontal focus band (miniature look).
      float off=smoothstep(band,band+.32,abs(vUv.y-focus));c=mix(c,texture2D(soft,vUv).rgb,off*tilt);
      c+=texture2D(glow,vUv).rgb*bloom;
      // Low-sun glare: a hot core, a wide warm halo, a thin horizontal streak and two faint ghosts.
      if(sunGlow>.001){
        vec2 q=(vUv-sunUv)*vec2(aspect,1.);float r=length(q);
        vec3 g=vec3(1.,.82,.6)*(exp(-r*38.)*2.2+exp(-r*7.)*.42+exp(-r*2.2)*.12);
        g+=vec3(1.,.7,.45)*exp(-abs(q.y)*140.)*exp(-abs(q.x)*2.6)*.35;
        vec2 gh=vec2(.5)-(sunUv-vec2(.5));
        g+=vec3(.55,.75,1.)*smoothstep(.06,.0,length((vUv-mix(sunUv,gh,.62))*vec2(aspect,1.)))*.10;
        g+=vec3(1.,.6,.4)*smoothstep(.11,.07,length((vUv-mix(sunUv,gh,1.25))*vec2(aspect,1.)))*.06;
        c+=g*sunGlow;
      }
      vec2 q=(vUv-.5)*vec2(aspect,1.);float v=smoothstep(1.25,.25,length(q));c*=mix(1.,v,vignette)*expo;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // Display-space punch: saturation, then a gentle S-curve around mid grey.
      {vec3 g=gl_FragColor.rgb;float l=dot(g,vec3(.2126,.7152,.0722));g=mix(vec3(l),g,sat);g=clamp(g,0.,1.);g=mix(g,g*g*(3.-2.*g),contrast);
       // Split toning (the dusk selection page's palette): shade leans blue, highlights lean warm.
       if(split>.001){float y=dot(g,vec3(.2126,.7152,.0722));vec3 sh=vec3(-.045,-.005,.075)*(1.-smoothstep(.0,.62,y)),hi=vec3(.05,.012,-.05)*smoothstep(.45,1.,y);g=clamp(g+(sh+hi)*split,0.,1.);}
       gl_FragColor.rgb=g;}
      gl_FragColor.rgb+=(hash(vUv*vec2(1931.,1117.)+time)-.5)*grain;
    }`,
    { scene: { value: null }, soft: { value: null }, glow: { value: null }, bloom: { value: .3 }, tilt: { value: 0 }, focus: { value: .5 }, band: { value: .12 },
      speed: { value: 0 }, vignette: { value: .3 }, grain: { value: .03 }, time: { value: 0 }, aspect: { value: 1 }, night: { value: 0 }, sunGlow: { value: 0 }, contrast: { value: 0 }, sat: { value: 1 }, split: { value: 0 }, expo: { value: 1 }, sunUv: { value: new THREE.Vector2(.5, .5) } });
  grade.material.toneMapped = true;

  // Values ease towards their targets so modes cross-fade instead of popping.
  const target = { bloom: .3, threshold: 1.15, tilt: 0, focus: .5, band: .12, speed: 0, vignette: .3, grain: .03, sunGlow: 0, contrast: 0, sat: 1, split: 0, expo: 1 };
  const current = { ...target };
  const size = new THREE.Vector2();
  let last = performance.now(), enabled = true;

  function resize() {
    renderer.getDrawingBufferSize(size);
    if (main.width === size.x && main.height === size.y) return;
    main.setSize(size.x, size.y);
    half.forEach(t => t.setSize(Math.max(1, size.x >> 1), Math.max(1, size.y >> 1)));
    quarter.forEach(t => t.setSize(Math.max(1, size.x >> 2), Math.max(1, size.y >> 2)));
  }
  function draw(p, out) { renderer.setRenderTarget(out); renderer.render(p.scene, camera); }

  return {
    get target() { return main; },
    set(values) { Object.assign(target, values); },
    /** Where the sun sits on screen (0..1 uv); its strength eases through set({sunGlow}). */
    sun(x, y) { grade.uniforms.sunUv.value.set(x, y); },
    get enabled() { return enabled; }, set enabled(v) { enabled = v; },
    /** Start a frame: everything until end() lands in the post target. */
    begin() { if (!enabled) { renderer.setRenderTarget(null); return; } resize(); renderer.setRenderTarget(main); },
    end() {
      if (!enabled) return;
      const now = performance.now(), k = 1 - Math.exp(-(now - last) / 1000 * 6); last = now;
      for (const key in target) current[key] += (target[key] - current[key]) * k;
      // Soft copy (½ res): tilt-shift source (skip when tilt-shift is inactive).
      if (current.tilt > 0.001) {
        copy.uniforms.src.value = main.texture; draw(copy, half[0]);
        blur.uniforms.src.value = half[0].texture; blur.uniforms.step.value.set(1.6 / half[0].width, 0); draw(blur, half[1]);
        blur.uniforms.src.value = half[1].texture; blur.uniforms.step.value.set(0, 1.6 / half[0].height); draw(blur, half[0]);
      }
      // Bloom (¼ res): single pass on mobile, two passes on desktop.
      if (current.bloom > 0.001) {
        bright.uniforms.src.value = main.texture; bright.uniforms.threshold.value = current.threshold; draw(bright, quarter[0]);
        const radii = mobile ? [1.5] : [1, 2.2];
        for (const r of radii) {
          blur.uniforms.src.value = quarter[0].texture; blur.uniforms.step.value.set(r / quarter[0].width, 0); draw(blur, quarter[1]);
          blur.uniforms.src.value = quarter[1].texture; blur.uniforms.step.value.set(0, r / quarter[0].height); draw(blur, quarter[0]);
        }
      }
      const u = grade.uniforms;
      u.scene.value = main.texture; u.soft.value = half[0].texture; u.glow.value = quarter[0].texture;
      u.bloom.value = current.bloom; u.tilt.value = current.tilt; u.focus.value = current.focus; u.band.value = current.band;
      u.speed.value = reduced ? 0 : current.speed; u.sunGlow.value = current.sunGlow; u.contrast.value = current.contrast; u.sat.value = current.sat; u.split.value = current.split; u.expo.value = current.expo; u.vignette.value = current.vignette; u.grain.value = current.grain;
      u.time.value = reduced ? 0 : (now % 10000) / 1000; u.aspect.value = size.x / Math.max(1, size.y);
      draw(grade, null);
    },
    /** Compile the chain ahead of the first frame. */
    warm() { return Promise.all([bright, copy, blur, grade].map(p => renderer.compileAsync(p.scene, camera))).catch(() => {}); },
  };
}
