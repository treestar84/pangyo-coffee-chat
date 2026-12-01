/**
 * Exact CPU camera floor for the untransformed, metre-scale city BufferGeometries.
 * Keeps references to the already-loaded vertex/index arrays: no second download,
 * copied mesh, raycast scene, heightmap, or nearest-vertex approximation.
 *
 * The highest projected walk surface wins. Bridge decks are deliberately floors,
 * so ground-level under-bridge flight is not supported. Buildings, rails, model
 * plinths, markings and shader-clipped geometry are not walk surfaces.
 *
 * Call constrain(lastRenderedPosition, camera.position) AFTER controls/tweens and
 * BEFORE EVERY render, including orbit, presets, teleport and mode changes.
 */

const TOKEN_STRIDE = 0x1000000;
const BARY_EPS = 1e-10;
const HEIGHT_EPS = 1e-6;
const CONTACT_RETREAT = 1e-4;
const cellKey = (x, z) => `${x},${z}`;

export function isWalkSurface(metadata) {
  const name = String(metadata?.name || '');
  const collection = String(metadata?.collection || '').padStart(2, '0');
  if (metadata?.prototype || metadata?.clipPolygons?.length) return false;
  if (/model base|backdrop|marking|rail|building|facade|window/i.test(name)) return false;
  if (/regional ground/i.test(name)) return collection === '01' || collection === '04';
  return collection === '02' || collection === '03' || collection === '04';
}

/**
 * Movement vector, not a camera look vector. Positive forward is level through
 * 55 degrees down, smoothly blends downward through 70 degrees, then follows
 * the deliberate downward gaze. Looking up never climbs. backward=true returns
 * the REVERSED horizontal vector. Tiny horizontal projections fade to zero
 * instead of choosing an arbitrary yaw at a vertical singularity.
 */
export function flightDirection(forward, backward = false) {
  const x = Number.isFinite(forward?.x) ? forward.x : 0;
  const y = Number.isFinite(forward?.y) ? forward.y : 0;
  const z = Number.isFinite(forward?.z) ? forward.z : 0;
  const horizontal = Math.hypot(x, z);
  const length = Math.hypot(horizontal, y);
  if (!length) return {x: 0, y: 0, z: 0};
  const headingScale = 1 / Math.max(horizontal, length * 1e-5);
  if (backward) return {x: -x * headingScale, y: 0, z: -z * headingScale};
  const pitch = Math.atan2(-y, horizontal);
  const blend = Math.max(0, Math.min(1, (pitch * 180 / Math.PI - 55) / 15));
  const angle = Math.max(0, pitch) * blend * blend * (3 - 2 * blend);
  const horizontalScale = Math.cos(angle) * headingScale;
  return {x: x * horizontalScale, y: -Math.sin(angle), z: z * horizontalScale};
}

export class TerrainGuard {
  constructor({cellSize = 48, clearance = 2.5, outsideFloor = 0} = {}) {
    if (!(cellSize > 0) || !Number.isFinite(cellSize)) throw new RangeError('Invalid terrain cell size');
    this.cellSize = cellSize;
    this.clearance = clearance;
    this.outsideFloor = outsideFloor;
    this.sources = [];
    this.cells = new Map();
    this.bounds = {minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity};
    this.finalized = false;
    this._stamp = 0;
    this.stats = {meshes: 0, sourceTriangles: 0, indexedTriangles: 0, degenerateTriangles: 0,
      excludedMeshes: 0, cells: 0, references: 0, indexBytes: 0};
  }

  addGeometry(metadata, geometry) {
    if (!isWalkSurface(metadata)) { this.stats.excludedMeshes++; return false; }
    if (this.finalized) throw new Error('Add all terrain geometry before finalize()');
    const attribute = geometry.getAttribute?.('position') || geometry.attributes?.position;
    if (!attribute) return false;
    const array = attribute.data?.array || attribute.array;
    const stride = attribute.data?.stride || attribute.itemSize;
    const offset = attribute.offset || 0;
    const indices = geometry.index?.array || null;
    const count = Math.floor((indices?.length || attribute.count) / 3);
    if (!array || !stride) throw new TypeError('Terrain position data must be CPU-readable');
    if (this.sources.length >= 256 || count >= TOKEN_STRIDE) throw new RangeError('Terrain geometry exceeds index capacity');
    const source = {metadata, array, stride, offset, indices, count, seen: new Uint32Array(count)};
    const sourceId = this.sources.length;
    this.sources.push(source);
    this.stats.meshes++;
    this.stats.sourceTriangles += count;
    const size = this.cellSize;
    for (let triangle = 0; triangle < count; triangle++) {
      const i = triangle * 3;
      const a = (indices ? indices[i] : i) * stride + offset;
      const b = (indices ? indices[i + 1] : i + 1) * stride + offset;
      const c = (indices ? indices[i + 2] : i + 2) * stride + offset;
      const ax = array[a], az = array[a + 2], bx = array[b], bz = array[b + 2], cx = array[c], cz = array[c + 2];
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (!Number.isFinite(area) || area === 0) { this.stats.degenerateTriangles++; continue; }
      const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
      const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
      this.bounds.minX = Math.min(this.bounds.minX, minX); this.bounds.maxX = Math.max(this.bounds.maxX, maxX);
      this.bounds.minZ = Math.min(this.bounds.minZ, minZ); this.bounds.maxZ = Math.max(this.bounds.maxZ, maxZ);
      const token = sourceId * TOKEN_STRIDE + triangle;
      for (let x = Math.floor(minX / size), endX = Math.floor(maxX / size); x <= endX; x++) {
        for (let z = Math.floor(minZ / size), endZ = Math.floor(maxZ / size); z <= endZ; z++) {
          const key = cellKey(x, z);
          let entries = this.cells.get(key);
          if (!entries) { entries = []; this.cells.set(key, entries); }
          entries.push(token);
          this.stats.references++;
        }
      }
      this.stats.indexedTriangles++;
    }
    this.stats.cells = this.cells.size;
    return true;
  }

  finalize() {
    if (!this.finalized) {
      for (const [key, entries] of this.cells) this.cells.set(key, Uint32Array.from(entries));
      this.stats.indexBytes = 4 * (this.stats.references + this.stats.sourceTriangles);
      this.finalized = true;
    }
    return this;
  }

  groundHeight(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const entries = this.cells.get(cellKey(Math.floor(x / this.cellSize), Math.floor(z / this.cellSize)));
    if (!entries) return null;
    let highest = -Infinity;
    for (const token of entries) {
      const source = this.sources[Math.floor(token / TOKEN_STRIDE)];
      const i = (token & 0xffffff) * 3;
      const {array: p, stride, offset, indices} = source;
      const a = (indices ? indices[i] : i) * stride + offset;
      const b = (indices ? indices[i + 1] : i + 1) * stride + offset;
      const c = (indices ? indices[i + 2] : i + 2) * stride + offset;
      const ax = p[a], az = p[a + 2], bx = p[b], bz = p[b + 2], cx = p[c], cz = p[c + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      const w = 1 - u - v;
      if (u >= -BARY_EPS && v >= -BARY_EPS && w >= -BARY_EPS) {
        const height = u * p[a + 1] + v * p[b + 1] + w * p[c + 1];
        if (height > highest) highest = height;
      }
    }
    return highest === -Infinity ? null : highest;
  }

  /** Visit ALL cells touched by the segment, including both sides of corners.
   * Clipping traversal to the model AABB makes huge outside overview moves cheap.
   * This is grid traversal, not sampling: arbitrarily narrow faces remain visible.
   */
  _visitSegmentCells(x0, z0, x1, z1, visit) {
    const dx = x1 - x0, dz = z1 - z0;
    const bounds = this.bounds;
    let enter = 0, leave = 1;
    for (const [start, delta, min, max] of [[x0, dx, bounds.minX, bounds.maxX], [z0, dz, bounds.minZ, bounds.maxZ]]) {
      if (delta === 0) { if (start < min || start > max) return; }
      else {
        let a = (min - start) / delta, b = (max - start) / delta;
        if (a > b) [a, b] = [b, a];
        enter = Math.max(enter, a); leave = Math.min(leave, b);
        if (leave < enter) return;
      }
    }
    if (!Number.isFinite(enter) || !Number.isFinite(leave)) return;
    const size = this.cellSize;
    let x = Math.floor((x0 + dx * enter) / size), z = Math.floor((z0 + dz * enter) / size);
    const stepX = Math.sign(dx), stepZ = Math.sign(dz);
    const deltaX = dx ? size / Math.abs(dx) : Infinity, deltaZ = dz ? size / Math.abs(dz) : Infinity;
    let nextX = dx ? ((x + (stepX > 0 ? 1 : 0)) * size - x0) / dx : Infinity;
    let nextZ = dz ? ((z + (stepZ > 0 ? 1 : 0)) * size - z0) / dz : Infinity;
    const emit = (gx, gz) => { const entries = this.cells.get(cellKey(gx, gz)); if (entries) visit(entries); };
    emit(x, z);
    while (Math.min(nextX, nextZ) <= leave + 1e-13) {
      if (Math.abs(nextX - nextZ) <= 1e-13) {
        emit(x + stepX, z); emit(x, z + stepZ);
        x += stepX; z += stepZ; nextX += deltaX; nextZ += deltaZ;
      } else if (nextX < nextZ) { x += stepX; nextX += deltaX; }
      else { z += stepZ; nextZ += deltaZ; }
      emit(x, z);
    }
  }

  /**
   * Mutates/returns proposed. Smooth ramps lift Y only. A cliff/bridge that would
   * require an enormous instantaneous climb stops XZ just before first contact.
   * Every accepted straight swept segment is above every intersected face.
   * An already-invalid previous position is first treated as vertically repaired;
   * no algorithm can make an unsafe historical position retroactively safe.
   * Outside real geometry, the only floor is outsideFloor + clearance. Leaving
   * the model is allowed; low re-entry still goes through the exact swept test.
   */
  constrain(previous, proposed, clearance = this.clearance) {
    if (!Number.isFinite(clearance) || clearance < 0) throw new RangeError('Invalid camera clearance');
    if (![proposed.x, proposed.y, proposed.z].every(Number.isFinite)) throw new TypeError('Camera position must be finite');
    const fallback = this.outsideFloor + clearance;
    const x0 = Number.isFinite(previous?.x) ? previous.x : proposed.x;
    const z0 = Number.isFinite(previous?.z) ? previous.z : proposed.z;
    const initialFloor = this.groundHeight(x0, z0);
    const y0 = Math.max(Number.isFinite(previous?.y) ? previous.y : proposed.y, (initialFloor ?? this.outsideFloor) + clearance, fallback);
    const x1 = proposed.x, z1 = proposed.z, dx = x1 - x0, dz = z1 - z0;
    const y1 = Math.max(proposed.y, fallback), dy = y1 - y0;
    let requiredY = y1, highestFloor = fallback, firstContact = 1;
    if (dx || dz) {
      this._stamp = (this._stamp + 1) >>> 0;
      if (!this._stamp) { for (const s of this.sources) s.seen.fill(0); this._stamp = 1; }
      const stamp = this._stamp;
      this._visitSegmentCells(x0, z0, x1, z1, entries => {
        for (const token of entries) {
          const source = this.sources[Math.floor(token / TOKEN_STRIDE)];
          const triangle = token & 0xffffff;
          if (source.seen[triangle] === stamp) continue;
          source.seen[triangle] = stamp;
          const i = triangle * 3;
          const {array: p, stride, offset, indices} = source;
          const a = (indices ? indices[i] : i) * stride + offset;
          const b = (indices ? indices[i + 1] : i + 1) * stride + offset;
          const c = (indices ? indices[i + 2] : i + 2) * stride + offset;
          const ax = p[a], az = p[a + 2], bx = p[b], bz = p[b + 2], cx = p[c], cz = p[c + 2];
          const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
          const u0 = ((bz - cz) * (x0 - cx) + (cx - bx) * (z0 - cz)) / det;
          const v0 = ((cz - az) * (x0 - cx) + (ax - cx) * (z0 - cz)) / det;
          const du = ((bz - cz) * dx + (cx - bx) * dz) / det;
          const dv = ((cz - az) * dx + (ax - cx) * dz) / det;
          const baryStart = [u0, v0, 1 - u0 - v0], baryDelta = [du, dv, -du - dv];
          let lo = 0, hi = 1;
          for (let component = 0; component < 3; component++) {
            const start = baryStart[component], change = baryDelta[component];
            if (change === 0) { if (start < -BARY_EPS) { hi = -1; break; } }
            else if (change > 0) lo = Math.max(lo, (-BARY_EPS - start) / change);
            else hi = Math.min(hi, (-BARY_EPS - start) / change);
          }
          if (lo > hi) continue;
          const h0 = u0 * p[a + 1] + v0 * p[b + 1] + (1 - u0 - v0) * p[c + 1] + clearance;
          const dh = du * (p[a + 1] - p[c + 1]) + dv * (p[b + 1] - p[c + 1]);
          const floorLo = h0 + dh * lo, floorHi = h0 + dh * hi;
          highestFloor = Math.max(highestFloor, floorLo, floorHi);
          // On each projected triangle interval the floor is affine. The ratio
          // (floor(t)-startY)/t is monotone, so its endpoint maxima are exact.
          if (lo > 0) requiredY = Math.max(requiredY, y0 + (floorLo - y0) / lo);
          if (hi > 0) requiredY = Math.max(requiredY, y0 + (floorHi - y0) / hi);
          const deficitLo = floorLo - (y0 + dy * lo), deficitHi = floorHi - (y0 + dy * hi);
          if (deficitLo > HEIGHT_EPS) firstContact = Math.min(firstContact, lo);
          else if (deficitHi > HEIGHT_EPS) {
            firstContact = Math.min(firstContact, lo + (hi - lo) * Math.max(0, -deficitLo) / (deficitHi - deficitLo));
          }
        }
      });
      if (requiredY > Math.max(y0, y1, highestFloor) + Math.max(clearance, 0.01)) {
        const t = Math.max(0, firstContact - CONTACT_RETREAT / Math.hypot(dx, dz));
        proposed.x = x0 + dx * t; proposed.z = z0 + dz * t;
        proposed.y = y0 + dy * t;
      } else proposed.y = requiredY > y1 ? requiredY + HEIGHT_EPS : y1;
    } else proposed.y = y1;
    const floor = this.groundHeight(proposed.x, proposed.z);
    proposed.y = Math.max(proposed.y, (floor ?? this.outsideFloor) + clearance, fallback);
    return proposed;
  }
}
