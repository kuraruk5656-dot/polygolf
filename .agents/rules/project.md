---
trigger: always_on
description: 日本語での回答方針および Node.js (Vite / Three.js) 開発プロジェクト共通ルール
---

# プロジェクト開発ルール

## 1. 言語・コミュニケーション

- ユーザーへの回答、説明、エラー解説はすべて**日本語**で行う。
- コード内のコメントやドキュメント（`docs/` 配下の仕様書・設計書など）も、特段の指定がない限り日本語で記述する。
- 専門用語は分かりやすく補足し、変更点や確認手順を簡潔にまとめる。

## 2. Node.js 開発方針

- 本プロジェクトは Node.js 環境（ES Modules: `"type": "module"`）および Vite / Three.js を使用する構成を前提とする。
- スクリプト実行・ビルドには `package.json` に定義されたコマンド（`npm run dev`, `npm run build` 等）を使用する。
- 新規パッケージの導入は必要最小限にとどめ、追加・更新する場合は理由を明示したうえで `package.json` と `package-lock.json` の整合性を保つ。
- コード変更後は可能な限り `npm run build` や動作確認を実施し、エラーがないことを確認してから報告する。
- 開発環境は Windows (PowerShell) を前提とし、シェルコマンドを提示・実行する際は PowerShell で動作する構文を使用する。

## 3. 仕様書 (`docs/`) の運用

- Gemini チャット等で作成した仕様書・設計書は `docs/` フォルダに配置する。
- 実装前に `docs/` 配下の関連仕様書を確認し、仕様と実装に乖離が生じた場合はドキュメントの更新も提案・反映する。

## 4. Git 管理・衛生管理

- `node_modules/`、`dist/`、環境変数ファイル（`.env*`）、ログファイル、一時バックアップフォルダ（`.backup-*` など）はコミットしない。
- `.agents/rules/` や `docs/` はチーム・プロジェクト共有資産として Git で管理する。
- 破壊的な変更や大規模なリファクタリングを行う前は、変更範囲を明確にしてから進める。
- ユーザーからプッシュ（`git push`）を依頼された際は、Google サイトの HTML 埋め込みページ更新用として、プッシュ処理とあわせて `npm run build:copy` を自動実行し、`dist/index.html` の内容をクリップボードへコピーすること。同時に、対象ページ（https://sites.google.com/d/1qWM9-4U4QIDJdgp8_nvIyj1KUblIOmH4/p/1DaGTztUZpYQVF502og0XFURxG4PKrNEn/edit ）を既定のブラウザで開くこと（Windows クリップボード操作・ブラウザ起動が必要なため、エージェント実行時は `BypassSandbox: true` で実行する）。なお、`npm run build:copy` が `dist/assets` 等のファイルロック（`EPERM` / `EBUSY`）で失敗した場合は、一時ディレクトリへシングルファイルビルド（`npx vite build --outDir .tmp_build`）を行い、生成された `index.html` のみを `dist/index.html` へ反映して内容をクリップボードへコピーしたうえで一時ディレクトリを削除すること。

## 5. バージョン更新時の変更箇所

バージョン番号を更新する際は、探索せずに以下の3箇所をまとめて更新し、`npm run build` で確認する。

- `package.json`：`"version"`
- `package-lock.json`：ルート直下の `"version"` および `packages[""].version`
- `index.html`：タイトル画面の `.title-flavor-tag` 内にあるバージョン表記（例：`QUANTUM GEOMETRY INTRUSION PROTOCOL // v0.1.1(BETA)`）
