// tests/audio-bgm.test.mjs
// BgmManager の battle_normal 登録・小節開始同期クロスフェード・プリロード検証

const { BGM_PATHS, BgmManager } = await import('../src/audio.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error('NG:', msg);
  }
}

function approxEqual(a, b, eps = 1e-6) {
  return Math.abs(a - b) <= eps;
}

function createMockAudioContext(initialTime = 0) {
  const sources = [];
  const ctx = {
    currentTime: initialTime,
    state: 'running',
    destination: { kind: 'destination' },
    createGain() {
      const node = {
        gain: {
          value: 1,
          setValueAtTime(val) {
            this.value = val;
          },
        },
        connect() {
          return node;
        },
      };
      return node;
    },
    createBufferSource() {
      const src = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        onended: null,
        startedArgs: null,
        stopped: false,
        connect() {
          return src;
        },
        disconnect() {},
        start(...args) {
          src.startedArgs = args;
        },
        stop() {
          src.stopped = true;
        },
      };
      sources.push(src);
      return src;
    },
    async decodeAudioData(arrayBuffer) {
      return { duration: arrayBuffer.durationSec };
    },
    _sources: sources,
  };
  return ctx;
}

function createMockFetcher(durationsByKey) {
  const fetchCalls = [];
  const fetcher = async (url) => {
    fetchCalls.push(url);
    const matched = Object.entries(durationsByKey).find(([key]) => url.includes(`${key}.ogg`));
    const durationSec = matched ? matched[1] : 120;
    return {
      ok: true,
      async arrayBuffer() {
        return { durationSec };
      },
    };
  };
  return { fetcher, fetchCalls };
}

// 1. BGM_PATHS に map と battle_normal が同テンポで定義されていること
assert(
  BGM_PATHS.battle_normal && BGM_PATHS.battle_normal.src.endsWith('assets/bgm/battle_normal.ogg'),
  'BGM_PATHS.battle_normal が定義されていること'
);
assert(
  BGM_PATHS.battle_hard && BGM_PATHS.battle_hard.src.endsWith('assets/bgm/battle_hard.ogg'),
  'BGM_PATHS.battle_hard が定義されていること'
);
assert(
  BGM_PATHS.battle_final &&
    BGM_PATHS.battle_final.src.endsWith('assets/bgm/battle_final.ogg') &&
    BGM_PATHS.battle_final.loopStart === 19.4,
  'BGM_PATHS.battle_final が loopStart=19.4 で定義されていること'
);
assert(
  BGM_PATHS.battle_cult &&
    BGM_PATHS.battle_cult.src.endsWith('assets/bgm/battle_cult.ogg') &&
    BGM_PATHS.battle_cult.loopStart === 32.1,
  'BGM_PATHS.battle_cult が loopStart=32.1 で定義されていること'
);
assert(
  BGM_PATHS.battle_g2c2 &&
    BGM_PATHS.battle_g2c2.src.endsWith('assets/bgm/battle_g2c2.ogg') &&
    BGM_PATHS.battle_g2c2.loopStart === 27.45,
  'BGM_PATHS.battle_g2c2 が loopStart=27.45 で定義されていること'
);
assert(
  BGM_PATHS.map?.bpm === 100 && BGM_PATHS.map?.beatsPerBar === 4,
  'BGM_PATHS.map に bpm=100, beatsPerBar=4 が定義されていること'
);
assert(
  BGM_PATHS.battle_normal?.bpm === 100 && BGM_PATHS.battle_normal?.beatsPerBar === 4,
  'BGM_PATHS.battle_normal に bpm=100, beatsPerBar=4 が定義されていること'
);

// 2. プリロード済みの map -> battle_normal クロスフェードで小節内位相（barDuration=2.4s）が同期すること
{
  const ctx = createMockAudioContext(10.0);
  const { fetcher, fetchCalls } = createMockFetcher({ map: 173.986, battle_normal: 156.004 });
  const mgr = new BgmManager({
    audioContext: ctx,
    fetcher,
  });

  await mgr.preload('map');
  await mgr.preload('battle_normal');
  await mgr.preload('battle_normal');
  assert(fetchCalls.length === 2, `preload の重複フェッチが抑止されること (got ${fetchCalls.length})`);

  mgr.play('map', { fadeMs: 0 });
  const mapSource = ctx._sources[0];
  assert(mapSource && mapSource.startedArgs[0] === 10.0 && mapSource.startedArgs.length === 1, 'map が t=10.0 で先頭から再生開始されること');

  // 5.5秒経過（2小節 4.8s + 0.7s）後に battle_normal へクロスフェード切替
  ctx.currentTime = 15.5;
  mgr.play('battle_normal', { fadeMs: 1200 });

  const battleSource = ctx._sources[1];
  assert(Boolean(battleSource), 'battle_normal の AudioBufferSourceNode が作成されること');
  assert(
    battleSource.startedArgs.length === 2 &&
      approxEqual(battleSource.startedArgs[0], 15.5) &&
      approxEqual(battleSource.startedArgs[1], 0.7),
    `battle_normal が小節内位置 offset=0.7s で同期開始されること (got ${JSON.stringify(battleSource.startedArgs)})`
  );
  assert(mgr.getCurrentTrackKey() === 'battle_normal', 'currentKey が battle_normal に更新されること');

  // リトライ等で同一キー再呼び出し時は途切れさせず継続すること
  ctx.currentTime = 20.0;
  mgr.play('battle_normal', { fadeMs: 1200 });
  assert(ctx._sources.length === 2, '同一キーの再生継続で新規 AudioBufferSourceNode が作られないこと');

  mgr.stop(0);
}

// 3. map がループ境界を跨いだ後も、実際のバッファ位置に基づいて小節位置が同期すること
{
  const mapDuration = 173.986;
  const ctx = createMockAudioContext(0);
  const { fetcher } = createMockFetcher({ map: mapDuration, battle_normal: 156.004 });
  const mgr = new BgmManager({ audioContext: ctx, fetcher });

  await mgr.preload('map');
  await mgr.preload('battle_normal');

  mgr.play('map', { fadeMs: 0 });
  // 1周目終了直後 176.0s 時点のバッファ位置は 176.0 - 173.986 = 2.014s (< 2.4s)
  ctx.currentTime = 176.0;
  mgr.play('battle_normal', { fadeMs: 1200 });

  const battleSource = ctx._sources[1];
  const expectedOffset = (176.0 - mapDuration) % 2.4;
  assert(
    battleSource.startedArgs.length === 2 && approxEqual(battleSource.startedArgs[1], expectedOffset),
    `ループ跨ぎ後もバッファ実位置基準で小節同期されること (expected ${expectedOffset}, got ${battleSource.startedArgs[1]})`
  );
  mgr.stop(0);
}

// 4. battle_normal 未デコード時はデコード完了まで前曲を維持し、完了時刻の位置で同期開始すること
{
  const ctx = createMockAudioContext(0);
  let resolveBattleFetch;
  const fetcher = (url) => {
    if (url.includes('map.ogg')) {
      return Promise.resolve({
        ok: true,
        arrayBuffer: async () => ({ durationSec: 173.986 }),
      });
    }
    return new Promise((resolve) => {
      resolveBattleFetch = () =>
        resolve({
          ok: true,
          arrayBuffer: async () => ({ durationSec: 156.004 }),
        });
    });
  };
  const mgr = new BgmManager({ audioContext: ctx, fetcher });
  await mgr.preload('map');
  mgr.play('map', { fadeMs: 0 });

  ctx.currentTime = 5.0;
  mgr.play('battle_normal', { fadeMs: 1200 });

  const mapEntry = mgr.entries.get('map');
  assert(mapEntry.fadeTimer === null && mapEntry.fadeGain === 1, 'デコード完了前は前曲(map)のフェードアウトを待機すること');

  // 1.3秒後（t=6.3s, 6.3 % 2.4 = 1.5s）にロード完了
  await Promise.resolve();
  ctx.currentTime = 6.3;
  resolveBattleFetch();
  await new Promise((r) => setTimeout(r, 20));

  const battleSource = ctx._sources[1];
  assert(
    battleSource && battleSource.startedArgs.length === 2 && approxEqual(battleSource.startedArgs[1], 1.5),
    `遅延デコード完了時点の現在時刻で小節同期開始されること (got ${JSON.stringify(battleSource?.startedArgs)})`
  );
  assert(mapEntry.fadeTimer !== null, 'デコード完了と同時に前曲(map)のフェードアウトが開始されること');
  mgr.stop(0);
}

// 5. 異テンポ/テンポ未定義曲（title）への切り替え時は小節同期せず先頭から再生すること
{
  const ctx = createMockAudioContext(0);
  const { fetcher } = createMockFetcher({ map: 173.986, title: 164.87 });
  const mgr = new BgmManager({ audioContext: ctx, fetcher });
  await mgr.preload('map');
  await mgr.preload('title');

  mgr.play('map', { fadeMs: 0 });
  ctx.currentTime = 3.1;
  mgr.play('title', { fadeMs: 450 });

  const titleSource = ctx._sources[1];
  assert(
    titleSource && titleSource.startedArgs.length === 1 && approxEqual(titleSource.startedArgs[0], 3.1),
    `テンポ未定義の曲へはオフセット0（先頭）から開始されること (got ${JSON.stringify(titleSource?.startedArgs)})`
  );
  mgr.stop(0);
}

// 6. battle_hard 切替時は map をフェードアウトしつつ battle_hard をフェードインなし・先頭から再生し、stop() でフェードアウトすること
{
  const ctx = createMockAudioContext(0);
  const { fetcher } = createMockFetcher({ map: 173.986, battle_hard: 155.927 });
  const mgr = new BgmManager({ audioContext: ctx, fetcher });
  await mgr.preload('map');
  await mgr.preload('battle_hard');

  mgr.play('map', { fadeMs: 0 });
  ctx.currentTime = 4.2;
  mgr.play('battle_hard', { fadeOutMs: 500, fadeInMs: 0 });

  const mapEntry = mgr.entries.get('map');
  const hardEntry = mgr.entries.get('battle_hard');
  const hardSource = ctx._sources[1];

  assert(mapEntry.fadeTimer !== null, 'battle_hard 開始時に map がフェードアウト開始されること');
  assert(
    hardEntry.fadeGain === 1 && hardEntry.fadeTimer === null,
    `battle_hard がフェードインなし (fadeGain=1, fadeTimer=null) で開始されること (gain=${hardEntry.fadeGain})`
  );
  assert(
    hardSource && hardSource.startedArgs.length === 1 && approxEqual(hardSource.startedArgs[0], 4.2),
    `battle_hard が先頭から即時開始されること (got ${JSON.stringify(hardSource?.startedArgs)})`
  );

  // クリア／ゲームオーバー相当の stop(fadeMs) でフェードアウトすること
  mgr.stop(400);
  assert(hardEntry.fadeTimer !== null && hardEntry.isPlaying === true, 'stop(400) で battle_hard がフェードアウト停止に入ること');
  mgr.stop(0);
}

// 7. クリア時クロスフェード中に同一キー play('map') が再呼び出しされてもフェードインタイマーを維持すること
{
  const ctx = createMockAudioContext(0);
  const { fetcher } = createMockFetcher({ map: 173.986, battle_normal: 156.004 });
  const mgr = new BgmManager({ audioContext: ctx, fetcher });
  await mgr.preload('battle_normal');
  await mgr.preload('map');

  mgr.play('battle_normal', { fadeMs: 0 });
  ctx.currentTime = 3.0;
  mgr.play('map', { fadeMs: 2400 });

  const mapEntry = mgr.entries.get('map');
  const firstTimer = mapEntry.fadeTimer;
  assert(firstTimer !== null && mapEntry.fadeTarget === 1, 'map へのフェードインが開始されること');

  ctx.currentTime = 4.0;
  mgr.play('map', { fadeMs: 450 });
  assert(mapEntry.fadeTimer === firstTimer, 'フェードイン中の同一キー再呼び出しで進行中のフェードタイマーがリセットされないこと');
  mgr.stop(0);
}

if (failures > 0) {
  console.error(`audio-bgm.test.mjs FAILED: ${failures}件`);
  process.exit(1);
}
console.log('audio-bgm.test.mjs OK');
