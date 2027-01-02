# CLAUDE.md

このファイルは、Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## コミュニケーション

- ユーザーとのやり取りは**日本語**で行う

## 開発ルール

- 作業開始時は`develop`ブランチから新しいブランチを作成する（例: `feat/機能名`, `fix/バグ名`）
- コミットメッセージは**1行で簡潔に**記述する（本文は不要）
- テストは機能・関数の単位で書く（1つの機能または関数につき`describe`を1つ、`it`はその機能が約束していること1つ）
- 同じ約束を複数のテストで確かめない。違いが入力の値だけなら、1つの`it`の中の表にまとめる。関数の単体で確かめたことを、APIや画面のテストで繰り返さない
- 特定の不具合やレビューの指摘だけを題にしたテストは残さない。守るべき約束がほかのテストにないときは、その関数のテストのケースとして普通の言葉で入れる

## プロジェクト概要

Pinsは、配達先を地図上にピン留めして配達状況をリアルタイムで可視化する軽量Webアプリです。地図表示と逆ジオコーディング（地図クリック→住所）はブラウザからGoogle Maps API（プラグインで差し替え可能）、住所→座標のAPIはOpenStreetMap Nominatimを使います。

## よく使うコマンド

### Docker開発環境（推奨）

```bash
# 全サービス起動（web, api, db, idp）。.envは不要
docker compose up -d

# ログ確認
docker compose logs -f

# サンプルデータ投入
docker compose exec api npm run seed

# PostgreSQLに直接接続
docker compose exec db psql -U postgres -d pins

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

# 同じテストをDocker開発環境で実行
docker compose exec api npm test

# 暗号化のテスト（Node.js 22.18以降が必要）
cd web && npm test

# 型チェック・Lint（api, web 共通）
npm run type-check && npm run lint
```

## アーキテクチャ

```plain
pins/
├── api/                    # Express.js REST API (ポート 3001)
│   ├── src/
│   │   ├── server.ts       # エントリーポイント（OIDC初期化とlisten）
│   │   ├── app.ts          # Expressアプリの組み立て
│   │   ├── plugin.ts       # プラグインの拡張点
│   │   ├── plugins/        # 同梱プラグイン（delivery, visits, nominatim）
│   │   ├── routes/         # APIルート（orders, members, store, health, auth）
│   │   ├── middleware/     # 認証・CSRF、店舗での権限、バリデーション、エラー処理
│   │   ├── repositories/   # SQL（テーブルごと）
│   │   ├── services/       # 外部連携（oidc）、session、access（権限の判定）
│   │   ├── config/         # 環境変数（env.ts）、DB接続とトランザクション
│   │   └── seed.ts         # サンプルデータ生成
│   ├── db/                 # スキーマ（accounts.sql, store.sql）とmigrations/
│   └── test/               # APIテスト（node:test、擬似IdP）
└── web/                    # TypeScript フロントエンド (ポート 80)
    ├── src/
    │   ├── pages/          # ページ別スクリプト
    │   ├── lib/            # 共有ライブラリ（API, 地図, auth, page, plugin等）
    │   ├── plugins/        # 同梱プラグイン（googleMaps, delivery, visits）と開発用のopenStreetMap
    │   ├── partials/       # 全ページ共通のHTML（head, navbar）
    │   ├── styles/         # CSS
    │   └── types/          # 型定義
    ├── index.html          # 店舗側 - 地図付き注文登録
    ├── orders.html         # 案件一覧
    ├── detail.html         # 案件詳細
    ├── delivery.html       # 配達員用モバイル画面
    ├── login.html          # ログイン
    ├── members.html        # メンバーの招待と削除（管理者用）
    └── plugin.html         # プラグインが中身を描くページ
```

### データフロー

1. `index.html`で地図をクリックして配達先を指定し（住所は逆ジオコーディングで自動入力）、ブラウザで暗号化して注文を作成
2. PostgreSQLの`orders`テーブルに保存、ステータス履歴は`status_history`テーブルに記録
3. 配達員が`delivery.html`でステータス更新（モバイル最適化、30秒ごとに自動更新）
4. ステータス遷移: `pending`（待機中）→ `delivering`（配達中）→ `delivered`（配達済）→ `completed`（下げ膳済）

### 主要パターン

- **API**: ルートは`asyncHandler`で包み、エラーは`AppError`をthrowする。SQLは`repositories/`に置く
- **プラグイン**: APIは`PLUGIN_PATH`、画面は`PLUGIN_SCRIPT`でモジュールを読み込む。拡張点は`api/src/plugin.ts`と`web/src/lib/plugin.ts`だけに置く。本体は1店舗用で、複数店舗などプラグイン側の都合を本体のコードに書かない
- **地図**: Google Mapsに触れるのは`web/src/plugins/googleMaps.ts`だけ。ページは`lib/map.ts`と`MapView`（`lib/plugin.ts`）を使う。別の地図サービスにするには、`map`を持つプラグインを`PLUGIN_SCRIPT`で読み込み、`nginx.conf`のCSPにそのサービスを加える
- **用途**: ピンを何に使うか（`UseCase`）はプラグインが決め、店舗ごとに1つ選ぶ（`store.use_case`）。標準は配達（`plugins/delivery`）で、ほかに訪問記録（`plugins/visits`）がある。管理者が店舗キーの作成時か`members.html`で選ぶ。状態、入力項目、一覧や詳細の表示は用途側に、ピン、履歴、地図、暗号化など共通の処理は本体に書く。APIと画面の両方に同じIDの`UseCase`が必要
- **ピンと注文**: 用途を問わず、ピンは`orders`テーブルと`/api/orders`で扱う（名前は配達専用だったころの名残）。`orders.use_case`で用途を区別し、店舗の現在の用途のピンだけを返す
- **訪問記録**: 1回の訪問を`status_history`の1件（`visited`）として保存する。訪問回数と最終訪問日は保存せず、履歴から数える。記録は1件ずつ修正、削除できる（配達の履歴はできない）
- **スキーマの切り替え**: プラグインは`runInSchema()`で、クエリの対象を別のスキーマの表に切り替えられる。そのため本体のSQLにスキーマ名を書かない。DBには`db.query()`と`withTransaction()`だけでアクセスする
- **環境変数**: `process.env`を直接読まず`config/env.ts`経由で参照する
- **住所→座標**: `api/src/plugins/nominatim.ts`が`POST /api/geocode`を提供する。別のサービスにするには、同じルートを持つプラグインを`PLUGIN_PATH`で読み込む
- **フロントエンド**: 各ページに対応する`.ts`ファイル（例: `orders.html` + `pages/orders.ts`）。認証が必要なページは`initPage()`を呼ぶ
- **画面のHTML**: `html`テンプレート（`lib/html.ts`、プラグインは`core.html`）で組み立て、`setSanitizedContent()`で出す。埋め込んだ値は文字として出る。`innerHTML`は使わない
- **暗号化された記録だけを扱う**: プラグインが`encryptedOnly`を宣言すると、画面は暗号化されていない注文と履歴の中身を表示も暗号化もしない
- **HTMLの共通部分**: `<!-- include: navbar.html -->`をビルド時に`src/partials/`の内容へ置換（`vite.config.ts`）
- **ステータス更新**: `withTransaction`でステータス履歴も同時記録（`PATCH /api/orders/:id/status`）
- **レート制限**: 一般API（100リクエスト/15分。ログイン中は利用者ごと、未ログインは接続元のIPごと）、ジオコーディング（IPごとに1リクエスト/秒、Nominatimの利用規約による）

## APIエンドポイント

| メソッド | エンドポイント | 説明 |
| ------ | --------------- | ------ |
| GET | /api/health | ヘルスチェック |
| POST | /api/geocode | 住所→座標変換（レート制限あり） |
| GET | /api/store | 店舗での役割、店舗キーのID、用途、平文が残る注文のID |
| PUT | /api/store/key | 店舗キーのIDの登録（管理者のみ、一度だけ） |
| PUT | /api/store/use-case | 店舗の用途の変更（管理者のみ） |
| GET | /api/orders | 全注文取得（`?history=true`で履歴も含む） |
| GET | /api/orders/:id | 注文詳細（ステータス履歴含む） |
| POST | /api/orders | 注文作成 |
| PUT | /api/orders/:id | 注文更新 |
| PUT | /api/orders/:id/encryption | 導入前の平文の注文を暗号文に置き換え |
| PATCH | /api/orders/:id/status | ステータス更新（履歴記録付き） |
| PUT | /api/orders/:id/history/:entryId | 履歴1件の修正（用途が`editableStatuses`で許した状態のみ） |
| DELETE | /api/orders/:id/history/:entryId | 履歴1件の削除（同上）。状態は残った最新の履歴に戻る |
| DELETE | /api/orders/:id | 注文削除（履歴も連動削除） |
| GET | /api/members | 管理者とメンバーの一覧（管理者のみ） |
| POST | /api/members | メンバーの招待（管理者のみ） |
| DELETE | /api/members/:id | メンバーの削除（管理者のみ、自分以外） |

## データベーススキーマ

`orders`と`status_history`はCASCADE削除で連携する:

- `store`: 店舗の設定（1行だけ）。`key_id`は店舗キーの識別子で、鍵そのものではない。`use_case`は用途のID
- `orders`: 注文データ本体。statusは用途が決めた状態のどれか（配達は`pending`, `delivering`, `delivered`, `completed`）で、APIが検証する。内容は`encrypted_data`に暗号化して入れる。平文の列は暗号化の導入前の注文だけが使う
- `status_history`: ステータス変更の監査ログ。備考と受取金額は`encrypted_data`に入れる
- `users`: ログインしたユーザー。`(issuer, subject)`で識別し、メールアドレスでは識別しない
- `invitations`: 店舗への招待。初回ログインで`user_id`が紐づき、以後は店舗での役割（`admin`, `member`）を表す
- `sessions`: ログインセッション（IDのハッシュ、ユーザー、有効期限）

`api/db/accounts.sql`にログイン関連の`users`と`sessions`、`api/db/store.sql`に残りの表を置く。店舗の表は1店舗分で、テナントを表す列は持たない。

既存のDBには`api/db/migrations/`のSQLを番号順に手動で適用する（`accounts.sql`と`store.sql`は新規作成時のみ実行される）。店舗ごとにスキーマを分けるプラグインが適用先を決められるように、ファイル名は`NNN_accounts_*.sql`か`NNN_store_*.sql`とし、1つのファイルで両方の表を変えない。

## 環境変数

```plain
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=pins
```

## サービスポート

- Web UI: <http://localhost> (開発: 3000, 本番: 80)
- API: <http://localhost:3001>
- PostgreSQL: localhost:5432
- 開発用ログインサーバー（Dex）: <http://localhost:5556/dex>

## 認証機能

### 概要

- **OIDC認証（必須）**: 外部IdPでログインする（標準はGoogle）。`OIDC_ENABLED=true`でないとログインできない
- **IdPの切り替え**: 標準のOIDC（discovery、認可コードフロー + PKCE）だけを使うため、`OIDC_*`環境変数の変更だけで切り替えられる（`email_verified`を返すIdPが必要）。IdP固有の処理は入れない
- **招待制**: 店舗の管理者が`members.html`でメールアドレスを登録した人だけがログインできる。招待メールは送らない。所属する店舗がなくなるとセッションも終了する
- **管理者**: 環境変数`ADMIN_EMAILS`の人は招待なしで管理者になる。招待で管理者にすることもできる
- **セッション**: アプリ独自のセッションを`sessions`テーブルに持つ（7日間）。IDはHttpOnly Cookieに、DBにはハッシュだけを保存する。IdPのトークンは保存しない
- **CSRF**: CSRFトークンはCookieとヘッダーの一致で検証する

### 注文の暗号化

運営者にも注文の内容が読めないように、ブラウザで暗号化してから送る（`web/src/lib/crypto.ts`）。

- **店舗キー**: 店舗ごとに自動生成する24文字のコード。HKDFでAES-256-GCMの鍵とキーIDを導出し、サーバーにはキーIDだけを登録する。人が決めるパスワードはサーバー側で総当たりできるため使わない
- **端末**: 取り出せない形の鍵をIndexedDBに保存するので、入力は端末ごとに一度だけ。メンバー用リンクはURLの`#`以降にコードを入れるため、サーバーには送られない
- **IV**: 注文1件または履歴1件を丸ごと1回で暗号化し、毎回新しいIVを使う。項目ごとに分けて同じIVを使ってはいけない
- **紛失**: すべての端末と控えを失うと復元できない
- **守れない範囲**: ステータス、日時、注文の件数はサーバーに見える。Google Mapsには地図の座標と住所が送られる。配信するJavaScript自体を運営者が書き換える攻撃は防げない

### 開発環境でのログインと地図

- **ログイン**: `docker-compose.yml`の`idp`（Dex）に、テスト用アカウント`owner@example.com`（管理者）と`staff@example.com`（招待が必要）がある。パスワードはどちらも`password`。設定は`dev/dex.yaml`
- **ネットワーク**: issuerのURLをブラウザとAPIで同じにするため、`idp`は`api`コンテナのネットワークを共有する
- **地図**: `VITE_GOOGLE_MAPS_API_KEY`が空だと、開発サーバーだけがOpenStreetMap（`web/src/plugins/openStreetMap.ts`）を読み込む。ビルドには含めない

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

3. 既存のDBには003以降のマイグレーションを番号順に適用する（新規のDBでは不要）

   ```bash
   cat api/db/migrations/00[3-5]_*.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d pins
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
