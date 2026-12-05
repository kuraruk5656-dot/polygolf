// ============================================================================
// map-core.js - 階層型DAGマップ生成・ルート制約検証・進行判定モジュール
// 完全無依存リーフモジュール（DOM / Three.js / masters.js 非依存）
// ============================================================================

export class MapCore {
  constructor(options = {}) {
    this.totalFloors = options.totalFloors || 18;
    this.maxNodesPerFloor = options.maxNodesPerFloor || 4;
    this.minHardFloor = options.minHardFloor ?? 4;
    this.maxHardPerRoute = options.maxHardPerRoute ?? 4;
    this.maxFreeShopPerRoute = options.maxFreeShopPerRoute ?? 2;
    this.maxFreeRestPerRoute = options.maxFreeRestPerRoute ?? 3;
    this.floors = [];
    this.nodeMap = new Map();
    this.currentNodeId = null;
    this.visitedNodeIds = new Set();
    this.completedNodeIds = new Set();
    this.validationReport = null;
  }

  generate(seed = Date.now()) {
    let rngState = (seed % 2147483647) || 123456789;
    const rand = () => {
      rngState = (rngState * 48271) % 2147483647;
      return (rngState - 1) / 2147483646;
    };
    const randInt = (minV, maxV) => Math.floor(rand() * (maxV - minV + 1)) + minV;

    for (let attempt = 0; attempt < 60; attempt++) {
      if (this._tryBuildGraph(rand, randInt)) {
        this.currentNodeId = null;
        this.visitedNodeIds.clear();
        this.completedNodeIds.clear();
        this.validationReport = this.validateAllRoutes();
        return this.floors;
      }
    }

    throw new Error('MapCore: 有効なマップ生成に失敗しました。');
  }

  _tryBuildGraph(rand, randInt) {
    this.floors = [];
    this.nodeMap.clear();
    const LANE_COUNT = 6;

    for (let f = 1; f <= this.totalFloors; f++) {
      let count;
      if (f === 1 || f === this.totalFloors) {
        count = 1;
      } else if (f === 16 || f === 17) {
        count = randInt(2, 3);
      } else if (f === 2) {
        count = randInt(3, 4);
      } else {
        const r = rand();
        count = r < 0.15 ? 2 : (r < 0.65 ? 3 : 4);
      }

      let lanes = [];
      if (count === 1) {
        lanes = [2.5];
      } else {
        const candidates = [0, 1, 2, 3, 4, 5];
        for (let i = candidates.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }
        lanes = candidates.slice(0, count).sort((a, b) => a - b);
        lanes = lanes.map((lane) => {
          const jitter = (rand() - 0.5) * 0.36;
          return Math.max(0, Math.min(LANE_COUNT - 1, lane + jitter));
        });
      }

      const floorNodes = [];
      for (let i = 0; i < count; i++) {
        const id = `F${f}_N${i}`;
        const node = {
          id,
          floor: f,
          index: i,
          lane: lanes[i],
          type: 'normal',
          nextIds: [],
          prevIds: [],
        };
        floorNodes.push(node);
        this.nodeMap.set(id, node);
      }
      this.floors.push(floorNodes);
    }

    for (let f = 1; f < this.totalFloors; f++) {
      const curr = this.floors[f - 1];
      const next = this.floors[f];
      if (curr.length === 1 || next.length === 1) {
        curr.forEach(u => next.forEach(v => this._connect(u, v)));
        continue;
      }

      curr.forEach((u) => {
        let bestIdx = 0;
        let bestDist = Infinity;
        next.forEach((v, vi) => {
          const d = Math.abs(u.lane - v.lane);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = vi;
          }
        });
        this._connect(u, next[bestIdx]);

        const sideCandidates = [];
        if (bestIdx > 0) sideCandidates.push(bestIdx - 1);
        if (bestIdx < next.length - 1) sideCandidates.push(bestIdx + 1);
        if (sideCandidates.length > 0 && rand() < 0.58) {
          const extraIdx = sideCandidates[Math.floor(rand() * sideCandidates.length)];
          this._connect(u, next[extraIdx]);
        }
      });

      next.forEach((v) => {
        if (v.prevIds.length === 0) {
          let bestU = curr[0];
          let bestDist = Infinity;
          curr.forEach(u => {
            const d = Math.abs(u.lane - v.lane);
            if (d < bestDist) {
              bestDist = d;
              bestU = u;
            }
          });
          this._connect(bestU, v);
        }
      });

      this._resolveEdgeCrossings(curr, next);
    }

    this.floors[0].forEach(n => { n.type = 'normal'; });
    this.floors[15].forEach(n => { n.type = 'shop'; });
    this.floors[16].forEach(n => { n.type = 'rest'; });
    this.floors[17].forEach(n => { n.type = 'boss'; });

    for (let f = 2; f <= 15; f++) {
      const floorNodes = this.floors[f - 1];
      for (const node of floorNodes) {
        const incomingStats = this._getIncomingMaxStats(node);
        const hasPrevHard = node.prevIds.some(pid => this.nodeMap.get(pid).type === 'hard');
        const hasPrevShop = node.prevIds.some(pid => this.nodeMap.get(pid).type === 'shop');
        const hasPrevRest = node.prevIds.some(pid => this.nodeMap.get(pid).type === 'rest');

        const weights = [
          { type: 'normal', w: 38 },
          { type: 'event', w: 26 },
          {
            type: 'hard',
            w: (f >= this.minHardFloor && !hasPrevHard && incomingStats.maxHard < this.maxHardPerRoute) ? 20 : 0,
          },
          {
            type: 'rest',
            w: (f >= 4 && f <= 14 && !hasPrevRest && incomingStats.maxRest < this.maxFreeRestPerRoute) ? 11 : 0,
          },
          {
            type: 'shop',
            w: (f >= 4 && f <= 14 && !hasPrevShop && incomingStats.maxShop < this.maxFreeShopPerRoute) ? 8 : 0,
          },
        ];

        const totalW = weights.reduce((s, item) => s + item.w, 0);
        let pick = rand() * totalW;
        let chosen = 'normal';
        for (const item of weights) {
          if (item.w <= 0) continue;
          if (pick < item.w) {
            chosen = item.type;
            break;
          }
          pick -= item.w;
        }
        node.type = chosen;
      }
    }

    const report = this.validateAllRoutes();
    return report.allValid;
  }

  _connect(u, v) {
    if (!u.nextIds.includes(v.id)) u.nextIds.push(v.id);
    if (!v.prevIds.includes(u.id)) v.prevIds.push(u.id);
  }

  _resolveEdgeCrossings(curr, next) {
    for (let i = 0; i < curr.length - 1; i++) {
      const u1 = curr[i];
      const u2 = curr[i + 1];
      const u1NextIndices = u1.nextIds.map(id => this.nodeMap.get(id).index);
      const u2NextIndices = u2.nextIds.map(id => this.nodeMap.get(id).index);
      const maxU1 = Math.max(...u1NextIndices);
      const minU2 = Math.min(...u2NextIndices);
      if (maxU1 > minU2) {
        const midIdx = Math.min(next.length - 1, Math.max(0, Math.round((maxU1 + minU2) / 2)));
        u1.nextIds = u1.nextIds.filter(id => this.nodeMap.get(id).index <= midIdx);
        u2.nextIds = u2.nextIds.filter(id => this.nodeMap.get(id).index >= midIdx);
        if (u1.nextIds.length === 0) u1.nextIds.push(next[midIdx].id);
        if (u2.nextIds.length === 0) u2.nextIds.push(next[midIdx].id);
      }
    }

    next.forEach(v => { v.prevIds = []; });
    curr.forEach(u => {
      u.nextIds.forEach(vid => {
        const v = this.nodeMap.get(vid);
        if (!v.prevIds.includes(u.id)) v.prevIds.push(u.id);
      });
    });

    next.forEach(v => {
      if (v.prevIds.length === 0) {
        let bestU = curr[0];
        let bestD = Infinity;
        curr.forEach(u => {
          const d = Math.abs(u.lane - v.lane);
          if (d < bestD) {
            bestD = d;
            bestU = u;
          }
        });
        this._connect(bestU, v);
      }
    });
  }

  _getIncomingMaxStats(targetNode) {
    const dp = new Map();
    this.floors[0].forEach(n => {
      dp.set(n.id, {
        maxHard: n.type === 'hard' ? 1 : 0,
        maxShop: (n.type === 'shop' && n.floor <= 15) ? 1 : 0,
        maxRest: (n.type === 'rest' && n.floor <= 15) ? 1 : 0,
      });
    });

    for (let f = 2; f <= targetNode.floor; f++) {
      for (const n of this.floors[f - 1]) {
        let maxHard = 0;
        let maxShop = 0;
        let maxRest = 0;
        for (const pid of n.prevIds) {
          const prevStat = dp.get(pid);
          if (!prevStat) continue;
          maxHard = Math.max(maxHard, prevStat.maxHard);
          maxShop = Math.max(maxShop, prevStat.maxShop);
          maxRest = Math.max(maxRest, prevStat.maxRest);
        }

        if (n.id === targetNode.id) {
          return { maxHard, maxShop, maxRest };
        }

        dp.set(n.id, {
          maxHard: maxHard + (n.type === 'hard' ? 1 : 0),
          maxShop: maxShop + (n.type === 'shop' && n.floor <= 15 ? 1 : 0),
          maxRest: maxRest + (n.type === 'rest' && n.floor <= 15 ? 1 : 0),
        });
      }
    }

    return { maxHard: 0, maxShop: 0, maxRest: 0 };
  }

  validateAllRoutes() {
    let consecutiveHardViolation = false;
    let earlyHardViolation = false;
    const dp = new Map();

    this.floors[0].forEach(n => {
      if (n.type === 'hard' && n.floor < this.minHardFloor) earlyHardViolation = true;
      dp.set(n.id, { paths: 1, maxHard: n.type === 'hard' ? 1 : 0, maxShop: 0, maxRest: 0 });
    });

    for (let f = 2; f <= this.totalFloors; f++) {
      for (const n of this.floors[f - 1]) {
        if (n.type === 'hard' && f < this.minHardFloor) earlyHardViolation = true;
        let paths = 0;
        let maxHard = 0;
        let maxShop = 0;
        let maxRest = 0;
        for (const pid of n.prevIds) {
          const prevNode = this.nodeMap.get(pid);
          if (prevNode.type === 'hard' && n.type === 'hard') {
            consecutiveHardViolation = true;
          }
          const st = dp.get(pid);
          if (!st) continue;
          paths += st.paths;
          maxHard = Math.max(maxHard, st.maxHard);
          maxShop = Math.max(maxShop, st.maxShop);
          maxRest = Math.max(maxRest, st.maxRest);
        }

        dp.set(n.id, {
          paths,
          maxHard: maxHard + (n.type === 'hard' ? 1 : 0),
          maxShop: maxShop + (n.type === 'shop' && f <= 15 ? 1 : 0),
          maxRest: maxRest + (n.type === 'rest' && f <= 15 ? 1 : 0),
        });
      }
    }

    const bossStat = dp.get(this.floors[this.totalFloors - 1][0].id);
    const allValid =
      !earlyHardViolation &&
      !consecutiveHardViolation &&
      bossStat.maxHard <= this.maxHardPerRoute &&
      bossStat.maxShop <= this.maxFreeShopPerRoute &&
      bossStat.maxRest <= this.maxFreeRestPerRoute;

    return {
      allValid,
      totalPaths: bossStat.paths,
      maxHardOnAnyRoute: bossStat.maxHard,
      maxFreeShopOnAnyRoute: bossStat.maxShop,
      maxFreeRestOnAnyRoute: bossStat.maxRest,
      consecutiveHardViolation,
      earlyHardViolation,
    };
  }

  getAvailableNodeIds() {
    if (!this.currentNodeId) {
      return new Set(this.floors[0].map(n => n.id));
    }
    const curr = this.nodeMap.get(this.currentNodeId);
    if (!curr || !this.completedNodeIds.has(curr.id)) {
      return new Set();
    }
    return new Set(curr.nextIds);
  }

  selectAndCompleteNode(nodeId) {
    const avail = this.getAvailableNodeIds();
    if (!avail.has(nodeId)) return false;
    this.currentNodeId = nodeId;
    this.visitedNodeIds.add(nodeId);
    this.completedNodeIds.add(nodeId);
    return true;
  }
}

export default MapCore;
