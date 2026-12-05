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
 * 対称移動（鏡映）完了後のパネル表裏反転・厚み補正を行う（[P1-1]対応）
 * ExtrudeGeometry が初期姿勢(rotation.x = PI/2)で y: 0 -> -0.3 に配置されているため、
 * XZ平面内の対称軸で PI 回転した後に local Z 反転（scale.z *= -1）と回転補正を組み合わせることで
 * ワールドYの厚み範囲(0 .. -0.3)およびネオンリムの上面位置を常に維持する。
 *
 * @param {THREE.Quaternion} currentQuat 現在のクォータニオン
 * @param {THREE.Vector3} currentScale 現在のスケール
 * @param {THREE.Vector3} axisVec 対称軸ベクトル（XZ平面上の単位ベクトル）
 * @returns {{ endQuat: THREE.Quaternion, endScale: THREE.Vector3 }}
 */
export function computeMirrorTransform(currentQuat, currentScale, axisVec) {
  const qMirror = new THREE.Quaternion().setFromAxisAngle(axisVec, PI);
  const flippedQuat = currentQuat.clone().premultiply(qMirror);
  // ローカルZ軸まわり(法線方向)にPI回転して厚み・リムの表裏を上面側へ戻しつつ、
  // local Z反転(scale.z *= -1)と組み合わせて2D上の鏡映形状を正確に保つ
  const qLocalZPi = new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), PI);
  const endQuat = flippedQuat.multiply(qLocalZPi);
  const endScale = currentScale.clone();
  endScale.z *= -1;
  return { endQuat, endScale };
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

/**
 * 2つの2D多角形 polyA と polyB の面積が重なるか（単なる辺・頂点接触は許容）判定する
 */
export function polygonsIntersect(polyA, polyB) {
  if (
    polyA.length === polyB.length &&
    polyA.every(va => polyB.some(vb => abs(va.x - vb.x) < 1e-4 && abs(va.y - vb.y) < 1e-4))
  ) {
    return true;
  }

  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      if (doLineSegmentsIntersect(a1, a2, polyB[j], polyB[(j + 1) % polyB.length])) {
        return true;
      }
    }
  }

  const checkInside = (p1, p2) => {
    if (p1.some(v => isPointStrictlyInsidePolygon(v, p2))) return true;
    for (let i = 0; i < p1.length; i++) {
      const next = p1[(i + 1) % p1.length];
      if (isPointStrictlyInsidePolygon(V2((p1[i].x + next.x) / 2, (p1[i].y + next.y) / 2), p2)) {
        return true;
      }
    }
    const c = p1.reduce((acc, v) => acc.add(v), V2(0, 0)).divideScalar(p1.length);
    return isPointStrictlyInsidePolygon(c, p2);
  };

  return checkInside(polyA, polyB) || checkInside(polyB, polyA);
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
  const steps = max(36, M.ceil(max(abs(rotAngle) * 24, moveDist * 6)));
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
 * 特殊カード『転送』用：盤面内かつ他パネルと重ならない有効配置をランダムに1つ選出する（[P1-1]厚み維持対応）
 */
export function findValidRandomTeleportTransform(targetPanel, otherPanels, randFn = Math.random) {
  const origPos = targetPanel.position.clone();
  const origQuat = targetPanel.quaternion.clone();
  const origScale = targetPanel.scale.clone();
  const origVerts = getPanelVertices(targetPanel).map(v => ({ x: round(v.x), z: round(v.z) }));

  const validTransforms = [];
  const angles = [0, PI / 2, PI, -PI / 2];

  for (const isFlipped of [false, true]) {
    for (const ang of angles) {
      let qBase = new THREE.Quaternion().setFromEuler(new THREE.Euler(PI / 2, 0, ang, 'YXZ'));
      let sBase = V3(abs(origScale.x), abs(origScale.y), abs(origScale.z));
      if (isFlipped) {
        const mirrored = computeMirrorTransform(qBase, sBase, V3(1, 0, 0));
        qBase = mirrored.endQuat;
        sBase = mirrored.endScale;
      }

      targetPanel.position.set(0, 0, 0);
      targetPanel.quaternion.copy(qBase);
      targetPanel.scale.copy(sBase);
      targetPanel.updateMatrixWorld(true);

      const localVerts = getPanelVertices(targetPanel);
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      localVerts.forEach(v => {
        minX = min(minX, v.x);
        maxX = max(maxX, v.x);
        minZ = min(minZ, v.z);
        maxZ = max(maxZ, v.z);
      });

      const xStart = M.ceil(-10 - minX);
      const xEnd = M.floor(10 - maxX);
      const zStart = M.ceil(-10 - minZ);
      const zEnd = M.floor(10 - maxZ);

      for (let x = xStart; x <= xEnd; x++) {
        for (let z = zStart; z <= zEnd; z++) {
          targetPanel.position.set(x, 0, z);
          targetPanel.updateMatrixWorld(true);

          const rawVerts = getPanelVertices(targetPanel);
          const testVerts2D = rawVerts.map(v => V2(round(v.x), round(v.z)));
          const isIdentical =
            origVerts.length === rawVerts.length &&
            origVerts.every(ov => rawVerts.some(nv => round(nv.x) === ov.x && round(nv.z) === ov.z));
          if (isIdentical) continue;

          const overlapsOther = (otherPanels || []).some(other => {
            if (other === targetPanel || !other.visible) return false;
            const otherVerts = getPanelVertices(other).map(v => V2(round(v.x), round(v.z)));
            return polygonsIntersect(testVerts2D, otherVerts);
          });

          if (!overlapsOther) {
            validTransforms.push({
              pos: V3(x, 0, z),
              quat: targetPanel.quaternion.clone(),
              scale: targetPanel.scale.clone(),
            });
          }
        }
      }
    }
  }

  targetPanel.position.copy(origPos);
  targetPanel.quaternion.copy(origQuat);
  targetPanel.scale.copy(origScale);
  targetPanel.updateMatrixWorld(true);

  if (!validTransforms.length) return null;
  return validTransforms[M.floor(randFn() * validTransforms.length)];
}
