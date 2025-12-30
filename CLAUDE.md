# CLAUDE.md

このファイルは、Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## コミュニケーション

- ユーザーとのやり取りは**日本語**で行う

## プロジェクト概要

Pin-Deliは、配達先を地図上にピン留めして配達状況をリアルタイムで可視化する軽量Webアプリです。OpenStreetMap/Leafletで地図表示、Nominatimでジオコーディングを行います。

## よく使うコマンド

### Docker開発環境（推奨）

```bash
# 全サービス起動（web, api, db）
docker compose up -d

# ログ確認
docker compose logs -f

# サンプルデータ投入
docker compose exec api npm run seed

# PostgreSQLに直接接続
docker compose exec db psql -U postgres -d pindeli

# 全サービス停止
docker compose down
```

### ローカル開発（Docker不使用）

```bash
# API（PostgreSQL起動が必要）
cd api && npm install && npm run dev

# Web
cd web && npm install && npm start
```

## アーキテクチャ

```plain
pin-deli/
├── api/           # Express.js REST API (ポート 3001)
│   ├── server.js  # 全ルートを含む単一ファイルAPI
│   └── seed.js    # サンプルデータ生成スクリプト
├── web/           # Vanilla JS フロントエンド (ポート 3000)
│   ├── index.html    # 店舗側 - 地図付き注文登録画面
│   ├── orders.html   # 案件一覧 - 地図とフィルター付き
│   ├── detail.html   # 案件詳細画面
│   ├── delivery.html # 配達員用モバイル最適化画面
│   ├── utils.js      # 共有設定（API_BASE_URL, STATUS_LABELS/COLORS）
│   └── style.css     # レスポンシブスタイル
└── db/
    └── init.sql   # PostgreSQLスキーマ（初回docker-compose up時に自動実行）
```

### データフロー

1. `index.html`で住所をジオコーディング（Nominatim API）して注文を作成
2. PostgreSQLの`orders`テーブルに保存、ステータス履歴は`status_history`テーブルに記録
3. 配達員が`delivery.html`でステータス更新（モバイル最適化、15秒ごとに自動更新）
4. ステータス遷移: `pending`（待機中）→ `delivering`（配達中）→ `delivered`（配達済）→ `completed`（下げ膳済）

### 主要パターン

- **API**: 全ルートを`server.js`1ファイルに集約、`pg` Poolでデータベース接続
- **フロントエンド**: 各ページに対応する`.js`ファイル（例: `orders.html` + `orders.js`）
- **ステータス更新**: データベーストランザクションでステータス履歴も同時記録（`PATCH /api/orders/:id/status`）
- **レート制限**: 一般API（100リクエスト/15分）、ジオコーディング（1リクエスト/秒、Nominatimポリシー準拠）

## APIエンドポイント

| メソッド | エンドポイント | 説明 |
| ------ | --------------- | ------ |
| GET | /api/health | ヘルスチェック |
| POST | /api/geocode | 住所→座標変換（レート制限あり） |
| GET | /api/orders | 全注文取得 |
| GET | /api/orders/:id | 注文詳細（ステータス履歴含む） |
| POST | /api/orders | 注文作成 |
| PUT | /api/orders/:id | 注文更新 |
| PATCH | /api/orders/:id/status | ステータス更新（履歴記録付き） |
| DELETE | /api/orders/:id | 注文削除（履歴も連動削除） |

## データベーススキーマ

CASCADE削除で連携する2テーブル構成:

- `orders`: 注文データ本体、statusは列挙型（`pending`, `delivering`, `delivered`, `completed`）
- `status_history`: ステータス変更の監査ログ

## 環境変数

```plain
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=pindeli
```

## サービスポート

- Web UI: <http://localhost:3000>
- API: <http://localhost:3001>
- PostgreSQL: localhost:5432

## コミット規約

このプロジェクトは[Conventional Commits](https://www.conventionalcommits.org/ja/v1.0.0/)を採用しています。

### 形式

```plain
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

### 主要なtype

- `feat`: 新機能
- `fix`: バグ修正
- `docs`: ドキュメントのみの変更
- `style`: コードの意味に影響しない変更（空白、フォーマット等）
- `refactor`: バグ修正でも機能追加でもないコード変更
- `perf`: パフォーマンス改善
- `test`: テストの追加・修正
- `chore`: ビルドプロセスやツールの変更

### 例

```plain
feat(api): ジオコーディングのキャッシュ機能を追加
fix(web): 地図ピンの色が正しく表示されない問題を修正
docs: READMEにAPI仕様を追加
```
