import { polygonsIntersect, triangulatePolygon } from '../src/geometry.js';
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
let ng = 0;
for (const [n, got, exp] of cases) { if (got !== exp) ng++; console.log(got === exp ? 'OK ' : 'NG ', n, got); }
console.log('L tri count', triangulatePolygon(L).length);
process.exit(ng ? 1 : 0);
