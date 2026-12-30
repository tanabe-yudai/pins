# CLAUDE.md

このファイルは、Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## コミュニケーション

- ユーザーとのやり取りは**日本語**で行う

## 開発ルール

- 作業開始時は`develop`ブランチから新しいブランチを作成する（例: `feat/機能名`, `fix/バグ名`）
- コミットメッセージは**1行で簡潔に**記述する（本文は不要）

## プロジェクト概要

Pin-Deliは、配達先を地図上にピン留めして配達状況をリアルタイムで可視化する軽量Webアプリです。地図表示と逆ジオコーディング（地図クリック→住所）はブラウザからGoogle Maps API、住所→座標のAPIはOpenStreetMap Nominatimを使います。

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

### テスト・静的チェック

```bash
# APIテスト（PostgreSQL起動が必要。テスト用DBを自動で作成・削除し、開発データには触れない）
cd api && npm test

# 型チェック・Lint（api, web 共通）
npm run type-check && npm run lint
```

## アーキテクチャ

```plain
pin-deli/
├── api/                    # Express.js REST API (ポート 3001)
│   ├── src/
│   │   ├── server.ts       # エントリーポイント（OIDC初期化とlisten）
│   │   ├── app.ts          # Expressアプリの組み立て
│   │   ├── routes/         # APIルート（orders, geocode, health, auth）
│   │   ├── middleware/     # 認証・CSRF、バリデーション、エラー処理
│   │   ├── repositories/   # SQL（orders, status_history）
│   │   ├── services/       # 外部連携（oidc, geocoding）、session、access（権限の判定）
│   │   ├── config/         # 環境変数（env.ts）、DB接続とトランザクション
│   │   └── seed.ts         # サンプルデータ生成
│   └── test/               # APIテスト（node:test、擬似IdP）
├── web/                    # TypeScript フロントエンド (ポート 80)
│   ├── src/
│   │   ├── pages/          # ページ別スクリプト
│   │   ├── lib/            # 共有ライブラリ（API, map, auth, page等）
│   │   ├── partials/       # 全ページ共通のHTML（head, navbar）
│   │   ├── styles/         # CSS
│   │   └── types/          # 型定義
│   ├── index.html          # 店舗側 - 地図付き注文登録
│   ├── orders.html         # 案件一覧
│   ├── detail.html         # 案件詳細
│   ├── delivery.html       # 配達員用モバイル画面
│   ├── login.html          # ログイン
│   └── members.html        # メンバーの招待と削除（管理者用）
└── db/
    └── init.sql            # PostgreSQLスキーマ
```

### データフロー

1. `index.html`で地図をクリックして配達先を指定し（住所は逆ジオコーディングで自動入力）、注文を作成
2. PostgreSQLの`orders`テーブルに保存、ステータス履歴は`status_history`テーブルに記録
3. 配達員が`delivery.html`でステータス更新（モバイル最適化、30秒ごとに自動更新）
4. ステータス遷移: `pending`（待機中）→ `delivering`（配達中）→ `delivered`（配達済）→ `completed`（下げ膳済）

### 主要パターン

- **API**: ルートは`asyncHandler`で包み、エラーは`AppError`をthrowする。SQLは`repositories/`に置く
- **環境変数**: `process.env`を直接読まず`config/env.ts`経由で参照する
- **フロントエンド**: 各ページに対応する`.ts`ファイル（例: `orders.html` + `pages/orders.ts`）。認証が必要なページは`initPage()`を呼ぶ
- **HTMLの共通部分**: `<!-- include: navbar.html -->`をビルド時に`src/partials/`の内容へ置換（`vite.config.ts`）
- **ステータス更新**: `withTransaction`でステータス履歴も同時記録（`PATCH /api/orders/:id/status`）
- **レート制限**: 接続元のIPごとに数える（`TRUST_PROXY_HOPS`）。一般API（100リクエスト/15分）、ジオコーディング（1リクエスト/秒、Nominatimの利用規約による）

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
| GET | /api/members | 管理者とメンバーの一覧（管理者のみ） |
| POST | /api/members | メンバーの招待（管理者のみ） |
| DELETE | /api/members/:id | メンバーの削除（管理者のみ） |

## データベーススキーマ

`orders`と`status_history`はCASCADE削除で連携する:

- `orders`: 注文データ本体、statusは列挙型（`pending`, `delivering`, `delivered`, `completed`）
- `status_history`: ステータス変更の監査ログ
- `users`: ログインしたユーザー。`(issuer, subject)`で識別し、メールアドレスでは識別しない
- `invitations`: 招待したメールアドレスと、それでログインしたユーザー（初回ログイン時に紐づく）
- `sessions`: ログインセッション（IDのハッシュ、ユーザー、有効期限）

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

## 認証機能

### 概要

- **OIDC認証（必須）**: 外部IdPでログインする（標準はGoogle）。`OIDC_ENABLED=true`でないとログインできない
- **IdPの切り替え**: 標準のOIDC（discovery、認可コードフロー + PKCE）だけを使うため、`OIDC_*`環境変数の変更だけで切り替えられる（`email_verified`を返すIdPが必要）。IdP固有の処理は入れない
- **招待制**: 管理者が`members.html`でメールアドレスを登録した人だけがログインできる。招待メールは送らない。削除するとセッションも終了する
- **管理者**: 環境変数`ADMIN_EMAILS`で指定する。招待と削除ができるのは管理者だけ
- **セッション**: アプリ独自のセッションを`sessions`テーブルに持つ（7日間）。IDはHttpOnly Cookieに、DBにはハッシュだけを保存する。IdPのトークンは保存しない
- **CSRF**: CSRFトークンはCookieとヘッダーの一致で検証する

### Googleログインの設定

1. [Google Cloud Console](https://console.cloud.google.com/auth/clients)でOAuthクライアントIDを作成する
   - 種類: ウェブ アプリケーション
   - 承認済みのリダイレクトURI: `http://localhost:3000/api/auth/oidc/callback`（本番は`https://<ドメイン>/api/auth/oidc/callback`）

2. `.env`に設定する

   ```bash
   OIDC_ENABLED=true
   OIDC_ISSUER_URL=https://accounts.google.com
   OIDC_CLIENT_ID=<クライアントID>
   OIDC_CLIENT_SECRET=<クライアントシークレット>
   OIDC_CALLBACK_URL=http://localhost:3000/api/auth/oidc/callback
   ADMIN_EMAILS=owner@example.com
   ```

3. 既存のDBには`users`、`invitations`、`sessions`テーブルを追加する（新規のDBでは不要）

   ```bash
   docker compose exec -T db psql -U postgres -d pindeli < db/migrations/003_add_login_tables.sql
   ```

4. APIを作り直す: `docker compose up -d api`

### 認証APIエンドポイント

| メソッド | エンドポイント | 説明 |
| ------ | --------------- | ------ |
| POST | /api/auth/logout | ログアウト |
| GET | /api/auth/me | 現在ユーザー取得 |
| GET | /api/auth/oidc | OIDC認証開始 |
| GET | /api/auth/oidc/callback | OIDCコールバック |
| GET | /api/auth/oidc/status | OIDC有効確認とIdPの表示名 |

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
