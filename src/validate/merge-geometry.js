import * as THREE from 'three';

// Batch locally-built meshes sharing the same material and vertex attributes.
export function mergeGeometries(parts) {
  const merged = new THREE.BufferGeometry();
  const count = parts.reduce((sum, part) => sum + part.getAttribute('position').count, 0);
  for (const [name, reference] of Object.entries(parts[0].attributes)) {
    const combined = new Float32Array(count * reference.itemSize);
    let offset = 0;
    for (const part of parts) {
      const attribute = part.getAttribute(name);
      combined.set(attribute.array, offset);
      offset += attribute.array.length;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(combined, reference.itemSize));
  }
  if (parts.some(part => part.index)) {
    const indexCount = parts.reduce((sum, part) => sum + (part.index || part.attributes.position).count, 0);
    const indices = count > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let start = 0, cursor = 0;
    for (const part of parts) {
      const n = part.index ? part.index.count : part.attributes.position.count;
      for (let i = 0; i < n; i++) indices[cursor++] = start + (part.index ? part.index.getX(i) : i);
      start += part.attributes.position.count;
    }
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return merged;
}

