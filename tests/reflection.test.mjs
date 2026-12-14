// tests/reflection.test.mjs
// 対称移動（鏡映変換）の座標・姿勢・表裏厚み維持およびカード記号パース検証

const makeDummyEl = () => ({
  style: { setProperty: () => {} },
  classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  setAttribute: () => {},
  addEventListener: () => {},
  querySelectorAll: () => [],
  appendChild: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
  innerText: '',
  innerHTML: '',
  onclick: null,
});
const els = new Map();
globalThis.document = {
  getElementById: (id) => {
    if (!els.has(id)) els.set(id, makeDummyEl());
    return els.get(id);
  },
  querySelectorAll: () => [],
  createElement: () => makeDummyEl(),
  addEventListener: () => {},
  body: makeDummyEl(),
};
globalThis.window = { innerWidth: 1280, innerHeight: 720 };

import * as THREE from 'three';
const {
  CARD_MASTER,
  SHAPE_KEYS,
  getShapeVertices,
} = await import('../src/masters.js');
const {
  computeMirrorTransform,
  getPanelVertices,
  strictSnap,
  snapRotation,
  checkReflectCollision,
  isSamePolygonPlacement,
  computeCardMoveTransform,
} = await import('../src/geometry.js');
const { parseCardAttributes } = await import('../src/battle-rules.js');

const PI = Math.PI;
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error('NG:', msg);
  }
}

const exactReflect2D = (verts, cx, cz, ax, az) =>
  verts.map((v) => {
    const dx = v.x - cx;
    const dz = v.z - cz;
    const dot = dx * ax + dz * az;
    return {
      x: Math.round(cx + 2 * dot * ax - dx),
      z: Math.round(cz + 2 * dot * az - dz),
    };
  });

const axisSpecs = [
  ['-', V3(1, 0, 0)],
  ['|', V3(0, 0, 1)],
  ['/', V3(1, 0, -1).normalize()],
  ['\\', V3(1, 0, 1).normalize()],
];

// 1. 全図形 × 全4回転初期姿勢 × 全4軸 × 連続対称移動で頂点座標・押し出し厚み・リム高さが完全一致すること
const testShapes = SHAPE_KEYS;
for (const shapeKey of testShapes) {
  const pts = getShapeVertices(shapeKey).map(([x, y]) => V2(x, y));
  for (const rotP of [0, PI / 2, PI, -PI / 2]) {
    for (const [axis1, vec1] of axisSpecs) {
      for (const [axis2, vec2] of axisSpecs) {
        const mesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.3, bevelEnabled: false })
        );
        mesh.rotation.set(PI / 2, 0, rotP);
        mesh.position.set(2, 0, 3);
        const rim = new THREE.Object3D();
        rim.userData = { surfaceHeight: 0.34 };
        mesh.add(rim);
        mesh.userData = { localPoints: pts, rimRibbon: rim };
        strictSnap(mesh);

        const centers = [V3(0, 0, 0), V3(-1, 0, 2)];
        const steps = [
          [axis1, vec1, centers[0]],
          [axis2, vec2, centers[1]],
        ];

        for (const [axType, axVec, center] of steps) {
          const before = getPanelVertices(mesh).map((v) => ({
            x: Math.round(v.x),
            z: Math.round(v.z),
          }));
          const expected = exactReflect2D(before, center.x, center.z, axVec.x, axVec.z);

          const qMirror = new THREE.Quaternion().setFromAxisAngle(axVec, PI);
          const endPos = mesh.position.clone().sub(center).applyQuaternion(qMirror).add(center);
          endPos.y = 0;
          const { endQuat, endScale } = computeMirrorTransform(mesh.quaternion, mesh.scale, axVec);

          mesh.position.copy(endPos);
          mesh.quaternion.copy(endQuat);
          mesh.scale.copy(endScale);
          strictSnap(mesh);

          const actual = getPanelVertices(mesh).map((v) => ({
            x: Math.round(v.x),
            z: Math.round(v.z),
          }));
          assert(
            JSON.stringify(actual) === JSON.stringify(expected),
            `対称移動頂点一致 (${shapeKey}, rot=${rotP.toFixed(2)}, axis=${axType}): actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`
          );

          const rimWorld = V3(0, 0, 0).applyMatrix4(rim.matrixWorld);
          const topWorld = V3(0, 0, 0).applyMatrix4(mesh.matrixWorld);
          const botWorld = V3(0, 0, 0.3).applyMatrix4(mesh.matrixWorld);
          const minY = Math.min(topWorld.y, botWorld.y);
          const maxY = Math.max(topWorld.y, botWorld.y);
          assert(
            Math.abs(rimWorld.y - 0.34) < 1e-4 && Math.abs(maxY) < 1e-4 && Math.abs(minY + 0.3) < 1e-4,
            `押し出し厚み・リム高さ維持 (${shapeKey}, axis=${axType}): rimY=${rimWorld.y}, minY=${minY}, maxY=${maxY}`
          );
        }
      }
    }
  }
}

// 2. 対称移動後のパネルが裏返しゴール枠（createGoalFrameGroup + solveStagePlacements 相当）と一致すること
for (const shapeKey of SHAPE_KEYS) {
  const pts = getShapeVertices(shapeKey).map(([x, y]) => V2(x, y));
  for (const rotP of [0, PI / 2, PI, -PI / 2]) {
    const p = new THREE.Object3D();
    p.rotation.set(PI / 2, 0, rotP);
    p.userData = { localPoints: pts };
    const { endQuat, endScale } = computeMirrorTransform(p.quaternion, p.scale, V3(0, 0, 1));
    p.quaternion.copy(endQuat);
    p.scale.copy(endScale);
    snapRotation(p);
    p.updateMatrixWorld(true);
    const pVerts = getPanelVertices(p).map((v) => ({ x: Math.round(v.x), z: Math.round(v.z) }));

    const h = new THREE.Object3D();
    h.rotation.set(PI / 2, 0, -rotP);
    h.scale.x = -1;
    h.userData = { localPoints: pts };
    h.updateMatrixWorld(true);
    const hVerts = getPanelVertices(h).map((v) => ({ x: Math.round(v.x), z: Math.round(v.z) }));

    assert(
      JSON.stringify(pVerts) === JSON.stringify(hVerts),
      `裏返しゴール枠と対称移動(|)後の頂点が一致 (${shapeKey}, rot=${rotP})`
    );
  }
}

// 3. checkReflectCollision & isSamePolygonPlacement の整合性検証
{
  const pts = getShapeVertices(SHAPE_KEYS[6]).map(([x, y]) => V2(x, y)); // L字型
  const makeTestMesh = (x, z) => {
    const m = new THREE.Object3D();
    m.rotation.set(PI / 2, 0, 0);
    m.position.set(x, 0, z);
    m.userData = { localPoints: pts };
    m.visible = true;
    m.updateMatrixWorld(true);
    return m;
  };
  const mover = makeTestMesh(2, 3);
  const blockerAtExpected = makeTestMesh(2, -3);
  blockerAtExpected.rotation.set(PI / 2, 0, 0);
  const blockerMirrored = new THREE.Object3D();
  blockerMirrored.rotation.set(PI / 2, 0, 0);
  blockerMirrored.position.set(2, 0, -3);
  const mTrans = computeMirrorTransform(blockerAtExpected.quaternion, blockerAtExpected.scale, V3(1, 0, 0));
  blockerMirrored.quaternion.copy(mTrans.endQuat);
  blockerMirrored.scale.copy(mTrans.endScale);
  blockerMirrored.userData = { localPoints: pts };
  blockerMirrored.visible = true;
  blockerMirrored.updateMatrixWorld(true);

  assert(
    checkReflectCollision(mover, V3(0, 0, 0), '-', [mover, blockerMirrored]) === true,
    'checkReflectCollision が正しい水平対称移動先の重なりを検出すること'
  );
  const farBlocker = makeTestMesh(-8, -8);
  assert(
    checkReflectCollision(mover, V3(0, 0, 0), '-', [mover, farBlocker]) === false,
    'checkReflectCollision が重ならない配置では false を返すこと'
  );

  // 二等辺三角形 (TRI_ISO: [0,0],[2,0],[1,2]) を対称軸(|) x=1 で反転すると同一配置（移動無効）になること
  const isoPts = getShapeVertices('TRI_ISO').map(([x, y]) => V2(x, y));
  const isoMesh = new THREE.Object3D();
  isoMesh.rotation.set(PI / 2, 0, 0);
  isoMesh.position.set(0, 0, 0);
  isoMesh.userData = { localPoints: isoPts };
  isoMesh.updateMatrixWorld(true);
  const isoCenter = V3(1, 0, 0); // x = 1 の縦軸
  const qM = new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), PI);
  const isoEndPos = isoMesh.position.clone().sub(isoCenter).applyQuaternion(qM).add(isoCenter);
  const isoMirror = computeMirrorTransform(isoMesh.quaternion, isoMesh.scale, V3(0, 0, 1));
  assert(
    isSamePolygonPlacement(isoMesh, isoEndPos, isoMirror.endQuat, isoMirror.endScale) === true,
    '対称軸が図形の対称軸と一致する場合は isSamePolygonPlacement === true となること'
  );

  // 3-2. 対称移動の開集合ベース衝突判定（頂点・辺接触許可、凹窪み噛み合い許可、部分/完全重なり拒否）
  const sqPts = [V2(0, 0), V2(2, 0), V2(2, 2), V2(0, 2)];
  const makeSqMesh = (x, z) => {
    const m = new THREE.Object3D();
    m.rotation.set(PI / 2, 0, 0);
    m.position.set(x, 0, z);
    m.userData = { localPoints: sqPts };
    m.visible = true;
    m.updateMatrixWorld(true);
    return m;
  };
  const sqMover = makeSqMesh(0, 0);
  const sqEdgeNeighbor = makeSqMesh(2, 2); // (-)軸 z=2 で [0,2]x[2,4] と辺接触
  const sqVertexNeighbor = makeSqMesh(4, 2); // (|)軸 x=2 で [2,4]x[0,2] と頂点1点接触
  assert(
    checkReflectCollision(sqMover, V3(0, 0, 2), '-', [sqMover, sqEdgeNeighbor]) === false,
    '対称移動後に辺でぴったり隣接する配置が許可されること'
  );
  assert(
    checkReflectCollision(sqMover, V3(2, 0, 0), '|', [sqMover, sqVertexNeighbor]) === false,
    '対称移動後に頂点1点で接する配置が許可されること'
  );

  // 凹L字の窪みへ別のL字が対称移動で辺接触噛み合いする配置（許可）と一部重なり（拒否）
  const lHost = new THREE.Object3D();
  lHost.rotation.set(PI / 2, 0, PI);
  lHost.position.set(4, 0, 2); // [1,4]x[1,2] U [3,4]x[0,1]（窪み [1,3]x[0,1]）
  lHost.userData = { localPoints: pts };
  lHost.visible = true;
  lHost.updateMatrixWorld(true);

  const lInterlockMover = makeTestMesh(0, 3); // (-)軸 z=2 で [0,3]x[0,1] U [0,1]x[-1,0]
  assert(
    checkReflectCollision(lInterlockMover, V3(0, 0, 2), '-', [lInterlockMover, lHost]) === false,
    '凹多角形を対称移動させて他パネルの窪みに辺接触で噛み合う配置が許可されること'
  );
  assert(
    computeCardMoveTransform(
      lInterlockMover,
      { type: 'reflect', axisType: '-', hasPierce: true },
      { rotCenter: V3(0, 0, 2), blockers: [lInterlockMover, lHost] }
    ).isValid === true,
    'computeCardMoveTransform でも対称移動の凹窪み辺接触噛み合いが isValid === true となること'
  );

  const lPartialMover = makeTestMesh(0, 2); // (-)軸 z=2 で [0,3]x[1,2] が lHost と一部重なる
  assert(
    checkReflectCollision(lPartialMover, V3(0, 0, 2), '-', [lPartialMover, lHost]) === true,
    '対称移動後に他パネルと一部重なる配置が拒否されること'
  );
  assert(
    computeCardMoveTransform(
      lPartialMover,
      { type: 'reflect', axisType: '-', hasPierce: true },
      { rotCenter: V3(0, 0, 2), blockers: [lPartialMover, lHost] }
    ).isValid === false,
    'computeCardMoveTransform でも対称移動の一部重複が拒否されること'
  );
}

// 4. CARD_MASTER の対称移動・平行移動記号パース検証
const reflectCards = CARD_MASTER.filter((c) => c['種類'] === '対称移動');
assert(reflectCards.length === 18, `対称移動カードが18枚存在すること (actual=${reflectCards.length})`);
for (const c of reflectCards) {
  const p = parseCardAttributes(c);
  const name = c['カード名'];
  const expectedAxis = name.includes('―')
    ? '-'
    : name.includes('｜')
      ? '|'
      : name.includes('／')
        ? '/'
        : '\\';
  assert(
    p.type === 'reflect' && p.axisType === expectedAxis,
    `カード「${name}」(ID ${c.id}) の axisType が '${expectedAxis}' であること (actual='${p.axisType}')`
  );
}

// チュートリアル等の明示 axisType が維持されること
const tutParsed = parseCardAttributes({
  'カード名': '対称移動（チュートリアル）',
  '種類': '対称移動',
  '効果': '垂直な直線を軸に対称移動する',
  'コスト': '0',
  axisType: '|',
});
assert(tutParsed.axisType === '|', '明示指定された axisType が維持されること');

// 平行移動カードの ↑↓・≦・≦X パース検証
for (const id of [4, 5, 6]) {
  const c = CARD_MASTER.find((x) => x.id === id);
  const p = parseCardAttributes(c);
  assert(p.dirMode === 'vertical', `ID ${id} (${c['カード名']}) の dirMode が 'vertical' であること`);
}
for (const id of [1, 2, 3]) {
  const c = CARD_MASTER.find((x) => x.id === id);
  const p = parseCardAttributes(c);
  assert(p.dirMode === 'horizontal', `ID ${id} (${c['カード名']}) の dirMode が 'horizontal' であること`);
}
for (const [id, expLimit] of [
  [15, 2],
  [16, 3],
  [17, 4],
  [18, 6],
  [25, 3],
  [26, 6],
  [27, 5],
]) {
  const c = CARD_MASTER.find((x) => x.id === id);
  const p = parseCardAttributes(c);
  assert(
    p.distMode === 'lte' && p.limit === expLimit,
    `ID ${id} (${c['カード名']}) が distMode='lte', limit=${expLimit} であること (got ${p.distMode}, ${p.limit})`
  );
}
{
  const c23 = CARD_MASTER.find((x) => x.id === 23);
  const p23 = parseCardAttributes(c23);
  assert(p23.distMode === 'x_max' && p23.limit === null, 'ID 23 が distMode=x_max であること');
}

if (failures > 0) {
  console.error(`❌ reflection.test.mjs 失敗: ${failures}件`);
  process.exit(1);
}
console.log('✅ reflection.test.mjs 全件合格');
