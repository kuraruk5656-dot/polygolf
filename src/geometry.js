// ============================================================================
// geometry.js - 2D/3D幾何学判定・ポリゴン衝突判定・盤面スナップモジュール
// 依存先: three のみ（DOM / ゲーム状態配列 / PRNG 非依存）
// ============================================================================

import * as THREE from 'three';

const M = Math;
const PI = M.PI;
const round = M.round;
const abs = M.abs;
const min = M.min;
const max = M.max;

const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * 2次元ユークリッド距離
 */
export const hypot2D = (dx, dz) => M.sqrt(dx * dx + dz * dz);

/**
 * メッシュのローカル頂点群をワールド座標（Vector3配列）へ変換して取得する
 * @param {THREE.Object3D} mesh
 * @returns {THREE.Vector3[]}
 */
export function getPanelVertices(mesh) {
  mesh.updateMatrixWorld();
  return mesh.userData.localPoints.map(p => V3(p.x, p.y, 0).applyMatrix4(mesh.matrixWorld));
}

/**
 * 対称移動（鏡映）完了後のパネル姿勢と表裏反転を計算する（[P1-1]対応）
 * XZ平面内の対称軸まわりで PI 回転したクォータニオン（endQuat）を求めつつ、
 * local Z反転（scale.z *= -1）により法線・厚み方向を切り替える。
 * 押し出し本体・縁リボンのワールドY高さ補正は strictSnap() 内の syncPanelSurfaceHeight() が担当する。
 *
 * @param {THREE.Quaternion} currentQuat 現在のクォータニオン
 * @param {THREE.Vector3} currentScale 現在のスケール
 * @param {THREE.Vector3} axisVec 対称軸ベクトル（XZ平面上の単位ベクトル）
 * @returns {{ endQuat: THREE.Quaternion, endScale: THREE.Vector3 }}
 */
export function computeMirrorTransform(currentQuat, currentScale, axisVec) {
  const qMirror = new THREE.Quaternion().setFromAxisAngle(axisVec, PI);
  const endQuat = currentQuat.clone().premultiply(qMirror);
  const endScale = currentScale.clone();
  endScale.z *= -1;
  return { endQuat, endScale };
}

/**
 * カード移動（平行移動・回転移動・対称移動）の確定前プレビュー／実行用の変換結果と有効性を算出する
 * @param {THREE.Object3D} targetPanel
 * @param {object} cardData
 * @param {{ pendingVec?: THREE.Vector3|null, rotCenter?: THREE.Vector3|null, selectedRotDir?: string|null, blockers?: THREE.Object3D[]|null }} [params]
 */
export function computeCardMoveTransform(targetPanel, cardData, params = {}) {
  const {
    pendingVec = null,
    rotCenter = null,
    selectedRotDir = null,
    blockers = null,
  } = params;
  const startPos = targetPanel.position.clone();
  const startQuat = targetPanel.quaternion.clone();
  const startScale = targetPanel.scale.clone();
  const endPos = startPos.clone();
  const endQuat = startQuat.clone();
  let endScale = null;
  let rotAngle = 0;
  let rotAxis = null;

  if (cardData.type === 'translate' && pendingVec) {
    endPos.add(pendingVec);
  } else if (cardData.type === 'rotate' && rotCenter && selectedRotDir) {
    rotAngle = cardData.angle === 180
      ? (selectedRotDir === 'cw' ? -PI : PI)
      : (selectedRotDir === 'cw' ? -PI / 2 : PI / 2);
    rotAxis = V3(0, 1, 0);
    endPos.copy(startPos).sub(rotCenter).applyAxisAngle(rotAxis, rotAngle).add(rotCenter);
    endQuat.premultiply(new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle));
  } else if (cardData.type === 'reflect' && rotCenter) {
    rotAxis = cardData.axisType === '-'
      ? V3(1, 0, 0)
      : cardData.axisType === '|'
        ? V3(0, 0, 1)
        : cardData.axisType === '/'
          ? V3(1, 0, -1).normalize()
          : V3(1, 0, 1).normalize();
    rotAngle = PI;
    const qMirror = new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle);
    endPos.copy(startPos).sub(rotCenter).applyQuaternion(qMirror).add(rotCenter);
    const mirrored = computeMirrorTransform(startQuat, startScale, rotAxis);
    endQuat.copy(mirrored.endQuat);
    endScale = mirrored.endScale;
  }

  let outOfBounds = false;
  let isSamePlacement = false;
  let hasCollision = false;

  if (Array.isArray(blockers)) {
    const testPanel = targetPanel.clone();
    testPanel.position.copy(endPos);
    testPanel.quaternion.copy(endQuat);
    if (endScale) testPanel.scale.copy(endScale);
    testPanel.updateMatrixWorld();
    const arcOutOfBounds = !cardData.hasPierce
      && cardData.type === 'rotate'
      && cardData.angle === 180
      && rotCenter
      && selectedRotDir
      && doesRotationArcExitBoard(targetPanel, rotCenter, rotAngle, 10);
    outOfBounds = arcOutOfBounds || getPanelVertices(testPanel).some(
      v => round(v.x) < -10 || round(v.x) > 10 || round(v.z) < -10 || round(v.z) > 10
    );
    isSamePlacement = isSamePolygonPlacement(targetPanel, endPos, endQuat, endScale);
    if (!outOfBounds && !isSamePlacement) {
      if (cardData.hasPierce) {
        hasCollision = checkFinalOverlap(targetPanel, endPos, endQuat, blockers, false, endScale);
      } else {
        hasCollision = cardData.type === 'reflect'
          ? checkReflectCollision(targetPanel, rotCenter, cardData.axisType, blockers)
          : checkSweepCollision(targetPanel, startPos, endPos, startQuat, endQuat, blockers, rotCenter, rotAxis, rotAngle);
      }
    }
  }

  return {
    startPos,
    startQuat,
    startScale,
    endPos,
    endQuat,
    endScale,
    rotAngle,
    rotAxis,
    outOfBounds,
    isSamePlacement,
    hasCollision,
    isValid: !outOfBounds && !isSamePlacement && !hasCollision,
  };
}

/**
 * 図形メッシュが盤面範囲 [-limit, limit] 内に収まるよう平行移動クランプする
 * @param {THREE.Object3D} mesh
 * @param {number} [limit=10]
 */
export function clampMeshToGrid(mesh, limit = 10) {
  mesh.updateMatrixWorld(true);
  const verts = getPanelVertices(mesh);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  verts.forEach(v => {
    minX = min(minX, v.x);
    maxX = max(maxX, v.x);
    minZ = min(minZ, v.z);
    maxZ = max(maxZ, v.z);
  });

  const shiftX = minX < -limit ? -limit - minX : (maxX > limit ? limit - maxX : 0);
  const shiftZ = minZ < -limit ? -limit - minZ : (maxZ > limit ? limit - maxZ : 0);
  mesh.position.x = round(mesh.position.x + shiftX);
  mesh.position.z = round(mesh.position.z + shiftZ);
  mesh.updateMatrixWorld(true);
}

/**
 * メッシュの回転を 90° (PI/2) 単位にスナップする
 * @param {THREE.Object3D} mesh
 */
export function snapRotation(mesh) {
  const e = new THREE.Euler().setFromQuaternion(mesh.quaternion, 'YXZ');
  const step = PI / 2;
  e.set(round(e.x / step) * step, round(e.y / step) * step, round(e.z / step) * step);
  mesh.quaternion.setFromEuler(e);
}

/**
 * メッシュの位置を整数格子点へ、回転を 90° 単位へ厳密スナップする
 * @param {THREE.Object3D} mesh
 */
export function strictSnap(mesh) {
  mesh.position.set(round(mesh.position.x), 0, round(mesh.position.z));
  snapRotation(mesh);
  mesh.updateMatrixWorld(true);
  syncPanelSurfaceHeight(mesh);
}

/**
 * パネルの押し出し本体・縁リボン（rimRibbon）が、姿勢（鏡像による scale.z 反転を含む）に関わらず
 * 常に床上（本体上面 y=0、リボンは y=+surfaceHeight）に位置するよう補正する（[P1-24]）。
 * ローカルZ方向のワールドY成分（matrixWorld.elements[9]）の符号で、押し出し方向の上下を判定する。
 */
export function syncPanelSurfaceHeight(mesh) {
  const rim = mesh?.userData?.rimRibbon;
  if (!rim) return;
  mesh.updateMatrixWorld(true);
  const dYdZ = mesh.matrixWorld.elements[9];
  if (abs(dYdZ) < 1e-6) return;
  const depth = mesh.geometry?.parameters?.options?.depth ?? 0.3;
  const rimHeight = rim.userData.surfaceHeight ?? 0.34;
  // 押し出しが上向き（dYdZ > 0）になる姿勢では、本体を depth 分だけ下げて床下側に収める
  mesh.position.y = dYdZ > 0 ? -depth * dYdZ : 0;
  rim.position.z = (rimHeight - mesh.position.y) / dYdZ;
  mesh.updateMatrixWorld(true);
}

/**
 * 2つの線分 (p1-p2) と (q1-q2) が端点以外で交差するか判定する
 */
export function doLineSegmentsIntersect(p1, p2, q1, q2) {
  const ccw = (a, b, c) => (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
  const d1 = ccw(p1, p2, q1);
  const d2 = ccw(p1, p2, q2);
  const d3 = ccw(q1, q2, p1);
  const d4 = ccw(q1, q2, p2);
  return (
    ((d1 > 1e-4 && d2 < -1e-4) || (d1 < -1e-4 && d2 > 1e-4)) &&
    ((d3 > 1e-4 && d4 < -1e-4) || (d3 < -1e-4 && d4 > 1e-4))
  );
}

/**
 * 点 pt が多角形 poly の厳密な内部（辺上・頂点上を除く）にあるか判定する
 */
export function isPointStrictlyInsidePolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    if (
      abs((yj - yi) * (pt.x - xi) - (xj - xi) * (pt.y - yi)) < 1e-4 &&
      pt.x >= min(xi, xj) - 1e-4 &&
      pt.x <= max(xi, xj) + 1e-4 &&
      pt.y >= min(yi, yj) - 1e-4 &&
      pt.y <= max(yi, yj) + 1e-4
    ) {
      return false;
    }

    if ((yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// ---- 多角形の面積交差判定（耳切り法による三角形分割 ＋ 分離軸定理 SAT）-------------

const SNAP_EPS = 1e-6;
const GEOM_EPS = 1e-5;
const ANGLE_EPS = 1e-8;

const snapIfLattice = v => {
  const r = round(v);
  if (abs(v - r) < SNAP_EPS) return r === 0 ? 0 : r;
  return v === 0 ? 0 : v;
};

const getPanelPoly2D = (mesh, roundMode = 'lattice') =>
  getPanelVertices(mesh).map(v => (
    roundMode === 'round'
      ? V2(round(v.x) || 0, round(v.z) || 0)
      : V2(snapIfLattice(v.x), snapIfLattice(v.z))
  ));

const polyArea2 = pts => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
};

const cross2 = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** 点 p が反時計回り三角形 (a,b,c) の内部（boundaryTol <= 0）または厳密内部（boundaryTol > 0）にあるか */
function pointBlocksEar(p, a, b, c, boundaryTol = -GEOM_EPS) {
  const same = q => abs(p.x - q.x) < GEOM_EPS && abs(p.y - q.y) < GEOM_EPS;
  if (same(a) || same(b) || same(c)) return false;
  return cross2(a, b, p) >= boundaryTol && cross2(b, c, p) >= boundaryTol && cross2(c, a, p) >= boundaryTol;
}

/**
 * 単純多角形（凸・凹）を耳切り法で三角形分割する。頂点の巻き方向は問わない。
 * 同一直線上の頂点・連続重複頂点は面積ゼロの三角形を作らず除去する。
 * @returns {{x:number,y:number}[][]} 反時計回り三角形の配列
 */
export function triangulatePolygon(poly) {
  const raw = [];
  for (const p of poly || []) {
    const prev = raw[raw.length - 1];
    if (!prev || abs(p.x - prev.x) >= GEOM_EPS || abs(p.y - prev.y) >= GEOM_EPS) {
      raw.push({ x: p.x, y: p.y });
    }
  }
  if (raw.length >= 2 && abs(raw[0].x - raw[raw.length - 1].x) < GEOM_EPS && abs(raw[0].y - raw[raw.length - 1].y) < GEOM_EPS) {
    raw.pop();
  }
  let pts = raw;
  if (pts.length < 3) return [];
  if (polyArea2(pts) < 0) pts = pts.reverse();

  const tryClipEar = boundaryTol => {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const cur = pts[i];
      const next = pts[(i + 1) % n];
      const cr = cross2(prev, cur, next);
      if (abs(cr) < GEOM_EPS) {
        pts.splice(i, 1);
        return true;
      }
      if (cr < 0) continue;
      let isEar = true;
      for (let j = 0; j < n; j++) {
        if (j === i || j === (i - 1 + n) % n || j === (i + 1) % n) continue;
        if (pointBlocksEar(pts[j], prev, cur, next, boundaryTol)) {
          isEar = false;
          break;
        }
      }
      if (isEar) {
        tris.push([prev, cur, next]);
        pts.splice(i, 1);
        return true;
      }
    }
    return false;
  };

  const tris = [];
  let guard = pts.length * pts.length + 16;
  while (pts.length > 3 && guard-- > 0) {
    if (tryClipEar(-GEOM_EPS)) continue;
    if (tryClipEar(GEOM_EPS)) continue;
    // 数値誤差で耳が見つからない場合も凹頂点を外側へ切り落とさないよう凸頂点を優先する
    const n2 = pts.length;
    let convexIdx = -1;
    for (let i = 0; i < n2; i++) {
      if (cross2(pts[(i - 1 + n2) % n2], pts[i], pts[(i + 1) % n2]) > GEOM_EPS) {
        convexIdx = i;
        break;
      }
    }
    if (convexIdx < 0) break;
    tris.push([pts[(convexIdx - 1 + n2) % n2], pts[convexIdx], pts[(convexIdx + 1) % n2]]);
    pts.splice(convexIdx, 1);
  }
  if (pts.length === 3 && abs(cross2(pts[0], pts[1], pts[2])) >= GEOM_EPS) {
    tris.push(cross2(pts[0], pts[1], pts[2]) > 0 ? pts : [pts[0], pts[2], pts[1]]);
  }
  return tris.filter(t => abs(cross2(t[0], t[1], t[2])) >= GEOM_EPS);
}

const triEdgeNormals = tri => [
  [-(tri[1].y - tri[0].y), tri[1].x - tri[0].x],
  [-(tri[2].y - tri[1].y), tri[2].x - tri[1].x],
  [-(tri[0].y - tri[2].y), tri[0].x - tri[2].x],
];

/**
 * 2つの凸点集合が指定法線群の少なくとも1軸上で分離されているか（接触許容時は margin > 0）判定する
 */
function hasSeparatingAxis(ptsA, ptsB, axes, margin = GEOM_EPS) {
  for (const [ax, ay] of axes) {
    const len = M.sqrt(ax * ax + ay * ay);
    if (len < 1e-12) continue;
    const nx = ax / len;
    const ny = ay / len;
    let min1 = Infinity, max1 = -Infinity, min2 = Infinity, max2 = -Infinity;
    for (const v of ptsA) {
      const d = v.x * nx + v.y * ny;
      if (d < min1) min1 = d;
      if (d > max1) max1 = d;
    }
    for (const v of ptsB) {
      const d = v.x * nx + v.y * ny;
      if (d < min2) min2 = d;
      if (d > max2) max2 = d;
    }
    if (max1 <= min2 + margin || max2 <= min1 + margin) return true;
  }
  return false;
}

/** 2つの三角形が重なるか（margin > 0 なら辺・頂点接触を除外、margin < 0 なら接触も検出）を SAT で厳密判定する */
function trianglesOverlap(t1, t2, margin = GEOM_EPS) {
  return !hasSeparatingAxis(t1, t2, [...triEdgeNormals(t1), ...triEdgeNormals(t2)], margin);
}

/** 平行移動ベクトル (dx, dy) で掃引した三角形の凸包が静止三角形と厳密内部交差するか SAT で厳密判定する */
function sweptTriangleOverlapsTriangle(triA, dx, dy, triB, margin = GEOM_EPS) {
  const ptsA = [
    triA[0], triA[1], triA[2],
    { x: triA[0].x + dx, y: triA[0].y + dy },
    { x: triA[1].x + dx, y: triA[1].y + dy },
    { x: triA[2].x + dx, y: triA[2].y + dy },
  ];
  const axes = [...triEdgeNormals(triA), [-dy, dx], ...triEdgeNormals(triB)];
  return !hasSeparatingAxis(ptsA, triB, axes, margin);
}

const triBox = t => ({
  minX: min(t[0].x, t[1].x, t[2].x),
  maxX: max(t[0].x, t[1].x, t[2].x),
  minY: min(t[0].y, t[1].y, t[2].y),
  maxY: max(t[0].y, t[1].y, t[2].y),
});

function trianglesListOverlap(trisA, trisB, margin = GEOM_EPS) {
  for (const a of trisA) {
    for (const b of trisB) {
      if (a.box.maxX <= b.box.minX + margin || b.box.maxX <= a.box.minX + margin) continue;
      if (a.box.maxY <= b.box.minY + margin || b.box.maxY <= a.box.minY + margin) continue;
      if (trianglesOverlap(a.t, b.t, margin)) return true;
    }
  }
  return false;
}

function polygonsOverlapWithMargin(polyA, polyB, margin = GEOM_EPS) {
  if (!polyA || !polyB || polyA.length < 3 || polyB.length < 3) return false;
  const trisA = triangulatePolygon(polyA).map(t => ({ t, box: triBox(t) }));
  if (!trisA.length) return false;
  const trisB = triangulatePolygon(polyB).map(t => ({ t, box: triBox(t) }));
  if (!trisB.length) return false;
  return trianglesListOverlap(trisA, trisB, margin);
}

/**
 * 2つの2D多角形 polyA と polyB の面積が重なるか（単なる辺・頂点接触は許容）判定する。
 * 耳切り法で三角形分割 → 全三角形ペアを SAT で判定するため、
 * 同一座標・同一形状の完全一致や、凹図形への包含でも偽陰性が発生しない（[P1-22]）。
 */
export function polygonsIntersect(polyA, polyB) {
  return polygonsOverlapWithMargin(polyA, polyB, GEOM_EPS);
}

/**
 * 2つの2D多角形 polyA と polyB が面積重複または辺・頂点接触しているか判定する（妨害フィールド回避用）
 */
export function polygonsTouchOrIntersect(polyA, polyB, touchEps = 0.05) {
  return polygonsOverlapWithMargin(polyA, polyB, -abs(touchEps));
}

/**
 * 多角形を重心方向へ微小量 inset だけ縮小したポリゴンを返す（穴4近傍などの緩和判定用）
 */
export function insetPolygonTowardCentroid(poly, inset = 0.08) {
  if (!poly || poly.length < 3) return poly || [];
  let cx = 0;
  let cy = 0;
  for (const p of poly) {
    cx += p.x;
    cy += p.y;
  }
  cx /= poly.length;
  cy /= poly.length;
  return poly.map(p => {
    const dx = cx - p.x;
    const dy = cy - p.y;
    const len = M.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return V2(p.x, p.y);
    const step = min(inset, len * 0.35);
    return V2(p.x + (dx / len) * step, p.y + (dy / len) * step);
  });
}

/**
 * 2D平面 (x, z) 上の点 p と線分 v-w の最短距離
 */
export const distToSegment2D = (p, v, w) => {
  const l2 = (v.x - w.x) ** 2 + (v.z - w.z) ** 2;
  if (!l2) return hypot2D(p.x - v.x, p.z - v.z);
  const t = max(0, min(1, ((p.x - v.x) * (w.x - v.x) + (p.z - v.z) * (w.z - v.z)) / l2));
  return hypot2D(p.x - (v.x + t * (w.x - v.x)), p.z - (v.z + t * (w.z - v.z)));
};

/**
 * ワールド点 pt がパネルの辺または内部の近傍にあるか判定する
 */
export function isNearPanel(pt, mesh, margin = 0.65) {
  const verts = getPanelVertices(mesh);
  if (verts.some((v, i) => distToSegment2D(pt, v, verts[(i + 1) % verts.length]) <= margin)) {
    return true;
  }
  return isPointStrictlyInsidePolygon(V2(pt.x, pt.z), verts.map(v => V2(v.x, v.z)));
}

/**
 * 移動前後の頂点座標集合（順序不問）が同一か判定する（0マス移動・対称不変移動の除外用）。
 * 各座標は SNAP_EPS (1e-6) 以内なら整数格子へ丸めて比較する。
 * @param {Array<{x: number, z?: number, y?: number}>} vertsA
 * @param {Array<{x: number, z?: number, y?: number}>} vertsB
 * @param {number} [eps=SNAP_EPS]
 * @returns {boolean}
 */
export function areVertexSetsEqual(vertsA, vertsB, eps = SNAP_EPS) {
  if (!Array.isArray(vertsA) || !Array.isArray(vertsB) || vertsA.length !== vertsB.length) {
    return false;
  }
  const snapCoord = (v) => {
    const num = Number(v) || 0;
    const r = round(num);
    if (abs(num - r) < eps) return r === 0 ? 0 : r;
    return num === 0 ? 0 : num;
  };
  const norm = (v) => ({
    x: snapCoord(v.x),
    z: snapCoord(v.z !== undefined ? v.z : v.y),
  });
  const a = vertsA.map(norm);
  const b = vertsB.map(norm);
  const used = new Array(b.length).fill(false);
  return a.every((pa) => {
    const idx = b.findIndex((pb, i) => !used[i] && abs(pa.x - pb.x) < eps && abs(pa.z - pb.z) < eps);
    if (idx === -1) return false;
    used[idx] = true;
    return true;
  });
}

/**
 * 移動前後でポリゴンの占有格子点集合が完全に一致するか（0マス移動・対称不変移動）判定する
 */
export function isSamePolygonPlacement(movingPanel, endPos, endQuat, endScale = null) {
  const origVerts = getPanelVertices(movingPanel).map(v => ({ x: round(v.x), z: round(v.z) }));
  const origPos = movingPanel.position.clone();
  const origQuat = movingPanel.quaternion.clone();
  const origScale = movingPanel.scale.clone();

  movingPanel.position.copy(endPos);
  movingPanel.quaternion.copy(endQuat);
  if (endScale) movingPanel.scale.copy(endScale);
  movingPanel.updateMatrixWorld(true);

  const newVerts = getPanelVertices(movingPanel).map(v => ({ x: round(v.x), z: round(v.z) }));

  movingPanel.position.copy(origPos);
  movingPanel.quaternion.copy(origQuat);
  movingPanel.scale.copy(origScale);
  movingPanel.updateMatrixWorld(true);

  if (origVerts.length !== newVerts.length) return false;
  return origVerts.every(ov => newVerts.some(nv => nv.x === ov.x && nv.z === ov.z));
}

/** 点からAABBまでの最小距離の2乗を返す */
function distSqPointToBox2D(px, py, box) {
  const dx = px < box.minX ? box.minX - px : (px > box.maxX ? px - box.maxX : 0);
  const dy = py < box.minY ? box.minY - py : (py > box.maxY ? py - box.maxY : 0);
  return dx * dx + dy * dy;
}

/**
 * 中心 center まわりの回転（角度 rotAngle）において、点 p0 の円弧（isInverse=true なら逆回転）が
 * 線分 (segA, segB) と交差または接する正規化パラメータ t ∈ (0, 1) を outParams に追加する。
 */
function collectCircleSegmentRotParams(center, p0, segA, segB, rotAngle, isInverse, outParams) {
  const rx = p0.x - center.x;
  const ry = p0.y - center.y;
  const r2 = rx * rx + ry * ry;
  if (r2 < 1e-12) return;

  const ax = segA.x - center.x;
  const ay = segA.y - center.y;
  const dx = segB.x - segA.x;
  const dy = segB.y - segA.y;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return;

  const b = ax * dx + ay * dy;
  const c = ax * ax + ay * ay - r2;
  const disc = b * b - a * c;
  if (disc < -1e-9 * a * max(1, r2)) return;

  const s = M.sqrt(max(0, disc));
  const phi0 = M.atan2(ry, rx);
  const lo = min(0, rotAngle);
  const hi = max(0, rotAngle);
  const twoPi = 2 * PI;

  for (const u of [(-b - s) / a, (-b + s) / a]) {
    if (u < -1e-7 || u > 1 + 1e-7) continue;
    const uc = max(0, min(1, u));
    const phiI = M.atan2(ay + uc * dy, ax + uc * dx);
    const rawTheta = isInverse ? phiI - phi0 : phi0 - phiI;
    let th = rawTheta - twoPi * M.floor((rawTheta - lo) / twoPi);
    while (th < hi - 1e-9) {
      if (th > lo + 1e-9) {
        outParams.push(th / rotAngle);
      }
      th += twoPi;
    }
  }
}

/**
 * 平行移動・回転移動のスイープ経路上で他パネルと衝突するか判定する。
 * 境界上の接触（辺のスライド、頂点・辺の1点接触や回転軌道上のかすめ）は衝突とみなさない。
 */
export function checkSweepCollision(
  movingPanel,
  startPos,
  endPos,
  startQuat,
  endQuat,
  otherPanels,
  rotPivot = null,
  rotAxis = null,
  rotAngle = 0
) {
  const visibleOthers = (otherPanels || []).filter(p => p && p !== movingPanel && p.visible !== false);
  if (!visibleOthers.length) return false;

  const otherEntries = visibleOthers
    .map(other => {
      const poly = getPanelPoly2D(other);
      const tris = triangulatePolygon(poly).map(t => ({ t, box: triBox(t) }));
      return tris.length ? { poly, tris, box: polyAABB2D(poly) } : null;
    })
    .filter(Boolean);
  if (!otherEntries.length) return false;

  const origPos = movingPanel.position.clone();
  const origQuat = movingPanel.quaternion.clone();

  try {
    movingPanel.position.copy(startPos);
    movingPanel.quaternion.copy(startQuat);
    movingPanel.updateMatrixWorld(true);
    const startPoly = getPanelPoly2D(movingPanel);
    const startTris = triangulatePolygon(startPoly).map(t => ({ t, box: triBox(t) }));
    if (!startTris.length) return false;

    const isRotation = Boolean(rotPivot && rotAxis && abs(rotAngle) > 1e-9);
    const isPureTranslation = !isRotation && startQuat.angleTo(endQuat) < 1e-6;

    if (isPureTranslation) {
      movingPanel.position.copy(endPos);
      movingPanel.quaternion.copy(endQuat);
      movingPanel.updateMatrixWorld(true);
      const endPoly = getPanelPoly2D(movingPanel);
      const dx = endPoly[0].x - startPoly[0].x;
      const dy = endPoly[0].y - startPoly[0].y;

      if (hypot2D(dx, dy) < GEOM_EPS) {
        const startBox = polyAABB2D(startPoly);
        return otherEntries.some(
          o => boxOverlaps(startBox, o.box, -GEOM_EPS) && trianglesListOverlap(startTris, o.tris, GEOM_EPS)
        );
      }

      const sweptTris = startTris.map(({ t, box }) => ({
        t,
        box: {
          minX: min(box.minX, box.minX + dx),
          maxX: max(box.maxX, box.maxX + dx),
          minY: min(box.minY, box.minY + dy),
          maxY: max(box.maxY, box.maxY + dy),
        },
      }));
      const startBox = polyAABB2D(startPoly);
      const sweepBox = {
        minX: min(startBox.minX, startBox.minX + dx),
        maxX: max(startBox.maxX, startBox.maxX + dx),
        minY: min(startBox.minY, startBox.minY + dy),
        maxY: max(startBox.maxY, startBox.maxY + dy),
      };

      for (const o of otherEntries) {
        if (sweepBox.maxX <= o.box.minX + GEOM_EPS || o.box.maxX <= sweepBox.minX + GEOM_EPS) continue;
        if (sweepBox.maxY <= o.box.minY + GEOM_EPS || o.box.maxY <= sweepBox.minY + GEOM_EPS) continue;
        for (const st of sweptTris) {
          for (const ob of o.tris) {
            if (st.box.maxX <= ob.box.minX + GEOM_EPS || ob.box.maxX <= st.box.minX + GEOM_EPS) continue;
            if (st.box.maxY <= ob.box.minY + GEOM_EPS || ob.box.maxY <= st.box.minY + GEOM_EPS) continue;
            if (sweptTriangleOverlapsTriangle(st.t, dx, dy, ob.t, GEOM_EPS)) return true;
          }
        }
      }
      return false;
    }

    if (isRotation) {
      const rotCenter2D = { x: rotPivot.x, y: rotPivot.z };
      let maxRadius = 0;
      for (const v of startPoly) {
        maxRadius = max(maxRadius, hypot2D(v.x - rotCenter2D.x, v.y - rotCenter2D.y));
      }
      const reachLimitSq = (maxRadius + GEOM_EPS) * (maxRadius + GEOM_EPS);
      const candidateOthers = otherEntries.filter(
        o => distSqPointToBox2D(rotCenter2D.x, rotCenter2D.y, o.box) <= reachLimitSq
      );
      if (!candidateOthers.length) return false;

      // 均一ステップに加え、頂点円弧と辺の臨界交差角（およびその区間中点）をすべて網羅してトンネリングを防止する
      const baseSteps = max(36, M.ceil(max(abs(rotAngle) * 24, (maxRadius * abs(rotAngle)) / 0.25)));
      const tParams = [];
      for (let s = 0; s <= baseSteps; s++) {
        tParams.push(s / baseSteps);
      }

      for (const o of candidateOthers) {
        const oLen = o.poly.length;
        const sLen = startPoly.length;
        for (const vA of startPoly) {
          for (let j = 0; j < oLen; j++) {
            collectCircleSegmentRotParams(
              rotCenter2D, vA, o.poly[j], o.poly[(j + 1) % oLen], rotAngle, false, tParams
            );
          }
        }
        for (const vB of o.poly) {
          for (let i = 0; i < sLen; i++) {
            collectCircleSegmentRotParams(
              rotCenter2D, vB, startPoly[i], startPoly[(i + 1) % sLen], rotAngle, true, tParams
            );
          }
        }
      }

      tParams.sort((a, b) => a - b);
      const uniqParams = [0];
      for (const t of tParams) {
        if (t > uniqParams[uniqParams.length - 1] + ANGLE_EPS && t < 1 - ANGLE_EPS) {
          uniqParams.push(t);
        }
      }
      uniqParams.push(1);

      const sampleParams = [];
      for (let i = 0; i < uniqParams.length - 1; i++) {
        sampleParams.push((uniqParams[i] + uniqParams[i + 1]) * 0.5);
      }
      sampleParams.push(1);

      for (const t of sampleParams) {
        movingPanel.position.copy(startPos).sub(rotPivot).applyAxisAngle(rotAxis, rotAngle * t).add(rotPivot);
        movingPanel.quaternion.copy(startQuat).premultiply(new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle * t));
        movingPanel.updateMatrixWorld(true);

        const movingPoly = getPanelPoly2D(movingPanel);
        const movingBox = polyAABB2D(movingPoly);
        const activeOthers = candidateOthers.filter(
          o => !(
            movingBox.maxX <= o.box.minX + GEOM_EPS ||
            o.box.maxX <= movingBox.minX + GEOM_EPS ||
            movingBox.maxY <= o.box.minY + GEOM_EPS ||
            o.box.maxY <= movingBox.minY + GEOM_EPS
          )
        );
        if (!activeOthers.length) continue;

        const movingTris = triangulatePolygon(movingPoly).map(tri => ({ t: tri, box: triBox(tri) }));
        if (activeOthers.some(o => trianglesListOverlap(movingTris, o.tris, GEOM_EPS))) {
          return true;
        }
      }
      return false;
    }

    // 非軸回転かつ姿勢変化がある特殊呼び出し向けフォールバック
    const moveDist = startPos.distanceTo(endPos);
    const steps = max(36, M.ceil(moveDist * 6));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      movingPanel.position.lerpVectors(startPos, endPos, t);
      movingPanel.quaternion.slerpQuaternions(startQuat, endQuat, t);
      movingPanel.updateMatrixWorld(true);
      const movingPoly = getPanelPoly2D(movingPanel);
      const movingTris = triangulatePolygon(movingPoly).map(tri => ({ t: tri, box: triBox(tri) }));
      if (otherEntries.some(o => trianglesListOverlap(movingTris, o.tris, GEOM_EPS))) {
        return true;
      }
    }
    return false;
  } finally {
    movingPanel.position.copy(origPos);
    movingPanel.quaternion.copy(origQuat);
    movingPanel.updateMatrixWorld(true);
  }
}

/**
 * 移動完了地点（最終姿勢）で他パネルと重なるか判定する（【貫通】持ち・対称移動用）
 */
export function checkFinalOverlap(movingPanel, endPos, endQuat, otherPanels, isMirror = false, endScale = null) {
  const visibleOthers = (otherPanels || []).filter(p => p && p !== movingPanel && p.visible !== false);
  if (!visibleOthers.length) return false;

  const origPos = movingPanel.position.clone();
  const origQuat = movingPanel.quaternion.clone();
  const origScale = movingPanel.scale.clone();

  try {
    movingPanel.position.copy(endPos);
    movingPanel.quaternion.copy(endQuat);
    if (endScale) {
      movingPanel.scale.copy(endScale);
    } else if (isMirror) {
      movingPanel.scale.x *= -1;
    }
    movingPanel.updateMatrixWorld(true);

    const movingPoly = getPanelPoly2D(movingPanel);
    return visibleOthers.some(other => polygonsIntersect(movingPoly, getPanelPoly2D(other)));
  } finally {
    movingPanel.position.copy(origPos);
    movingPanel.quaternion.copy(origQuat);
    movingPanel.scale.copy(origScale);
    movingPanel.updateMatrixWorld(true);
  }
}

/**
 * 対称移動の移動先で他パネルと重なるか判定する（[P1-1]対応）
 */
export function checkReflectCollision(movingPanel, pivotPt, axisType, otherPanels) {
  const axisVec =
    axisType === '-' ? V3(1, 0, 0) :
    axisType === '|' ? V3(0, 0, 1) :
    axisType === '/' ? V3(1, 0, -1).normalize() :
    V3(1, 0, 1).normalize();
  const qMirror = new THREE.Quaternion().setFromAxisAngle(axisVec, PI);
  const endPos = movingPanel.position.clone().sub(pivotPt).applyQuaternion(qMirror).add(pivotPt);
  const { endQuat, endScale } = computeMirrorTransform(movingPanel.quaternion, movingPanel.scale, axisVec);
  return checkFinalOverlap(movingPanel, endPos, endQuat, otherPanels, false, endScale);
}

/**
 * 回転移動（Y軸まわり）の円弧軌道が盤面外壁 [-limit, limit] を越えて外を経由するか厳密判定する。
 * 各頂点の X(t), Z(t) の極値角（±X / ±Z 軸方向通過時）のみを検査するため、
 * サンプリング誤差・トンネリングは発生しない。壁への接点（1点接触のみ）は許可する。
 */
export function doesRotationArcExitBoard(targetPanel, center, angleRad, limit = 10) {
  if (!targetPanel || !center || !Number.isFinite(angleRad) || abs(angleRad) <= 1e-9) return false;
  const cx = Number(center.x) || 0;
  const cz = Number(center.z) || 0;
  const eps = 1e-6;
  const twoPi = PI * 2;
  const isAngleInSweep = (candRad) => {
    if (angleRad > 0) {
      let t = candRad % twoPi;
      if (t < 0) t += twoPi;
      return t > 1e-9 && t < angleRad - 1e-9;
    }
    let t = candRad % twoPi;
    if (t > 0) t -= twoPi;
    return t < -1e-9 && t > angleRad + 1e-9;
  };
  const verts = getPanelVertices(targetPanel);
  for (const v of verts) {
    const dx = v.x - cx;
    const dz = v.z - cz;
    const r = hypot2D(dx, dz);
    if (r <= 1e-9) continue;
    // X(t) = cx + dx cos(t) + dz sin(t) の極値: t = atan2(dz, dx) (+r), +π (-r)
    const txMax = M.atan2(dz, dx);
    if (isAngleInSweep(txMax) && cx + r > limit + eps) return true;
    if (isAngleInSweep(txMax + PI) && cx - r < -limit - eps) return true;
    // Z(t) = cz - dx sin(t) + dz cos(t) の極値: t = atan2(-dx, dz) (+r), +π (-r)
    const tzMax = M.atan2(-dx, dz);
    if (isAngleInSweep(tzMax) && cz + r > limit + eps) return true;
    if (isAngleInSweep(tzMax + PI) && cz - r < -limit - eps) return true;
  }
  return false;
}

/**
 * 指定回転方向の経路および盤面内収まりが有効か事前判定する
 */
export function checkRotateDirectionValid(targetPanel, center, angleRad, hasPierce, otherPanels) {
  const startPos = targetPanel.position.clone();
  const startQuat = targetPanel.quaternion.clone();
  const rotAxis = V3(0, 1, 0);
  const endPos = startPos.clone().sub(center).applyAxisAngle(rotAxis, angleRad).add(center);
  const endQuat = startQuat.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(rotAxis, angleRad));

  const testPanel = targetPanel.clone();
  testPanel.position.copy(endPos);
  testPanel.quaternion.copy(endQuat);
  testPanel.updateMatrixWorld();

  const outOfBounds = getPanelVertices(testPanel).some(
    v => round(v.x) < -10 || round(v.x) > 10 || round(v.z) < -10 || round(v.z) > 10
  );
  if (outOfBounds) return false;

  // 180°回転移動は【貫通】がない場合、盤面外壁を衝突判定とし盤面外を経由する軌道を禁止する
  if (!hasPierce && abs(angleRad) >= PI - 1e-6 && doesRotationArcExitBoard(targetPanel, center, angleRad, 10)) {
    return false;
  }

  if (hasPierce) {
    return !checkFinalOverlap(targetPanel, endPos, endQuat, otherPanels, false);
  }
  return !checkSweepCollision(targetPanel, startPos, endPos, startQuat, endQuat, otherPanels, center, rotAxis, angleRad);
}

/**
 * 2D頂点群が既存のパネル群またはホール群と面積重複するか判定する
 */
export function overlapsAnyBoardPolygon(testVerts2D, activePanels, activeHoles = [], ignoreHoleOverlap = false) {
  for (const p of activePanels || []) {
    if (!p.visible) continue;
    const pv = getPanelVertices(p).map(v => V2(round(v.x), round(v.z)));
    if (polygonsIntersect(testVerts2D, pv)) return true;
  }

  if (!ignoreHoleOverlap) {
    for (const h of activeHoles || []) {
      if (!h.visible) continue;
      const hv = getPanelVertices(h).map(v => V2(round(v.x), round(v.z)));
      if (polygonsIntersect(testVerts2D, hv)) return true;
    }
  }

  return false;
}

/**
 * 『転送』用の姿勢（回転 ang・鏡像 isFlipped）を生成する。
 * 鏡像は battle-view / 対称移動と同一の computeMirrorTransform（scale.z 反転＋回転補正）で表現する。
 */
export function computeTeleportPose(ang, isFlipped, baseScale) {
  let quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(PI / 2, 0, ang, 'YXZ'));
  let scale = V3(abs(baseScale.x), abs(baseScale.y), abs(baseScale.z));
  if (isFlipped) {
    const mirrored = computeMirrorTransform(quat, scale, V3(1, 0, 0));
    quat = mirrored.endQuat;
    scale = mirrored.endScale;
  }
  return { quat, scale };
}

/**
 * 特殊カード『転送』用の有効配置候補を探索する内部ヘルパー。
 * firstOnly = true のときは最初の1件を見つけた時点で打ち切る（判定専用・乱数非消費）。
 */
function collectValidTeleportTransforms(targetPanel, otherPanels, firstOnly = false) {
  if (!targetPanel || !targetPanel.visible) return { poses: [], valid: [] };
  const origPos = targetPanel.position.clone();
  const origQuat = targetPanel.quaternion.clone();
  const origScale = targetPanel.scale.clone();
  const origKeys = new Set(getPanelVertices(targetPanel).map(v => `${round(v.x)},${round(v.z)}`));

  const aabb = pts => ({
    minX: min(...pts.map(p => p.x)),
    maxX: max(...pts.map(p => p.x)),
    minY: min(...pts.map(p => p.y)),
    maxY: max(...pts.map(p => p.y)),
  });
  const others = (otherPanels || [])
    .filter(o => o !== targetPanel && o.visible)
    .map(o => {
      const poly = getPanelVertices(o).map(v => V2(round(v.x), round(v.z)));
      return { poly, box: aabb(poly) };
    });

  const poses = [];
  const valid = [];
  const BOUND = 10;
  const angles = [0, PI / 2, PI, -PI / 2];

  try {
    outer: for (const isFlipped of [false, true]) {
      for (const ang of angles) {
        const pose = computeTeleportPose(ang, isFlipped, origScale);
        targetPanel.position.set(0, 0, 0);
        targetPanel.quaternion.copy(pose.quat);
        targetPanel.scale.copy(pose.scale);
        targetPanel.updateMatrixWorld(true);

        const base = getPanelVertices(targetPanel).map(v => V2(round(v.x), round(v.z)));
        const box = aabb(base);
        const poseIdx = poses.push(pose) - 1;

        // 原点（平行移動量）の探索範囲：丸め後の頂点が盤面 [-10, 10] に収まる整数オフセット全域
        for (let x = -BOUND - box.minX; x <= BOUND - box.maxX; x++) {
          for (let z = -BOUND - box.minY; z <= BOUND - box.maxY; z++) {
            const moved = { minX: box.minX + x, maxX: box.maxX + x, minY: box.minY + z, maxY: box.maxY + z };
            const sameAsOrig = base.length === origKeys.size && base.every(p => origKeys.has(`${p.x + x},${p.y + z}`));
            if (sameAsOrig) continue;

            let blocked = false;
            for (const o of others) {
              // probe：AABB が重ならなければ精密判定を省略
              if (moved.maxX <= o.box.minX || o.box.maxX <= moved.minX || moved.maxY <= o.box.minY || o.box.maxY <= moved.minY) continue;
              const cand = base.map(p => V2(p.x + x, p.y + z));
              if (polygonsIntersect(cand, o.poly)) {
                blocked = true;
                break;
              }
            }
            if (!blocked) {
              valid.push({ x, z, poseIdx });
              if (firstOnly) break outer;
            }
          }
        }
      }
    }
  } finally {
    targetPanel.position.copy(origPos);
    targetPanel.quaternion.copy(origQuat);
    targetPanel.scale.copy(origScale);
    targetPanel.updateMatrixWorld(true);
  }

  return { poses, valid };
}

/**
 * 特殊カード『転送』用：指定パネルに有効な転送先配置が1つ以上存在するか判定する（PRNG非消費）
 */
export function hasValidTeleportTransform(targetPanel, otherPanels) {
  const { valid } = collectValidTeleportTransforms(targetPanel, otherPanels, true);
  return valid.length > 0;
}

/**
 * 特殊カード『転送』用：盤面内かつ他パネルと重ならない有効配置をランダムに1つ選出する。
 * 暗黙の Math.random フォールバックは廃止し、rng（0以上1未満を返す疑似乱数関数）の明示指定を必須とする（[P2-19]）。
 * 軽量 probe 方式：姿勢ごとの頂点変換は1回のみ。以降は整数平行移動＋AABB事前判定で候補を弾く。
 */
export function findValidRandomTeleportTransform(targetPanel, otherPanels, rng) {
  if (typeof rng !== 'function') {
    throw new TypeError('findValidRandomTeleportTransform: rng（疑似乱数生成関数）の指定が必須です');
  }
  const { poses, valid } = collectValidTeleportTransforms(targetPanel, otherPanels, false);
  if (!valid.length) return null;
  const pick = valid[min(valid.length - 1, M.floor(rng() * valid.length))];
  const pose = poses[pick.poseIdx];
  return { pos: V3(pick.x, 0, pick.z), quat: pose.quat.clone(), scale: pose.scale.clone() };
}

function polyAABB2D(pts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

function polyCentroid2D(pts) {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  return { x: cx / pts.length, y: cy / pts.length };
}

function boxOverlaps(a, b, pad = 0) {
  return !(a.maxX <= b.minX - pad || b.maxX <= a.minX - pad || a.maxY <= b.minY - pad || b.maxY <= a.minY - pad);
}

/**
 * 妨害フィールド定義（Mesh / 矩形 / 2D頂点配列）を 2D ポリゴン配列へ正規化する
 */
export function normalizeObstaclePolygons2D(obstacles) {
  return (obstacles || []).map(obs => {
    if (Array.isArray(obs)) {
      return obs.map(p => V2(p.x ?? p[0], p.y ?? p.z ?? p[1]));
    }
    if (obs?.userData?.localPoints) {
      return getPanelVertices(obs).map(v => V2(round(v.x), round(v.z)));
    }
    if (obs && typeof obs.x === 'number' && typeof obs.z === 'number' && typeof (obs.width ?? obs.w) === 'number') {
      const w = obs.width ?? obs.w;
      const h = obs.height ?? obs.depth ?? obs.d ?? obs.h ?? 1;
      return [V2(obs.x, obs.z), V2(obs.x + w, obs.z), V2(obs.x + w, obs.z + h), V2(obs.x, obs.z + h)];
    }
    if (obs && typeof obs.minX === 'number' && typeof obs.maxX === 'number') {
      return [V2(obs.minX, obs.minZ), V2(obs.maxX, obs.minZ), V2(obs.maxX, obs.maxZ), V2(obs.minX, obs.maxZ)];
    }
    return null;
  }).filter(p => p && p.length >= 3);
}

/**
 * 穴（ゴール）の4近傍 (±1, 0), (0, ±1) について、少なくとも1方向が盤面内で妨害フィールドと重ならないか（緩和SAT判定）を検証する
 */
export function hasOpenHole4Neighbor(hVerts, obstacleEntries, gridLimit = 10) {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of dirs) {
    const shifted = hVerts.map(v => V2(v.x + dx, v.y + dz));
    const sb = polyAABB2D(shifted);
    if (sb.minX < -gridLimit || sb.maxX > gridLimit || sb.minY < -gridLimit || sb.maxY > gridLimit) continue;
    const relaxed = insetPolygonTowardCentroid(shifted, 0.08);
    const blocked = obstacleEntries.some(o => boxOverlaps(sb, o.box, 0) && polygonsIntersect(relaxed, o.poly));
    if (!blocked) return true;
  }
  return false;
}

const normalizeQuarterAngle = rad => {
  const step = PI / 2;
  const k = ((round(rad / step) % 4) + 4) % 4;
  return [0, PI / 2, PI, -PI / 2][k];
};

function computeLocalShape2D(localPts, rot, isFlipped) {
  const obj = new THREE.Object3D();
  obj.rotation.set(PI / 2, 0, rot);
  if (isFlipped) obj.scale.x = -1;
  obj.position.set(0, 0, 0);
  obj.userData = { localPoints: localPts };
  obj.updateMatrixWorld(true);
  return getPanelVertices(obj).map(v => V2(round(v.x), round(v.z)));
}

function normalizePoly2DTarget(target) {
  if (!target) return [];
  if (Array.isArray(target)) {
    return target
      .map(p => V2(Number(p.x ?? p[0]), Number(p.y ?? p.z ?? p[1])))
      .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  }
  if (target?.userData?.localPoints) {
    return getPanelVertices(target).map(v => V2(round(v.x), round(v.z)));
  }
  return [];
}

/**
 * ポリゴン（またはパネル／ホールメッシュ）が面積交差 > 0（開集合基準）で占有する
 * 1×1 格子マス `{ x, z }` 一覧を返す（辺・頂点接触のみのマスは除外）
 * @param {THREE.Object3D|Array} target
 * @param {number} [gridLimit=10]
 * @returns {Array<{x: number, z: number}>}
 */
export function getPolygonOccupiedCells(target, gridLimit = 10) {
  const poly = normalizePoly2DTarget(target);
  if (poly.length < 3) return [];
  const box = polyAABB2D(poly);
  const minCx = max(-gridLimit, M.floor(box.minX));
  const maxCx = min(gridLimit - 1, M.ceil(box.maxX) - 1);
  const minCz = max(-gridLimit, M.floor(box.minY));
  const maxCz = min(gridLimit - 1, M.ceil(box.maxY) - 1);
  const cells = [];
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const cellPoly = [V2(cx, cz), V2(cx + 1, cz), V2(cx + 1, cz + 1), V2(cx, cz + 1)];
      if (polygonsIntersect(cellPoly, poly)) {
        cells.push({ x: cx, z: cz });
      }
    }
  }
  return cells;
}

/**
 * ポリゴン（またはパネルメッシュ）が矩形 `{ x, z, w, d }` と
 * 面積交差 > 0（開集合基準）で重なるか判定する（辺・頂点のみの接触は false）
 * @param {THREE.Object3D|Array} target
 * @param {{ x: number, z: number, w?: number, d?: number, width?: number, depth?: number, height?: number }} rect
 * @returns {boolean}
 */
export function doesPolygonOverlapRect(target, rect) {
  if (!rect) return false;
  const rx = Number(rect.x);
  const rz = Number(rect.z);
  const rw = Number(rect.w ?? rect.width ?? 1);
  const rd = Number(rect.d ?? rect.depth ?? rect.height ?? 1);
  if (!Number.isFinite(rx) || !Number.isFinite(rz) || !Number.isFinite(rw) || !Number.isFinite(rd) || rw <= 0 || rd <= 0) {
    return false;
  }
  const poly = normalizePoly2DTarget(target);
  if (poly.length < 3) return false;
  const box = polyAABB2D(poly);
  if (box.maxX <= rx + GEOM_EPS || rx + rw <= box.minX + GEOM_EPS || box.maxY <= rz + GEOM_EPS || rz + rd <= box.minY + GEOM_EPS) {
    return false;
  }
  const rectPoly = [V2(rx, rz), V2(rx + rw, rz), V2(rx + rw, rz + rd), V2(rx, rz + rd)];
  return polygonsIntersect(rectPoly, poly);
}

/**
 * ポリゴン（またはパネルメッシュ）が 1×1 格子マス `(cellX, cellZ)` と
 * 面積交差 > 0 で重なるか判定する（辺・頂点のみの接触は false）
 * @param {THREE.Object3D|Array} target
 * @param {number} cellX
 * @param {number} cellZ
 * @returns {boolean}
 */
export function doesPolygonOverlapCell(target, cellX, cellZ) {
  return doesPolygonOverlapRect(target, { x: cellX, z: cellZ, w: 1, d: 1 });
}

/**
 * 初期自動配置ソルバー（距離3段階・妨害フィールド回避・穴4近傍緩和判定対応）
 * @param {Array<{shapeKey: string, distanceBand: string, holeRotation?: number, holeMirror?: boolean}>} shapeSpecs
 * @param {object} options
 * @returns {Array<{shapeKey: string, initPos: {x:number, z:number}, rotP: number, holePos: {x:number, z:number}, rotH: number, isFlipped: boolean, pVerts: THREE.Vector2[], hVerts: THREE.Vector2[]}>}
 */
export function solveStagePlacements(shapeSpecs, options = {}) {
  const {
    rng,
    existingPanels = [],
    existingHoles = [],
    obstacles = [],
    supplyCapsules = [],
    shapeVerticesResolver,
    distanceBands,
    gridLimit = 10,
  } = options;

  if (typeof rng !== 'function') {
    throw new TypeError('solveStagePlacements: rng（疑似乱数生成関数）の指定が必須です');
  }
  if (typeof shapeVerticesResolver !== 'function') {
    throw new TypeError('solveStagePlacements: shapeVerticesResolver の指定が必須です');
  }
  if (!Array.isArray(shapeSpecs) || shapeSpecs.length === 0) return [];

  const defaultBands = distanceBands || {
    near: { minDist: 6, maxDist: 10 },
    mid: { minDist: 11, maxDist: 16 },
    far: { minDist: 17, maxDist: 26 },
  };
  const bandWeight = { far: 3, mid: 2, near: 1 };
  const order = shapeSpecs.map((s, idx) => ({ s, idx })).sort((a, b) => (bandWeight[b.s.distanceBand] || 1) - (bandWeight[a.s.distanceBand] || 1));

  const obstacleEntries = normalizeObstaclePolygons2D(obstacles).map(poly => ({ poly, box: polyAABB2D(poly) }));
  const capsuleEntries = (supplyCapsules || [])
    .filter(c => c && Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.z)))
    .map(c => {
      const cx = M.floor(Number(c.x));
      const cz = M.floor(Number(c.z));
      const poly = [V2(cx, cz), V2(cx + 1, cz), V2(cx + 1, cz + 1), V2(cx, cz + 1)];
      return { poly, box: { minX: cx, maxX: cx + 1, minY: cz, maxY: cz + 1 } };
    });
  const occupiedPanels = (existingPanels || [])
    .filter(p => p && p.visible !== false)
    .map(p => {
      const poly = Array.isArray(p) ? p : getPanelVertices(p).map(v => V2(round(v.x), round(v.z)));
      return { poly, box: polyAABB2D(poly) };
    });
  const occupiedHoles = (existingHoles || [])
    .filter(h => h && h.visible !== false)
    .map(h => {
      const poly = Array.isArray(h) ? h : getPanelVertices(h).map(v => V2(round(v.x), round(v.z)));
      return { poly, box: polyAABB2D(poly) };
    });

  const angles = [0, PI / 2, PI, -PI / 2];
  const results = new Array(shapeSpecs.length);

  for (const { s: spec, idx } of order) {
    const rawVerts = shapeVerticesResolver(spec.shapeKey);
    const localPts = rawVerts.map(p => V2(p.x ?? p[0], p.y ?? p[1]));
    const rotP = angles[min(3, M.floor(rng() * 4))];
    const isFlipped = Boolean(spec.holeMirror);
    const holeRotRad = ((Number(spec.holeRotation) || 0) * PI) / 180;
    const rotH = normalizeQuarterAngle((isFlipped ? -rotP : rotP) + holeRotRad);

    const baseP = computeLocalShape2D(localPts, rotP, false);
    const baseH = computeLocalShape2D(localPts, rotH, isFlipped);
    const boxP = polyAABB2D(baseP);
    const boxH = polyAABB2D(baseH);
    const centP = polyCentroid2D(baseP);
    const centH = polyCentroid2D(baseH);

    const band = defaultBands[spec.distanceBand] || defaultBands.mid || { minDist: 6, maxDist: 16 };

    const buildCandidates = (base, box, cent, checkBlockedFn) => {
      const list = [];
      for (let x = -gridLimit - box.minX; x <= gridLimit - box.maxX; x++) {
        for (let z = -gridLimit - box.minY; z <= gridLimit - box.maxY; z++) {
          const movedBox = { minX: box.minX + x, maxX: box.maxX + x, minY: box.minY + z, maxY: box.maxY + z };
          const poly = base.map(v => V2(v.x + x, v.y + z));
          if (checkBlockedFn(poly, movedBox)) continue;
          list.push({ x, z, poly, box: movedBox, cx: cent.x + x, cz: cent.y + z });
        }
      }
      return list;
    };

    const runPass = ({ touchObstacles, holeInset, requireNeighbor, distMargin }) => {
      const pCands = buildCandidates(baseP, boxP, centP, (poly, b) => {
        for (const o of obstacleEntries) {
          if (boxOverlaps(b, o.box, touchObstacles ? 0.1 : 0)) {
            if (touchObstacles ? polygonsTouchOrIntersect(poly, o.poly) : polygonsIntersect(poly, o.poly)) return true;
          }
        }
        for (const ep of occupiedPanels) {
          if (boxOverlaps(b, ep.box, 0) && polygonsIntersect(poly, ep.poly)) return true;
        }
        for (const cap of capsuleEntries) {
          if (boxOverlaps(b, cap.box, 0) && polygonsIntersect(poly, cap.poly)) return true;
        }
        return false;
      });
      if (!pCands.length) return null;

      const hCands = buildCandidates(baseH, boxH, centH, (poly, b) => {
        for (const o of obstacleEntries) {
          if (boxOverlaps(b, o.box, touchObstacles ? 0.1 : 0)) {
            if (touchObstacles ? polygonsTouchOrIntersect(poly, o.poly) : polygonsIntersect(poly, o.poly)) return true;
          }
        }
        const relaxedH = holeInset > 0 ? insetPolygonTowardCentroid(poly, holeInset) : poly;
        for (const eh of occupiedHoles) {
          if (boxOverlaps(b, eh.box, 0) && polygonsIntersect(relaxedH, eh.poly)) return true;
        }
        for (const cap of capsuleEntries) {
          if (boxOverlaps(b, cap.box, 0) && polygonsIntersect(poly, cap.poly)) return true;
        }
        if (requireNeighbor && obstacleEntries.length > 0 && !hasOpenHole4Neighbor(poly, obstacleEntries, gridLimit)) {
          return true;
        }
        return false;
      });
      if (!hCands.length) return null;

      const minD = max(3.5, band.minDist - distMargin);
      const maxD = band.maxDist + distMargin;
      const validPairs = [];

      for (const p of pCands) {
        for (const h of hCands) {
          const dist = abs(p.cx - h.cx) + abs(p.cz - h.cz);
          if (dist < minD || dist > maxD) continue;
          if (boxOverlaps(p.box, h.box, 0) && polygonsIntersect(p.poly, h.poly)) continue;
          validPairs.push({ p, h });
        }
      }
      if (!validPairs.length) return null;
      return validPairs[min(validPairs.length - 1, M.floor(rng() * validPairs.length))];
    };

    const chosen =
      runPass({ touchObstacles: true, holeInset: 0.06, requireNeighbor: true, distMargin: 0.5 }) ||
      runPass({ touchObstacles: false, holeInset: 0.12, requireNeighbor: true, distMargin: 0.5 }) ||
      runPass({ touchObstacles: false, holeInset: 0.15, requireNeighbor: false, distMargin: 4.0 }) ||
      runPass({ touchObstacles: false, holeInset: 0.25, requireNeighbor: false, distMargin: 30.0 });

    if (!chosen) return null;

    occupiedPanels.push({ poly: chosen.p.poly, box: chosen.p.box });
    occupiedHoles.push({ poly: chosen.h.poly, box: chosen.h.box });
    results[idx] = {
      shapeKey: spec.shapeKey,
      initPos: { x: chosen.p.x, z: chosen.p.z },
      rotP,
      holePos: { x: chosen.h.x, z: chosen.h.z },
      rotH,
      isFlipped,
      pVerts: chosen.p.poly,
      hVerts: chosen.h.poly,
    };
  }

  return results;
}

/**
 * 特殊床（ダメージ／エラーグリッド）のステージ開始時配置を2段階抽選で算出する。
 * - 絶対非重複条件: 盤面境界[-10,10]、全パネル、全ホールの占有マス＋8近傍、既配置の他特殊床
 * - 第1パス（最大200回）: 妨害フィールドとも非重複の座標を探索
 * - 第2パス（最大200回）: 妨害フィールドとの重複のみ許容して探索（不成立時はスキップ）
 */
export function findSpecialFloorPlacements({
  specs = [],
  activePanels = [],
  activeHoles = [],
  defenseFields = [],
  existingSpecialFloors = [],
  rng,
  gridLimit = 10,
  maxAttemptsPerPass = 200,
} = {}) {
  if (typeof rng !== 'function') {
    throw new TypeError('findSpecialFloorPlacements: rng（疑似乱数生成関数）の指定が必須です');
  }
  const expanded = [];
  for (const sp of specs || []) {
    if (!sp) continue;
    const count = max(0, round(Number(sp.count ?? 1)));
    const w = max(1, round(Number(sp.w ?? sp.width ?? 1)));
    const d = max(1, round(Number(sp.d ?? sp.depth ?? sp.height ?? 1)));
    const floorType = sp.floorType === 'error' ? 'error' : 'damage';
    for (let i = 0; i < count; i++) {
      expanded.push({ floorType, w, d });
    }
  }
  if (expanded.length === 0) return [];

  const panelEntries = (activePanels || [])
    .filter(p => p && (Array.isArray(p) || p.visible !== false))
    .map(p => {
      const poly = normalizePoly2DTarget(p);
      return poly.length >= 3 ? { poly, box: polyAABB2D(poly) } : null;
    })
    .filter(Boolean);

  const defenseEntries = normalizeObstaclePolygons2D(defenseFields).map(poly => ({
    poly,
    box: polyAABB2D(poly),
  }));

  const placedEntries = normalizeObstaclePolygons2D(existingSpecialFloors).map(poly => ({
    poly,
    box: polyAABB2D(poly),
  }));

  const results = [];
  let seq = 0;

  const isValidCandidate = (x, z, w, d, avoidDefense) => {
    if (x < -gridLimit || x + w > gridLimit || z < -gridLimit || z + d > gridLimit) return false;
    const candBox = { minX: x, maxX: x + w, minY: z, maxY: z + d };
    const candPoly = [V2(x, z), V2(x + w, z), V2(x + w, z + d), V2(x, z + d)];
    for (const p of panelEntries) {
      if (boxOverlaps(candBox, p.box, 0) && polygonsIntersect(candPoly, p.poly)) return false;
    }
    for (const sf of placedEntries) {
      if (boxOverlaps(candBox, sf.box, 0) && polygonsIntersect(candPoly, sf.poly)) return false;
    }
    if (avoidDefense) {
      for (const df of defenseEntries) {
        if (boxOverlaps(candBox, df.box, 0) && polygonsIntersect(candPoly, df.poly)) return false;
      }
    }
    return true;
  };

  for (const item of expanded) {
    const { floorType, w, d } = item;
    const xSpan = (gridLimit - w) - (-gridLimit) + 1;
    const zSpan = (gridLimit - d) - (-gridLimit) + 1;
    if (xSpan <= 0 || zSpan <= 0) continue;

    let chosen = null;
    for (const avoidDefense of [true, false]) {
      for (let attempt = 0; attempt < maxAttemptsPerPass; attempt++) {
        const rx = -gridLimit + min(xSpan - 1, M.floor(rng() * xSpan));
        const rz = -gridLimit + min(zSpan - 1, M.floor(rng() * zSpan));
        if (isValidCandidate(rx, rz, w, d, avoidDefense)) {
          chosen = { x: rx, z: rz };
          break;
        }
      }
      if (chosen) break;
    }

    if (chosen) {
      seq += 1;
      const candPoly = [
        V2(chosen.x, chosen.z),
        V2(chosen.x + w, chosen.z),
        V2(chosen.x + w, chosen.z + d),
        V2(chosen.x, chosen.z + d),
      ];
      placedEntries.push({ poly: candPoly, box: polyAABB2D(candPoly) });
      results.push({
        uid: `sf_${seq}`,
        floorType,
        x: chosen.x,
        z: chosen.z,
        w,
        d,
      });
    }
  }

  return results;
}

/**
 * 妨害フィールドの設置・5ターン周期ワープ先を算出する。
 * 1. 既存可視パネル・他妨害フィールド・未回収補給カプセル・特殊床と重複せず、かつ穴の全マス8近傍と重ならない整数座標を収集
 * 2. 候補が0件の場合、穴の4近傍回避へ緩和して再収集
 * 3. それでも0件の場合は、特殊床との重複のみ許容し 8近傍 → 4近傍 で再収集
 * 4. それでも0件の場合は null を返す（呼び出し元でワープをスキップして現在位置維持）
 */
export function findObstacleWarpPlacement({
  width,
  height,
  prevX = null,
  prevZ = null,
  activePanels = [],
  activeHoles = [],
  otherObstacles = [],
  supplyCapsules = [],
  specialFloors = [],
  rng,
  gridLimit = 10,
} = {}) {
  if (typeof rng !== 'function') {
    throw new TypeError('findObstacleWarpPlacement: rng（疑似乱数生成関数）の指定が必須です');
  }
  const panelEntries = (activePanels || [])
    .filter(p => p && p.visible !== false)
    .map(p => {
      const poly = Array.isArray(p) ? p : getPanelVertices(p).map(v => V2(round(v.x), round(v.z)));
      return { poly, box: polyAABB2D(poly) };
    });

  const obsEntries = normalizeObstaclePolygons2D(otherObstacles).map(poly => ({
    poly,
    box: polyAABB2D(poly),
  }));

  const specialFloorEntries = normalizeObstaclePolygons2D(specialFloors).map(poly => ({
    poly,
    box: polyAABB2D(poly),
  }));

  const capsuleEntries = (supplyCapsules || [])
    .filter(c => c && Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.z)))
    .map(c => {
      const cx = M.floor(Number(c.x));
      const cz = M.floor(Number(c.z));
      return {
        poly: [V2(cx, cz), V2(cx + 1, cz), V2(cx + 1, cz + 1), V2(cx, cz + 1)],
        box: { minX: cx, maxX: cx + 1, minY: cz, maxY: cz + 1 },
      };
    });

  const holePolys = (activeHoles || [])
    .filter(h => h && h.visible !== false)
    .map(h => (Array.isArray(h) ? h : getPanelVertices(h).map(v => V2(round(v.x), round(v.z)))))
    .filter(poly => poly && poly.length >= 3);

  const cellKey = (cx, cz) => `${cx},${cz}`;
  const forbidden8 = new Set();
  const forbidden4 = new Set();

  for (const hPoly of holePolys) {
    const hb = polyAABB2D(hPoly);
    const minCx = max(-gridLimit, M.floor(hb.minX));
    const maxCx = min(gridLimit - 1, M.ceil(hb.maxX) - 1);
    const minCz = max(-gridLimit, M.floor(hb.minY));
    const maxCz = min(gridLimit - 1, M.ceil(hb.maxY) - 1);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const cellPoly = [V2(cx, cz), V2(cx + 1, cz), V2(cx + 1, cz + 1), V2(cx, cz + 1)];
        if (!polygonsIntersect(cellPoly, hPoly)) continue;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const nx = cx + dx;
            const nz = cz + dz;
            if (nx < -gridLimit || nx >= gridLimit || nz < -gridLimit || nz >= gridLimit) continue;
            forbidden8.add(cellKey(nx, nz));
            if (abs(dx) + abs(dz) <= 1) {
              forbidden4.add(cellKey(nx, nz));
            }
          }
        }
      }
    }
  }

  const collectCandidates = (forbiddenSet, avoidSpecialFloors) => {
    const valid = [];
    for (let x = -gridLimit; x <= gridLimit - width; x++) {
      for (let z = -gridLimit; z <= gridLimit - height; z++) {
        if (prevX !== null && prevZ !== null && x === prevX && z === prevZ) continue;
        let blockedByHole = false;
        for (let ix = x; ix < x + width && !blockedByHole; ix++) {
          for (let iz = z; iz < z + height; iz++) {
            if (forbiddenSet.has(cellKey(ix, iz))) {
              blockedByHole = true;
              break;
            }
          }
        }
        if (blockedByHole) continue;

        const candBox = { minX: x, maxX: x + width, minY: z, maxY: z + height };
        const candPoly = [V2(x, z), V2(x + width, z), V2(x + width, z + height), V2(x, z + height)];

        let blockedByPoly = false;
        for (const p of panelEntries) {
          if (boxOverlaps(candBox, p.box, 0) && polygonsIntersect(candPoly, p.poly)) {
            blockedByPoly = true;
            break;
          }
        }
        if (blockedByPoly) continue;

        for (const o of obsEntries) {
          if (boxOverlaps(candBox, o.box, 0) && polygonsIntersect(candPoly, o.poly)) {
            blockedByPoly = true;
            break;
          }
        }
        if (blockedByPoly) continue;

        for (const cap of capsuleEntries) {
          if (boxOverlaps(candBox, cap.box, 0) && polygonsIntersect(candPoly, cap.poly)) {
            blockedByPoly = true;
            break;
          }
        }
        if (blockedByPoly) continue;

        if (avoidSpecialFloors) {
          for (const sf of specialFloorEntries) {
            if (boxOverlaps(candBox, sf.box, 0) && polygonsIntersect(candPoly, sf.poly)) {
              blockedByPoly = true;
              break;
            }
          }
          if (blockedByPoly) continue;
        }

        valid.push({ x, z });
      }
    }
    return valid;
  };

  let candidates = collectCandidates(forbidden8, true);
  if (candidates.length === 0) {
    candidates = collectCandidates(forbidden4, true);
  }
  if (candidates.length === 0 && specialFloorEntries.length > 0) {
    candidates = collectCandidates(forbidden8, false);
    if (candidates.length === 0) {
      candidates = collectCandidates(forbidden4, false);
    }
  }
  if (candidates.length === 0) return null;
  return candidates[min(candidates.length - 1, M.floor(rng() * candidates.length))];
}
