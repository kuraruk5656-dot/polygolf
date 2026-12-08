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
    outOfBounds = getPanelVertices(testPanel).some(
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

const GEOM_EPS = 1e-5;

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

/** 点 p が反時計回り三角形 (a,b,c) の内部または辺上にあるか（頂点座標と一致する点は含めない） */
function pointBlocksEar(p, a, b, c) {
  const same = q => abs(p.x - q.x) < GEOM_EPS && abs(p.y - q.y) < GEOM_EPS;
  if (same(a) || same(b) || same(c)) return false;
  return cross2(a, b, p) >= -GEOM_EPS && cross2(b, c, p) >= -GEOM_EPS && cross2(c, a, p) >= -GEOM_EPS;
}

/**
 * 単純多角形（凸・凹）を耳切り法で三角形分割する。頂点の巻き方向は問わない。
 * 同一直線上の頂点は面積ゼロの三角形を作らず除去する。
 * @returns {{x:number,y:number}[][]} 反時計回り三角形の配列
 */
export function triangulatePolygon(poly) {
  let pts = poly.map(p => ({ x: p.x, y: p.y }));
  if (pts.length < 3) return [];
  if (polyArea2(pts) < 0) pts = pts.reverse();
  const tris = [];
  let guard = pts.length * pts.length + 16;
  while (pts.length > 3 && guard-- > 0) {
    const n = pts.length;
    let clipped = false;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const cur = pts[i];
      const next = pts[(i + 1) % n];
      const cr = cross2(prev, cur, next);
      if (abs(cr) < GEOM_EPS) {
        pts.splice(i, 1);
        clipped = true;
        break;
      }
      if (cr < 0) continue;
      let isEar = true;
      for (let j = 0; j < n; j++) {
        if (j === i || j === (i - 1 + n) % n || j === (i + 1) % n) continue;
        if (pointBlocksEar(pts[j], prev, cur, next)) {
          isEar = false;
          break;
        }
      }
      if (isEar) {
        tris.push([prev, cur, next]);
        pts.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) {
      // 数値誤差で耳が見つからない場合の保険：先頭頂点を強制的に切り落として進行を保証する
      const n2 = pts.length;
      tris.push([pts[n2 - 1], pts[0], pts[1]]);
      pts.splice(0, 1);
    }
  }
  if (pts.length === 3 && abs(cross2(pts[0], pts[1], pts[2])) >= GEOM_EPS) {
    tris.push(cross2(pts[0], pts[1], pts[2]) > 0 ? pts : [pts[0], pts[2], pts[1]]);
  }
  return tris.filter(t => abs(cross2(t[0], t[1], t[2])) >= GEOM_EPS);
}

/** 2つの三角形が重なるか（margin > 0 なら辺・頂点接触を除外、margin < 0 なら接触も検出）を SAT で厳密判定する */
function trianglesOverlap(t1, t2, margin = GEOM_EPS) {
  for (const tri of [t1, t2]) {
    for (let i = 0; i < 3; i++) {
      const a = tri[i];
      const b = tri[(i + 1) % 3];
      let nx = -(b.y - a.y);
      let ny = b.x - a.x;
      const len = M.sqrt(nx * nx + ny * ny);
      if (len < 1e-12) continue;
      nx /= len;
      ny /= len;
      let min1 = Infinity, max1 = -Infinity, min2 = Infinity, max2 = -Infinity;
      for (const v of t1) {
        const d = v.x * nx + v.y * ny;
        min1 = min(min1, d);
        max1 = max(max1, d);
      }
      for (const v of t2) {
        const d = v.x * nx + v.y * ny;
        min2 = min(min2, d);
        max2 = max(max2, d);
      }
      if (max1 <= min2 + margin || max2 <= min1 + margin) return false;
    }
  }
  return true;
}

const triBox = t => ({
  minX: min(t[0].x, t[1].x, t[2].x),
  maxX: max(t[0].x, t[1].x, t[2].x),
  minY: min(t[0].y, t[1].y, t[2].y),
  maxY: max(t[0].y, t[1].y, t[2].y),
});

function polygonsOverlapWithMargin(polyA, polyB, margin = GEOM_EPS) {
  if (!polyA || !polyB || polyA.length < 3 || polyB.length < 3) return false;
  const trisA = triangulatePolygon(polyA).map(t => ({ t, box: triBox(t) }));
  if (!trisA.length) return false;
  const trisB = triangulatePolygon(polyB).map(t => ({ t, box: triBox(t) }));
  for (const a of trisA) {
    for (const b of trisB) {
      if (a.box.maxX <= b.box.minX + margin || b.box.maxX <= a.box.minX + margin) continue;
      if (a.box.maxY <= b.box.minY + margin || b.box.maxY <= a.box.minY + margin) continue;
      if (trianglesOverlap(a.t, b.t, margin)) return true;
    }
  }
  return false;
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

/**
 * 平行移動・回転移動のスイープ経路上で他パネルと衝突するか判定する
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
  const visibleOthers = (otherPanels || []).filter(p => p !== movingPanel && p.visible);
  if (!visibleOthers.length) return false;

  const moveDist = startPos.distanceTo(endPos);
  // 大半径回転でも弧長 0.25 以下の刻みになるよう、最遠頂点の回転半径からステップ数を細分化する（[P1-23]）
  let maxRadius = 0;
  if (rotPivot) {
    getPanelVertices(movingPanel).forEach(v => {
      maxRadius = max(maxRadius, hypot2D(v.x - rotPivot.x, v.z - rotPivot.z));
    });
  }
  const steps = max(36, M.ceil(max(abs(rotAngle) * 24, moveDist * 6, (maxRadius * abs(rotAngle)) / 0.25)));
  const origPos = movingPanel.position.clone();
  const origQuat = movingPanel.quaternion.clone();
  let collided = false;

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    if (rotPivot && rotAxis) {
      movingPanel.position.copy(startPos).sub(rotPivot).applyAxisAngle(rotAxis, rotAngle * t).add(rotPivot);
      movingPanel.quaternion.copy(startQuat).premultiply(new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle * t));
    } else {
      movingPanel.position.lerpVectors(startPos, endPos, t);
      movingPanel.quaternion.slerpQuaternions(startQuat, endQuat, t);
    }

    movingPanel.updateMatrixWorld();
    const movingPoly = getPanelVertices(movingPanel).map(v => V2(v.x, v.z));
    if (visibleOthers.some(other => polygonsIntersect(movingPoly, getPanelVertices(other).map(v => V2(v.x, v.z))))) {
      collided = true;
      break;
    }
  }

  movingPanel.position.copy(origPos);
  movingPanel.quaternion.copy(origQuat);
  movingPanel.updateMatrixWorld();
  return collided;
}

/**
 * 移動完了地点（最終姿勢）で他パネルと重なるか判定する（【貫通】持ち・対称移動用）
 */
export function checkFinalOverlap(movingPanel, endPos, endQuat, otherPanels, isMirror = false, endScale = null) {
  const visibleOthers = (otherPanels || []).filter(p => p !== movingPanel && p.visible);
  if (!visibleOthers.length) return false;

  const origPos = movingPanel.position.clone();
  const origQuat = movingPanel.quaternion.clone();
  const origScale = movingPanel.scale.clone();

  movingPanel.position.copy(endPos);
  movingPanel.quaternion.copy(endQuat);
  if (endScale) {
    movingPanel.scale.copy(endScale);
  } else if (isMirror) {
    movingPanel.scale.x *= -1;
  }
  movingPanel.updateMatrixWorld(true);

  const movingPoly = getPanelVertices(movingPanel).map(v => V2(round(v.x), round(v.z)));
  const overlapped = visibleOthers.some(other => {
    const otherPoly = getPanelVertices(other).map(v => V2(round(v.x), round(v.z)));
    return polygonsIntersect(movingPoly, otherPoly);
  });

  movingPanel.position.copy(origPos);
  movingPanel.quaternion.copy(origQuat);
  movingPanel.scale.copy(origScale);
  movingPanel.updateMatrixWorld(true);
  return overlapped;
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
 * 特殊カード『転送』用：盤面内かつ他パネルと重ならない有効配置をランダムに1つ選出する。
 * 暗黙の Math.random フォールバックは廃止し、rng（0以上1未満を返す疑似乱数関数）の明示指定を必須とする（[P2-19]）。
 * 軽量 probe 方式：姿勢ごとの頂点変換は1回のみ。以降は整数平行移動＋AABB事前判定で候補を弾く。
 */
export function findValidRandomTeleportTransform(targetPanel, otherPanels, rng) {
  if (typeof rng !== 'function') {
    throw new TypeError('findValidRandomTeleportTransform: rng（疑似乱数生成関数）の指定が必須です');
  }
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
    for (const isFlipped of [false, true]) {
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
            if (!blocked) valid.push({ x, z, poseIdx });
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
    if (obs && typeof obs.x === 'number' && typeof obs.z === 'number' && typeof obs.width === 'number') {
      const h = obs.height ?? obs.depth ?? 1;
      return [V2(obs.x, obs.z), V2(obs.x + obs.width, obs.z), V2(obs.x + obs.width, obs.z + h), V2(obs.x, obs.z + h)];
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
