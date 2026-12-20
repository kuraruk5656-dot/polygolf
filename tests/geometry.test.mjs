import * as THREE from 'three';
import {
  polygonsIntersect,
  triangulatePolygon,
  checkRotateDirectionValid,
  doesRotationArcExitBoard,
  computeCardMoveTransform,
  checkFinalOverlap,
  checkReflectCollision,
  computeMirrorTransform,
} from '../src/geometry.js';

const PI = Math.PI;
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const P = a => a.map(([x, y]) => ({ x, y }));
const sq = (x, y, s) => P([[x, y], [x + s, y], [x + s, y + s], [x, y + s]]);
// L字（凹）
const L = P([[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]);
const cases = [
  ['同一座標・同一形状', polygonsIntersect(sq(0, 0, 2), sq(0, 0, 2)), true],
  ['辺接触のみ', polygonsIntersect(sq(0, 0, 2), sq(2, 0, 2)), false],
  ['頂点接触のみ', polygonsIntersect(sq(0, 0, 2), sq(2, 2, 2)), false],
  ['部分重なり', polygonsIntersect(sq(0, 0, 2), sq(1, 1, 2)), true],
  ['完全包含', polygonsIntersect(sq(0, 0, 6), sq(1, 1, 2)), true],
  ['凹図形のくぼみに収まる(接触のみ)', polygonsIntersect(L, sq(2, 2, 2)), false],
  ['凹図形の内部に内包', polygonsIntersect(L, sq(0.5, 0.5, 1)), true],
  ['凹図形のくぼみへ食い込む', polygonsIntersect(L, sq(1.5, 1.5, 2)), true],
  ['逆回り頂点順の同一形状', polygonsIntersect(sq(0, 0, 2), P([[0, 2], [2, 2], [2, 0], [0, 0]])), true],
  ['離れている', polygonsIntersect(sq(0, 0, 1), sq(5, 5, 1)), false],
  ['同一直線上頂点を含む', polygonsIntersect(P([[0, 0], [1, 0], [2, 0], [2, 2], [0, 2]]), sq(1, 1, 2)), true],
];

function makePanel(localPts, x = 0, z = 0, rot = 0) {
  const m = new THREE.Object3D();
  m.rotation.set(PI / 2, 0, rot);
  m.position.set(x, 0, z);
  m.userData = { localPoints: localPts.map(([lx, ly]) => V2(lx, ly)) };
  m.visible = true;
  m.updateMatrixWorld(true);
  return m;
}

const sqPts = (w, h = w) => [[0, 0], [w, 0], [w, h], [0, h]];
const lAsymPts = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [0, 2]];

// 1. 頂点同士が1点で接した図形から、他方の内部に侵入しない方向への平行移動（許可）
{
  const a = makePanel(sqPts(2), 0, 0);
  const b = makePanel(sqPts(2), 2, 2); // (2,2) で1点接触
  const blockers = [a, b];
  const slideRight = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(2, 0, 0), blockers });
  const moveAway = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(-1, 0, -1), blockers });
  const enterInterior = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(1, 0, 1), blockers });
  cases.push(
    ['1. 頂点1点接触から内部侵入しない平行移動(+2,0)を許可', slideRight.isValid, true],
    ['1. 頂点1点接触から離脱する平行移動(-1,-1)を許可', moveAway.isValid, true],
    ['1. 頂点1点接触から内部侵入する平行移動(+1,+1)を拒否', enterInterior.isValid, false],
  );
}

// 2. 辺同士がぴったり接した図形から、離れる方向および接した辺に沿ったスライド平行移動（許可）
{
  const a = makePanel(sqPts(2), 0, 0);
  const b = makePanel(sqPts(2), 2, 0); // x=2 で辺接触
  const blockers = [a, b];
  const slideUp = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(0, 0, 2), blockers });
  const slideDown = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(0, 0, -2), blockers });
  const leaveLeft = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(-2, 0, 0), blockers });
  const pushInto = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(1, 0, 0), blockers });
  // 斜辺同士が接した直角三角形の斜辺スライド
  const triA = makePanel([[0, 0], [2, 0], [0, 2]], 0, 0);
  const triB = makePanel([[2, 0], [2, 2], [0, 2]], 0, 0);
  const diagSlide = computeCardMoveTransform(triA, { type: 'translate', hasPierce: false }, { pendingVec: V3(1, 0, -1), blockers: [triA, triB] });
  cases.push(
    ['2. 辺接触から接辺に沿ったスライド平行移動(+z)を許可', slideUp.isValid, true],
    ['2. 辺接触から接辺に沿ったスライド平行移動(-z)を許可', slideDown.isValid, true],
    ['2. 辺接触から離れる平行移動(-x)を許可', leaveLeft.isValid, true],
    ['2. 辺接触から相手内部へ押し込む平行移動(+x)を拒否', pushInto.isValid, false],
    ['2. 斜辺接触から斜辺に沿ったスライド平行移動を許可', diagSlide.isValid, true],
  );
}

// 3. 凹多角形（L字型など）の窪みに別の図形が辺接触で噛み合う配置およびそこからの離脱（許可）
{
  const lPanel = makePanel(lAsymPts, 0, 0);
  const notchRect = makePanel(sqPts(2, 1), 1, 1); // [1,3]x[1,2] でL字の窪みにぴったり噛み合う
  const blockers = [lPanel, notchRect];
  const exitUp = computeCardMoveTransform(notchRect, { type: 'translate', hasPierce: false }, { pendingVec: V3(0, 0, 1), blockers });
  const exitRight = computeCardMoveTransform(notchRect, { type: 'translate', hasPierce: false }, { pendingVec: V3(1, 0, 0), blockers });
  const hitLeftArm = computeCardMoveTransform(notchRect, { type: 'translate', hasPierce: false }, { pendingVec: V3(-1, 0, 0), blockers });
  const hitBottomArm = computeCardMoveTransform(notchRect, { type: 'translate', hasPierce: false }, { pendingVec: V3(0, 0, -1), blockers });
  const lLeaveLeft = computeCardMoveTransform(lPanel, { type: 'translate', hasPierce: false }, { pendingVec: V3(-1, 0, 0), blockers });
  cases.push(
    ['3. 凹L字の窪みから上方向(+z)へ離脱を許可', exitUp.isValid, true],
    ['3. 凹L字の窪みから右方向(+x)へスライド離脱を許可', exitRight.isValid, true],
    ['3. 凹L字の縦腕へ侵入する左移動(-x)を拒否', hitLeftArm.isValid, false],
    ['3. 凹L字の横腕へ侵入する下移動(-z)を拒否', hitBottomArm.isValid, false],
    ['3. 凹L字側が窪みから離れる左移動(-x)を許可', lLeaveLeft.isValid, true],
  );
}

// 4. 回転の途中経過で他図形の頂点・辺を1点だけかすめる回転移動（許可）と、内部を貫通する回転移動（拒否）
{
  // (3,4) を (0,0) まわりに -90° 回転すると半径 5 の円弧上で (0,5) の1点のみを通る
  const mover = makePanel(sqPts(3, 4), 0, 0);
  const grazeEdge = makePanel(sqPts(2, 2), -1, 5); // 下辺 z=5 を (0,5) で1点かすめる
  const grazeCorner = makePanel(sqPts(2, 2), -2, 5); // 角 (0,5) を1点かすめる
  const pierceBody = makePanel(sqPts(2, 2), -1, 4); // 終点 [-4,0]x[0,3] とは非重複だが途中軌道が内部貫通
  // 狭小貫通角(約0.21°)のトンネリング検出検証: r^2=101 の角が r^2=100 の角をかすめ貫通する
  const thinBar = makePanel(sqPts(10, 1), -5, -5);
  const cornerBlocker = makePanel(sqPts(2, 2), 1, 3); // 相対位置 (6,8) => r^2=100 < 101
  cases.push(
    ['4. 回転途中で辺を1点だけかすめる軌道を許可', checkRotateDirectionValid(mover, V3(0, 0, 0), -PI / 2, false, [mover, grazeEdge]), true],
    ['4. 回転途中で頂点を1点だけかすめる軌道を許可', checkRotateDirectionValid(mover, V3(0, 0, 0), -PI / 2, false, [mover, grazeCorner]), true],
    ['4. 回転途中で内部を貫通する軌道を拒否', checkRotateDirectionValid(mover, V3(0, 0, 0), -PI / 2, false, [mover, pierceBody]), false],
    ['4. 回転途中の極小角度貫通(トンネリング)を拒否', checkRotateDirectionValid(thinBar, V3(-5, 0, -5), -PI / 2, false, [thinBar, cornerBlocker]), false],
  );
}

// 5. 移動元と移動先で図形が完全に重なる配置（拒否）
{
  const a = makePanel(lAsymPts, 0, 0);
  const otherSame = makePanel(lAsymPts, 3, 0);
  const zeroMove = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(0, 0, 0), blockers: [a] });
  const symSelf = computeCardMoveTransform(
    makePanel(sqPts(2), 0, 0),
    { type: 'rotate', angle: 180, hasPierce: false },
    { rotCenter: V3(1, 0, 1), selectedRotDir: 'cw', blockers: [] }
  );
  const moveOntoIdentical = computeCardMoveTransform(a, { type: 'translate', hasPierce: false }, { pendingVec: V3(3, 0, 0), blockers: [a, otherSame] });
  const pierceOntoIdentical = computeCardMoveTransform(a, { type: 'translate', hasPierce: true }, { pendingVec: V3(3, 0, 0), blockers: [a, otherSame] });
  const finalOverlapSame = checkFinalOverlap(a, V3(3, 0, 0), a.quaternion, [a, otherSame]);
  cases.push(
    ['5. 平行移動0マス（同位置）を拒否', zeroMove.isValid, false],
    ['5. 点対称図形の180°回転（同位置）を拒否', symSelf.isValid, false],
    ['5. 移動先に同一形状パネルが完全重複する平行移動を拒否', moveOntoIdentical.isValid, false],
    ['5. 【貫通】ありでも移動先の完全重複を拒否', pierceOntoIdentical.isValid, false],
    ['5. checkFinalOverlap が完全重複を検出', finalOverlapSame, true],
  );
}

// 6. 対称移動（鏡映）の開集合ベース衝突判定（境界接触許可・内部重なり/完全重複拒否）
{
  // 6-1. 対称移動後に頂点1点または辺でぴったり隣接（許可）
  const sqMove = makePanel(sqPts(2), 0, 0);
  const edgeRight = makePanel(sqPts(2), 2, 2); // 移動先 [0,2]x[2,4] と x=2 で辺接触
  const edgeBottom = makePanel(sqPts(2), 0, 4); // 移動先 [0,2]x[2,4] と z=4 で辺接触
  const vertexCorner = makePanel(sqPts(2), 4, 2); // (|)軸 x=2 で [2,4]x[0,2] と (4,2) で1点接触
  const diagEdge = makePanel(sqPts(2), 0, 2); // (/)軸 (2,2) で [2,4]x[2,4] と x=2 で辺接触
  const diagVertex = makePanel(sqPts(2), 4, 4); // (/)軸 (2,2) で [2,4]x[2,4] と (4,4) で1点接触
  cases.push(
    ['6-1. 対称移動(-)後に他パネルと辺接触のみを許可', checkReflectCollision(sqMove, V3(0, 0, 2), '-', [sqMove, edgeRight, edgeBottom]), false],
    ['6-1. 対称移動(|)後に他パネルと頂点1点接触のみを許可', checkReflectCollision(sqMove, V3(2, 0, 0), '|', [sqMove, vertexCorner]), false],
    ['6-1. 対称移動(/)後に他パネルと辺・頂点接触のみを許可', checkReflectCollision(sqMove, V3(2, 0, 2), '/', [sqMove, diagEdge, diagVertex]), false],
  );

  // 6-2. 凹多角形を対称移動させた結果、他パネルの窪みに辺接触で噛み合う配置（許可）
  const lHost = makePanel(lAsymPts, 4, 2, PI); // [1,4]x[1,2] U [3,4]x[0,1]（窪みは [1,3]x[0,1]）
  const lMover = makePanel(lAsymPts, 0, 3, 0); // (-)軸 z=2 で [0,3]x[0,1] U [0,1]x[-1,0] へ移動し窪みに噛み合う
  const lHostBase = makePanel(lAsymPts, 0, 0, 0); // 窪み [1,3]x[1,2]
  const rectMover = makePanel(sqPts(2, 1), 1, 2); // (-)軸 z=2 で [1,3]x[1,2] へ移動し窪みに噛み合う
  cases.push(
    ['6-2. 凹L字を対称移動(-)して相手L字の窪みに辺接触で噛み合う配置を許可', checkReflectCollision(lMover, V3(0, 0, 2), '-', [lMover, lHost]), false],
    ['6-2. 長方形を対称移動(-)して凹L字の窪みに辺接触で噛み合う配置を許可', checkReflectCollision(rectMover, V3(0, 0, 2), '-', [rectMover, lHostBase]), false],
  );

  // 6-3. 対称移動後に一部重なる配置および完全に重なる配置（拒否）
  const lPartialMover = makePanel(lAsymPts, 0, 2, 0); // (-)軸 z=2 で [0,3]x[1,2] が lHost と一部重複
  const lExactTarget = makePanel(lAsymPts, 0, 3, 0);
  const mirrorExact = computeMirrorTransform(lExactTarget.quaternion, lExactTarget.scale, V3(1, 0, 0));
  lExactTarget.position.set(0, 0, 1); // z'=4-3=1
  lExactTarget.quaternion.copy(mirrorExact.endQuat);
  lExactTarget.scale.copy(mirrorExact.endScale);
  lExactTarget.updateMatrixWorld(true);
  const refPartial = computeCardMoveTransform(lPartialMover, { type: 'reflect', axisType: '-', hasPierce: true }, { rotCenter: V3(0, 0, 2), blockers: [lPartialMover, lHost] });
  const refExact = computeCardMoveTransform(lMover, { type: 'reflect', axisType: '-', hasPierce: true }, { rotCenter: V3(0, 0, 2), blockers: [lMover, lExactTarget] });
  cases.push(
    ['6-3. 対称移動(-)後に他パネルと一部重なる配置を拒否 (checkReflectCollision)', checkReflectCollision(lPartialMover, V3(0, 0, 2), '-', [lPartialMover, lHost]), true],
    ['6-3. 対称移動(-)後に他パネルと一部重なる配置を拒否 (computeCardMoveTransform)', refPartial.isValid, false],
    ['6-3. 対称移動(-)後に他パネルと完全に重なる配置を拒否 (checkReflectCollision)', checkReflectCollision(lMover, V3(0, 0, 2), '-', [lMover, lExactTarget]), true],
    ['6-3. 対称移動(-)後に他パネルと完全に重なる配置を拒否 (computeCardMoveTransform)', refExact.isValid, false],
  );
}

// 7. 180°回転移動の盤面外壁衝突判定（盤面外を経由する軌道を禁止・片側のみ有効／貫通無効／壁接点は許可）
{
  // 7-1. 2x2 [7,9]x[8,10] を (7,8) まわりに 180°回転 → 終点 [5,7]x[6,8] は盤面内
  // CW(-π): (9,10) が +Z を経由して z=8+2√2≈10.828 > 10 で禁止
  // CCW(+π): 最大 x=7+2√2≈9.828 <= 10, 最小 z=8-2√2≈5.172 >= -10 で許可
  const nearEdge = makePanel(sqPts(2, 2), 7, 8);
  const oneSideCw = checkRotateDirectionValid(nearEdge, V3(7, 0, 8), -PI, false, [nearEdge]);
  const oneSideCcw = checkRotateDirectionValid(nearEdge, V3(7, 0, 8), PI, false, [nearEdge]);
  const oneSideTransformCw = computeCardMoveTransform(
    nearEdge,
    { type: 'rotate', angle: 180, hasPierce: false },
    { rotCenter: V3(7, 0, 8), selectedRotDir: 'cw', blockers: [nearEdge] }
  );
  const oneSideTransformCcw = computeCardMoveTransform(
    nearEdge,
    { type: 'rotate', angle: 180, hasPierce: false },
    { rotCenter: V3(7, 0, 8), selectedRotDir: 'ccw', blockers: [nearEdge] }
  );
  // 7-2. 隅 2x2 [8,10]x[8,10] を (8,8) まわりに 180°回転 → 終点 [6,8]x[6,8] は盤面内
  //   貫通なし: 両方向とも盤面外経由のため拒否
  //   貫通あり: 盤面外経由を許可
  const cornerPanel = makePanel(sqPts(2, 2), 8, 8);
  const cornerPierceCw = computeCardMoveTransform(
    cornerPanel,
    { type: 'rotate', angle: 180, hasPierce: true },
    { rotCenter: V3(8, 0, 8), selectedRotDir: 'cw', blockers: [cornerPanel] }
  );
  // 7-3. 壁際 2x1 [8,10]x[0,1] を (8,0) まわりに 180°回転：
  //   CW(-π): (10,1) は +Z 通過のみ (x<=10) → 許可
  //   CCW(+π): (10,1) が +X 通過で x=8+√5≈10.236 > 10 → 拒否
  const wallEdgeRect = makePanel(sqPts(2, 1), 8, 0);
  // 7-4. 右壁 x=10 ちょうどに接するだけの三角形（外へ出ない）→ 許可
  const wallGrazeTri = makePanel([V2(0, 0), V2(2, 0), V2(0, -1)], 8, 0);
  cases.push(
    ['7-1. 180°回転で盤面外を経由する CW 方向を拒否 (checkRotateDirectionValid)', oneSideCw, false],
    ['7-1. 180°回転で盤面内に収まる CCW 方向を許可 (checkRotateDirectionValid)', oneSideCcw, true],
    ['7-1. 180°回転で盤面外を経由する CW を outOfBounds で拒否 (computeCardMoveTransform)', oneSideTransformCw.outOfBounds && !oneSideTransformCw.isValid, true],
    ['7-1. 180°回転で盤面内に収まる CCW を許可 (computeCardMoveTransform)', oneSideTransformCcw.isValid, true],
    ['7-2. 隅パネルの180°回転 CW を拒否（貫通なし）', checkRotateDirectionValid(cornerPanel, V3(8, 0, 8), -PI, false, [cornerPanel]), false],
    ['7-2. 隅パネルの180°回転 CCW を拒否（貫通なし）', checkRotateDirectionValid(cornerPanel, V3(8, 0, 8), PI, false, [cornerPanel]), false],
    ['7-2. 隅パネルの180°回転 CW を貫通ありで許可 (checkRotateDirectionValid)', checkRotateDirectionValid(cornerPanel, V3(8, 0, 8), -PI, true, [cornerPanel]), true],
    ['7-2. 隅パネルの180°回転 CW を貫通ありで許可 (computeCardMoveTransform)', !cornerPierceCw.outOfBounds && cornerPierceCw.isValid, true],
    ['7-3. 壁際2x1の180°回転 CW（盤面内経由）を許可', doesRotationArcExitBoard(wallEdgeRect, V3(8, 0, 0), -PI, 10), false],
    ['7-3. 壁際2x1の180°回転 CCW（+Xはみ出し x≈10.236）を拒否', doesRotationArcExitBoard(wallEdgeRect, V3(8, 0, 0), PI, 10), true],
    ['7-4. 右壁に接するのみの180°回転（外へ出ない）を許可', doesRotationArcExitBoard(wallGrazeTri, V3(8, 0, 0), PI, 10), false],
  );
}

let ng = 0;
for (const [n, got, exp] of cases) { if (got !== exp) ng++; console.log(got === exp ? 'OK ' : 'NG ', n, got); }
console.log('L tri count', triangulatePolygon(L).length);
process.exit(ng ? 1 : 0);
