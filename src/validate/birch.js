import * as THREE from 'three';

// A leafless birch has individually visible leaders and dark bark below the rime.
export function winterBirch(seed) {
  const pos = [],
    color = [],
    index = [];
  let state = seed;
  const rnd = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const trunk = new THREE.Color(0x645c54),
    pale = new THREE.Color(0xb2b0a1),
    frost = new THREE.Color(0xd5d9d5);
  function segment(a, b, ra, rb, iced) {
    const axis = b.clone().sub(a).normalize(),
      u = axis
        .clone()
        .cross(v(0.92, 0.12, 0.25))
        .normalize(),
      w = axis.clone().cross(u);
    const sides = ra > 0.13 ? 7 : ra > 0.052 ? 5 : 3,
      first = pos.length / 3;
    for (const [p, r] of [
      [a, ra],
      [b, rb],
    ]) {
      for (let k = 0; k < sides; k++) {
        const angle = (k / sides) * 2 * Math.PI,
          normal = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(w, Math.sin(angle));
        const point = p.clone().addScaledVector(normal, r);
        pos.push(point.x, point.y, point.z);
        const c = trunk
          .clone()
          .lerp(pale, 0.35 + 0.27 * normal.x)
          .lerp(frost, iced * (0.37 + 0.52 * Math.max(0, normal.y) + 0.08 * normal.z));
        color.push(c.r, c.g, c.b);
      }
    }
    for (let k = 0; k < sides; k++) {
      const a = first + k,
        b = first + ((k + 1) % sides);
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  function branch(from, dir, length, r, level) {
    const bend = v((rnd() - 0.5) * 0.39, 0.13 + rnd() * 0.24, (rnd() - 0.5) * 0.39);
    const mid = from.clone().addScaledVector(dir, length * 0.46);
    const next = dir.clone().add(bend).normalize(),
      end = mid.clone().addScaledVector(next, length * 0.54);
    segment(from, mid, r, r * 0.72, 0.9 - level * 0.19);
    segment(mid, end, r * 0.72, r * 0.41, 0.96 - level * 0.18);
    if (level === 0) return;
    branch(
      end,
      next
        .clone()
        .add(v((rnd() - 0.5) * 0.5, 0.1, (rnd() - 0.5) * 0.5))
        .normalize(),
      length * (0.55 + rnd() * 0.18),
      r * 0.53,
      level - 1,
    );
    const angle = rnd() * 6.28;
    branch(
      mid,
      next
        .clone()
        .add(v(Math.cos(angle) * 0.75, 0.1, Math.sin(angle) * 0.75))
        .normalize(),
      length * (0.55 + rnd() * 0.19),
      r * 0.46,
      level - 1,
    );
    if (level > 1)
      branch(
        end,
        next
          .clone()
          .add(v(-Math.sin(angle) * 0.75, 0.18, Math.cos(angle) * 0.75))
          .normalize(),
        length * 0.58,
        r * 0.38,
        level - 1,
      );
  }
  for (let leader = 0; leader < (seed % 2 ? 2 : 1); leader++) {
    let a = v(leader * 0.13, 0, -leader * 0.12);
    const drift = v((rnd() - 0.5) * 0.26, 1, (rnd() - 0.5) * 0.26);
    for (let i = 0; i < 8; i++) {
      const b = a
        .clone()
        .addScaledVector(drift, 1.19)
        .add(v((rnd() - 0.5) * 0.22, 0, (rnd() - 0.5) * 0.22));
      segment(a, b, 0.16 * (1 - i / 8) + 0.012, 0.16 * (1 - (i + 1) / 8) + 0.012, i * 0.065);
      if (i >= 2) {
        const th = i * 2.399 + leader * 2.5 + rnd() * 0.7;
        for (let k = 0; k < 2; k++) {
          const an = th + k * 2.87;
          const d = v(Math.cos(an) * (0.85 + rnd() * 0.36), 0.66 + rnd() * 0.36, Math.sin(an)).normalize();
          branch(
            b,
            d,
            (1.5 + 1.25 * Math.sin(((i - 1) / 8) * Math.PI)) * (0.89 + rnd() * 0.24),
            0.065 * (1 - i * 0.055),
            3,
          );
        }
      }
      a = b;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
