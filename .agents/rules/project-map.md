---
trigger: always_on
description: Polygon Golf の24ファイル構成マップと4層DAG・CSS順序・検証などのコアアーキテクチャルール
---

# Polygon Golf - Project Map (24 Files)

Vite + Three.js + Vanilla JS（単一HTMLビルド構成）。
作業開始前に以下のマップから対象ファイルを特定し、不要な全ファイル探索を避けること。

## Directory & File Roles

### Entry & Styles (10 files)
- `index.html` : 全画面・モーダル・HUDのDOM構造（インラインイベント・絵文字・外部URL禁止）
- `src/style.css` : CSSエントリ（下記8ファイルを `01` → `08` 順で `@import`、順序固定）
- `src/styles/01-base.css` : 土台レイアウト（`100vw` / `100dvh` 共通基盤）
- `src/styles/02-title.css` : タイトル画面スタイル
- `src/styles/03-battle-hud.css` : バトルHUD・ヘッダー・ボスHUD・操作UI・共通 `.btn`
- `src/styles/04-modals-cards.css` : 各種モーダル・カード／スキル共通部品・ツールチップ
- `src/styles/05-map.css` : ノードマップ画面および閲覧専用オーバーレイ（`data-peek-mode`）
- `src/styles/06-screens-nodes.css` : ショップ・セーフゾーン（`#rest-screen`）・イベント画面
- `src/styles/07-meta-screens.css` : ホーム・ブリーフィング・実績・図鑑・履歴・システム・リザルト・報酬画面
- `src/styles/08-debug.css` : 開発用デバッグパネル（配布ビルド時に `@import` 削除で完全除外可能）

### Layer 1: Independent Leaves (6 files)
- `src/masters.js` : 共通ゲームルール定数・全マスターデータ定義および軽量境界ヘルパー（外部依存ゼロ）
- `src/prng.js` : シード付き乱数・シャッフル（シード変更はアクセサ経由）
- `src/audio.js` : Web Audio API によるSE制御（`masters.js` のみ依存）
- `src/map-core.js` : マップ生成・ルート計算の純粋ロジック（外部依存ゼロ）
- `src/geometry.js` : 平面図形の移動・衝突・スナップ幾何計算（`three` のみ依存）
- `src/state.js` : `gameState`・`PHASE`・UNDOスナップショット管理（`masters.js` のみ依存／`MAX_HAND_IN_TURN`・`MAX_SKILLS` は再export）

### Layer 2: Domain Logic (2 files / DOM & Three.js 非依存)
- `src/save-profile.js` : セーブ／プロフィール・中断データ・ランク・実績判定・JSON入出力
- `src/battle-rules.js` : デッキ・スキル効果・ターン処理・ボス特殊条件・報酬計算

### Layer 3: View & UI (5 files)
- `src/ui-overlays.js` : HUD更新・モーダル・トースト・ツールチップ・ヘッダー確認ポップアップ共通描画
- `src/map-screens.js` : マップ画面・マップ閲覧トグル・ショップ／セーフゾーン／イベント画面制御
- `src/battle-view.js` : Three.js 3Dバトル盤面・エフェクト・カード描画・盤面操作UI
- `src/meta-home-briefing.js` : ホーム画面（3D勲章含む）・依頼選択・ブリーフィング・インポート確認
- `src/meta-archive-result.js` : アチーブメント・ギャラリー・履歴・リザルト・報酬（3D箱破壊演出）画面

### Layer 4: Orchestrator (1 file)
- `src/main.js` : 起動初期化・各モジュールの `bind*Hooks(...)` 注入・全体画面遷移制御

## Core Architecture Rules
1. **4層DAG厳守**: 下位レイヤーから上位レイヤーへの逆方向 `import` および循環依存は禁止。上位／同層間連携は `main.js` から `bind*Hooks(...)` で注入する。
2. **CSS順序厳守**: JS側から個別CSSを `import` しない。`04-modals-cards.css` は必ず `06-screens-nodes.css` より前に保つ。
3. **自己完結・アイコン規約**: 外部URL参照および絵文字の使用禁止（アイコンはインラインSVGで実装）。
4. **検証**: マスターデータまたは下流参照を変更した場合は `node scripts/validate-masters.mjs`（および `npm run build`）で整合性を確認すること。
5. **マップ同期ルール**: ファイルの追加・削除・リネーム・責務移動を行った場合、本ファイルを無断で書き換えず、変更内容をユーザーに報告すること（設計正本との同期ズレ防止のため）。
