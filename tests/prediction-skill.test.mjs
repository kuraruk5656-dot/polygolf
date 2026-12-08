import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameState } from '../src/state.js';
import { resetTurnSkillFlags, isPredictionActiveForMoveCard } from '../src/battle-rules.js';
import { computeCardMoveTransform } from '../src/geometry.js';

function createDummyPanel(x = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry());
  mesh.position.set(x, 0.1, z);
  mesh.userData = {
    localPoints: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
  };
  mesh.updateMatrixWorld();
  return mesh;
}

test('isPredictionActiveForMoveCard: スキル5所持かつターン最初の移動カードのみ有効', () => {
  resetTurnSkillFlags();
  gameState.ownedSkills = [];
  const moveTranslate = { id: 7, '種類': '平行移動', type: 'translate' };
  const moveRotate = { id: 28, '種類': '回転移動', type: 'rotate', angle: 90 };
  const moveReflect = { id: 36, '種類': '対称移動', type: 'reflect', axisType: '|' };
  const specialCard = { id: 65, '種類': '特殊', type: 'special' };

  assert.equal(isPredictionActiveForMoveCard(moveTranslate), false);

  gameState.ownedSkills = [{ id: 5, 'スキル名': 'プレディクション' }];
  assert.equal(isPredictionActiveForMoveCard(specialCard), false);
  assert.equal(isPredictionActiveForMoveCard(moveTranslate), true);
  assert.equal(isPredictionActiveForMoveCard(moveRotate), true);
  assert.equal(isPredictionActiveForMoveCard(moveReflect), true);

  // 特殊カードのみ使用後は、次の移動カードが「ターン最初の移動カード」として有効のまま
  gameState.cardsPlayedThisTurn = 1;
  assert.equal(isPredictionActiveForMoveCard(moveTranslate), true);

  // 平行・回転・対称のいずれかを使用済みになると無効
  gameState.usedTranslateThisTurn = true;
  assert.equal(isPredictionActiveForMoveCard(moveRotate), false);

  resetTurnSkillFlags();
  gameState.usedRotateThisTurn = true;
  assert.equal(isPredictionActiveForMoveCard(moveReflect), false);

  resetTurnSkillFlags();
  gameState.usedReflectThisTurn = true;
  assert.equal(isPredictionActiveForMoveCard(moveTranslate), false);
});

test('computeCardMoveTransform: 平行・回転・対称の移動先座標と範囲外判定が正しいこと', () => {
  const panel = createDummyPanel(2, 3);

  const trRes = computeCardMoveTransform(
    panel,
    { type: 'translate', hasPierce: false },
    { pendingVec: new THREE.Vector3(3, 0, -2), blockers: [panel] }
  );
  assert.equal(Math.round(trRes.endPos.x), 5);
  assert.equal(Math.round(trRes.endPos.z), 1);
  assert.equal(trRes.isValid, true);

  const rotRes = computeCardMoveTransform(
    panel,
    { type: 'rotate', angle: 90, hasPierce: false },
    { rotCenter: new THREE.Vector3(2, 0, 3), selectedRotDir: 'cw', blockers: [panel] }
  );
  assert.equal(Math.round(rotRes.endPos.x), 2);
  assert.equal(Math.round(rotRes.endPos.z), 3);
  assert.equal(rotRes.isValid, true);

  const refRes = computeCardMoveTransform(
    panel,
    { type: 'reflect', axisType: '|', hasPierce: false },
    { rotCenter: new THREE.Vector3(4, 0, 3), blockers: [panel] }
  );
  assert.equal(Math.round(refRes.endPos.x), 6);
  assert.equal(Math.round(refRes.endPos.z), 3);
  assert.equal(refRes.endScale.z, -1);
  assert.equal(refRes.isValid, true);

  const oobRes = computeCardMoveTransform(
    panel,
    { type: 'translate', hasPierce: false },
    { pendingVec: new THREE.Vector3(9, 0, 0), blockers: [panel] }
  );
  assert.equal(oobRes.outOfBounds, true);
  assert.equal(oobRes.isValid, false);
});
