# CLAUDE.md

このファイルは、Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## コミュニケーション

- ユーザーとのやり取りは**日本語**で行う

## 開発ルール

- 作業開始時は`develop`ブランチから新しいブランチを作成する（例: `feat/機能名`, `fix/バグ名`）
- コミットメッセージは**1行で簡潔に**記述する（本文は不要）

## プロジェクト概要

Pin-Deliは、配達先を地図上にピン留めして配達状況をリアルタイムで可視化する軽量Webアプリです。Google Maps APIで地図表示・ジオコーディングを行います。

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
├── api/                    # Express.js REST API (ポート 3001)
│   └── src/
│       ├── server.ts       # エントリーポイント
│       ├── routes/         # APIルート（orders, geocode, health, auth）
│       ├── middleware/     # 認証、レート制限等
│       ├── services/       # ビジネスロジック（session, oidc, initialization）
│       ├── config/         # 設定（DB接続等）
│       └── seed.ts         # サンプルデータ生成
├── web/                    # TypeScript フロントエンド (ポート 80)
│   ├── src/
│   │   ├── pages/          # ページ別スクリプト
│   │   ├── lib/            # 共有ライブラリ（API, map, auth等）
│   │   ├── styles/         # CSS
│   │   └── types/          # 型定義
│   ├── index.html          # 店舗側 - 地図付き注文登録
│   ├── orders.html         # 案件一覧
│   ├── detail.html         # 案件詳細
│   ├── delivery.html       # 配達員用モバイル画面
│   ├── login.html          # ログインページ
│   └── register.html       # ユーザー登録ページ
└── db/
    └── init.sql            # PostgreSQLスキーマ（認証テーブル含む）
```

### データフロー

1. `index.html`で住所をジオコーディング（Google Maps Geocoding API）して注文を作成
2. PostgreSQLの`orders`テーブルに保存、ステータス履歴は`status_history`テーブルに記録
3. 配達員が`delivery.html`でステータス更新（モバイル最適化、15秒ごとに自動更新）
4. ステータス遷移: `pending`（待機中）→ `delivering`（配達中）→ `delivered`（配達済）→ `completed`（下げ膳済）

### 主要パターン

- **API**: ルートごとにファイル分割（`routes/`）、`pg` Poolでデータベース接続
- **フロントエンド**: 各ページに対応する`.ts`ファイル（例: `orders.html` + `pages/orders.ts`）
- **ステータス更新**: データベーストランザクションでステータス履歴も同時記録（`PATCH /api/orders/:id/status`）
- **レート制限**: 一般API（100リクエスト/15分）、ジオコーディング（10リクエスト/分）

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

- Web UI: <http://localhost> (開発: 3000, 本番: 80)
- API: <http://localhost:3001>
- PostgreSQL: localhost:5432
- Keycloak: <http://localhost:8080>（OIDC有効時のみ）

## 認証機能

### 概要

- **ローカル認証**: メールアドレス/パスワードによる認証
- **OIDC認証**: Keycloak、Auth0、Google等の外部IdPに対応（オプション）
- **招待コード**: ユーザー登録には招待コードが必須

### 招待コードの初期設定

環境変数 `INITIAL_INVITATION_CODE` を設定すると、API起動時に自動的に招待コードが作成されます。

```bash
# .envファイルに追加
INITIAL_INVITATION_CODE=WELCOME2024
```

招待コードは冪等性があり、同じコードが既に存在する場合はスキップされます。

### OIDC認証（Keycloak）の設定（任意）

1. **Keycloakの起動確認**

   ```bash
   docker compose up -d keycloak
   ```

   <http://localhost:8080> にアクセスし、admin/admin でログイン

2. **Realmの作成**

   - 左上の "master" → "Create Realm"
   - Realm name: `pin-deli`

3. **Clientの作成**

   - Clients → Create client
   - Client ID: `pindeli-app`
   - Client authentication: ON
   - Valid redirect URIs: `http://localhost:3000/*`
   - Web origins: `http://localhost:3000`

4. **Client Secretの取得**

   - Clients → pindeli-app → Credentials
   - Client Secret をコピー

5. **環境変数の設定**

   ```bash
   # .envファイルに追加
   OIDC_ENABLED=true
   OIDC_ISSUER_URL=http://localhost:8080/realms/pin-deli
   OIDC_CLIENT_ID=pindeli-app
   OIDC_CLIENT_SECRET=<コピーしたシークレット>
   OIDC_CALLBACK_URL=http://localhost:3000/api/auth/oidc/callback
   ```

6. **APIの再起動**

   ```bash
   docker compose restart api
   ```

### 認証APIエンドポイント

| メソッド | エンドポイント | 説明 |
| ------ | --------------- | ------ |
| POST | /api/auth/register | 登録（招待コード必須） |
| POST | /api/auth/login | ログイン |
| POST | /api/auth/logout | ログアウト |
| GET | /api/auth/me | 現在ユーザー取得 |
| GET | /api/auth/oidc | OIDC認証開始 |
| GET | /api/auth/oidc/callback | OIDCコールバック |
| GET | /api/auth/oidc/enabled | OIDC有効確認 |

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
