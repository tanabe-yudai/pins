# 📍 Pins

[![English](https://img.shields.io/badge/lang-en-blue.svg)](README.en.md)

[![CI](https://github.com/tanabe-yudai/pins/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/tanabe-yudai/pins/actions/workflows/ci.yml)
[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/tanabe-yudai/pins?include_prereleases)](https://github.com/tanabe-yudai/pins/releases)
![Node.js 26](https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Express 4](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![PostgreSQL 15](https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![Google Maps](https://img.shields.io/badge/Google%20Maps-4285F4?logo=googlemaps&logoColor=white)
[![GitHub Sponsors](https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/tanabe-yudai)

Pins は、出前の配達先や訪問先を地図にピン留めして、状況をチームで共有する軽量な Web アプリです。登録した内容はブラウザで暗号化して保存します。自分のサーバーで動かせます。

## 特徴

- 🗺️ **地図にピン留め**: 地図をクリックして場所を決めると、住所が自動で入ります（Google Maps）
- 🔒 **ブラウザで暗号化**: お客様名、住所、位置、金額、備考などを、店舗キーでブラウザが暗号化してから送ります。運営者にも中身は読めません（範囲は[注文の暗号化](#注文の暗号化)を参照）
- 👥 **招待制のログイン**: OIDC（Google など）でログインします。管理者が招待した人だけが使えます
- 🚚 **配達と訪問記録**: 店舗ごとに用途を選びます。配達は4段階のステータスで管理し、訪問記録は訪問日、担当者、メモを何度でも残せます
- 📱 **スマホ対応**: 配達員がスマートフォンからステータスを更新し、ワンタップでナビを起動できます。一覧は30秒ごとに自動で更新されます
- 🧩 **プラグイン**: このアプリのコードを変えずに、地図や住所の検索、用途を差し替えたり足したりできます

## 技術スタック

- **Frontend**: TypeScript, Vite, HTML, CSS, Google Maps JavaScript API
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL
- **認証**: OIDC（認可コードフロー + PKCE）
- **Infrastructure**: Docker, nginx（開発環境は Docker Compose）

## クイックスタート（開発環境）

### 前提条件

- Docker
- Docker Compose 2.24以降

### セットアップ

```bash
# リポジトリをクローン
git clone https://github.com/tanabe-yudai/pins.git
cd pins

# 開発環境を起動（初回はnpm installのため数分かかります）
docker compose up -d

# サンプルデータを投入（オプション）
docker compose exec api npm run seed
```

アプリケーションにアクセス:

- Web UI: <http://localhost:3000>
- API: <http://localhost:3001>

ログインには、開発専用のログインサーバーのテスト用アカウントを使います。パスワードはどちらも `password` です。

| メールアドレス | 役割 |
| ------------- | ---- |
| `owner@example.com` | 管理者 |
| `staff@example.com` | 管理者が「メンバー」画面で招待するとログインできる |

最初に `owner@example.com` でログインすると、店舗キーが一度だけ表示されます。別のブラウザで使うときに必要なので控えてください。

設定を変えるときは `cp .env.example .env` で `.env` を作り、`docker compose up -d` で反映します。

- **地図**: `VITE_GOOGLE_MAPS_API_KEY` が空の間は、代わりにOpenStreetMapを表示します（開発サーバーのみ）。
- **ログイン**: `OIDC_*` と `ADMIN_EMAILS` を設定すると、Googleなど実際のIdPを使います。以前の `.env` にこれらが残っていて、テスト用アカウントを使いたい場合は、その行を消してください。
- **テスト用アカウント**: [`dev/dex.yaml`](dev/dex.yaml) で追加できます。`docker compose restart idp` で反映します。

Linuxでは、Dockerが `api/node_modules` と `web/node_modules` をroot所有で作ります。Dockerを使わずに `npm install` する前に、`sudo chown` で所有者を変えてください。

### 更新するとき

```bash
git pull
docker compose up -d
```

データは消えません。新しい版で [`api/db/migrations/`](api/db/migrations/) にSQLが増えていたら、使っていた版より後のものを番号順に適用してください（手順は[ビルド済みイメージ](#ビルド済みイメージ)の PostgreSQL の項と同じです）。

### データを消して最初からやり直すとき

次を実行すると、**ローカルのデータベースが消えます**。普通の更新では使いません。使うのは、最初からやり直したいときと、Keycloak を使っていた頃の環境から移るときだけです。

```bash
docker compose down -v --remove-orphans
docker compose up -d
```

## 自前のサーバーで動かす

ビルド済みイメージを、自分で用意したHTTPSのリバースプロキシとPostgreSQLと組み合わせて使います。[ビルド済みイメージ](#ビルド済みイメージ)を参照してください。

## 使い方

### 店舗側（配達先登録）

1. ブラウザでアプリにアクセスし、ログイン
2. 「地図・登録」ページを開く
3. 地図をクリックして配達先の位置を指定する（クリックすると住所が自動で入ります。手で直せます）。「📍 現在地」ボタンは、地図を今いる場所に動かします。現在地を取得できないときは、登録済みの案件の周りを表示して、そのことをお知らせします
4. お客様名、金額、配達予定時刻、備考などを入力
5. 「登録」ボタンをクリック

### 配達員側（ステータス更新）

1. スマートフォンで `/delivery.html` にアクセス
2. 配達案件一覧が表示される
3. 各案件のボタンでアクション:
   - 🚚 配達開始: ステータスを「配達中」に変更
   - ✅ 出前済: ステータスを「配達済」に変更
   - 🍽️ 下げ膳済: ステータスを「下げ膳済」に変更
   - 🗺️ ナビ起動: ピンの位置までのナビゲーションをGoogle Mapsで開始（住所を手で直しても、行き先はピンの位置です）

### 訪問記録として使う

配達のほかに、挨拶回りなどの訪問記録にも使えます。管理者が最初の設定か「メンバー」画面で、店舗の用途を「訪問記録」にします。訪問先ごとに訪問日、担当者、メモを何度でも記録でき、1件ずつ修正や削除もできます。地図と一覧には訪問回数と最終訪問日が表示されます。

### メンバーの招待

管理者は「メンバー」画面で、メールアドレスを登録してメンバーを招待します。招待メールは送られないので、本人に直接伝えてください。登録した人だけがログインできます。別の端末で使うときは、店舗キーの入力が必要です。店舗キーが表示される最初の画面で、キー入りのメンバー用リンクをコピーできます。

### ステータスの色分け

配達:

- 🟠 オレンジ: 待機中
- 🔵 青: 配達中
- 🟢 緑: 配達済
- ⚪ グレー: 下げ膳済

訪問記録:

- 🟠 オレンジ: 未訪問
- 🟢 緑: 訪問済

## 注文の暗号化

運営者にも注文の内容が読めないように、ブラウザで暗号化してから送ります。

- **暗号化されるもの**: 案件の内容（お客様名、住所、位置、金額、配達予定時刻、備考など）と、履歴の備考や受取金額、訪問の記録
- **サーバーから見えるもの**: ステータス、日時、案件の件数、用途
- **Google Mapsに送られるもの**: 地図の表示とクリックした場所の住所検索のため、座標と住所が Google に送られます
- **店舗キー**: 店舗ごとに自動で作る24文字のコードです。サーバーには鍵そのものは送られず、見分けるためのIDだけを登録します。すべての端末と控えを失うと、内容は復元できません
- **守れないこと**: 配信される JavaScript 自体を運営者が書き換える攻撃は防げません

## API エンドポイント

ログインが必要です（`/api/health` と、ログインの開始・コールバックを除く）。

| メソッド | エンドポイント | 説明 |
| ------- | ------------- | ---- |
| GET | /api/health | ヘルスチェック |
| POST | /api/geocode | 住所→座標変換（OpenStreetMap Nominatim。1秒に1回まで） |
| GET | /api/store | 店舗での役割、店舗キーのID、用途 |
| PUT | /api/store/key | 店舗キーのIDの登録（管理者のみ、一度だけ） |
| PUT | /api/store/use-case | 店舗の用途の変更（管理者のみ） |
| GET | /api/orders | 全案件取得（`?history=true` で履歴も含む） |
| GET | /api/orders/:id | 案件詳細取得（履歴を含む） |
| POST | /api/orders | 案件作成 |
| PUT | /api/orders/:id | 案件更新 |
| PUT | /api/orders/:id/encryption | 暗号化の導入前の案件を暗号化 |
| PATCH | /api/orders/:id/status | ステータス更新（履歴を記録） |
| PUT | /api/orders/:id/history/:entryId | 履歴1件の修正（訪問記録のみ） |
| DELETE | /api/orders/:id/history/:entryId | 履歴1件の削除（訪問記録のみ） |
| DELETE | /api/orders/:id | 案件削除 |
| GET | /api/members | メンバーの一覧（管理者のみ） |
| POST | /api/members | メンバーの招待（管理者のみ） |
| DELETE | /api/members/:id | メンバーの削除（管理者のみ） |
| GET | /api/auth/me | ログイン中のユーザー |
| GET | /api/auth/oidc | ログイン開始（OIDC） |
| POST | /api/auth/logout | ログアウト |

## 環境変数

| 変数 | デフォルト | 説明 |
| ---- | --------- | ---- |
| `VITE_GOOGLE_MAPS_API_KEY` | （空） | Google Maps APIキー。ないと開発サーバーはOpenStreetMapを表示する |
| `VITE_SITE_TITLE` | Pins | サイトタイトル |
| `VITE_SITE_TITLE_ICON` | 📍 | サイトアイコン |
| `DB_USER` | postgres | DBユーザー |
| `DB_PASSWORD` | postgres | DBパスワード |
| `DB_NAME` | pins | DB名 |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_CALLBACK_URL` | （空） | 実際のIdPでログインするときの設定。開発環境では不要（Dexを使う）。`.env.example` を参照 |
| `ADMIN_EMAILS` | （空） | 招待なしで管理者になる人（カンマ区切り） |
| `TRUST_PROXY_HOPS` | 0 | APIの手前にあるリバースプロキシの数。アクセス回数の制限で接続元のIPを見分けるために使う |

### ビルド済みイメージ

リリースを公開すると、GitHub Actions が `ghcr.io/tanabe-yudai/pins-api` と `ghcr.io/tanabe-yudai/pins-web` を作り、リリースのタグを付けます。`pins-web` は起動時に次の変数を読みます。

| 変数 | デフォルト | 説明 |
| ---- | --------- | ---- |
| `GOOGLE_MAPS_API_KEY` | （空） | Google Maps APIキー。ビルド時に `VITE_GOOGLE_MAPS_API_KEY` を渡した場合はそちらを使う |
| `API_UPSTREAM` | api:3001 | APIの `ホスト:ポート` |
| `PLUGIN_SCRIPT` | （空） | 画面用プラグインのURLパス（カンマ区切り） |

`pins-api` は次の変数を読みます。

| 変数 | 例 | 説明 |
| ---- | -- | ---- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | db, 5432, pins, （秘密の値）, pins | PostgreSQLのデータベース |
| `OIDC_ENABLED` | true | `true` が必要。ないと誰もログインできない |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | https://accounts.google.com | IdP。`.env.example` を参照 |
| `OIDC_CALLBACK_URL` | https://pins.example.com/api/auth/oidc/callback | IdPにもリダイレクトURIとして登録する |
| `FRONTEND_URL` | https://pins.example.com | 利用者が開くURL |
| `ADMIN_EMAILS` | owner@example.com | 管理者（カンマ区切り） |
| `TRUST_PROXY_HOPS` | 2 | APIの手前にあるプロキシの数。自分のリバースプロキシと `pins-web` |
| `PLUGIN_PATH` | （空） | API用プラグインのモジュール（カンマ区切り） |

ほかに次のものが必要です。

- **PostgreSQL 15**: 空のデータベースに [`api/db/accounts.sql`](api/db/accounts.sql)、[`api/db/store.sql`](api/db/store.sql) の順でテーブルを作ります。更新するときは、使っていた版より後に [`api/db/migrations/`](api/db/migrations/) に加わったファイルを番号順に適用します。
- **HTTPSのリバースプロキシ**: すべてのリクエストを `pins-web` の80番ポートに送ります。`/api/` は `pins-web` が `pins-api` に送ります。`pins-api` は `NODE_ENV=production` で動くため、セッションとCSRFのCookieに `Secure` が付きます。ブラウザはHTTPではこのCookieを送らないので、HTTPSで公開しないとログインできません。ブラウザでの注文の暗号化にもHTTPSが必要です。

### プラグイン

このアプリのコードを変えずに、機能を追加できます。API用のプラグインは `PLUGIN_PATH` に、画面用のプラグイン（ESモジュール）は `PLUGIN_SCRIPT` に指定します。どちらもカンマ区切りで複数指定できます。拡張点の説明は [`api/src/plugin.ts`](api/src/plugin.ts) と [`web/src/lib/plugin.ts`](web/src/lib/plugin.ts) にあります。

地図もプラグインです。同梱の [`googleMaps.ts`](web/src/plugins/googleMaps.ts) の代わりに、`map` を持つプラグインを使えます。その場合は、[`nginx.conf`](web/nginx.conf) の Content Security Policy にもその地図サービスを加えてください。

### 表示の変更

サイトのタイトルとアイコンは `VITE_SITE_TITLE` と `VITE_SITE_TITLE_ICON` で変えられます。配達の画面名は、開発環境では `.env.example` の `VITE_PAGE_*` で変えられます。ほかの文言は画面のコードに書かれています。

## 開発

### ローカル開発環境（Docker不使用）

```bash
# API
cd api && npm install && npm run dev

# Web
cd web && npm install && npm start
```

### データベース操作

```bash
# PostgreSQLに接続
docker compose exec db psql -U postgres -d pins

# テーブル一覧
\dt

# データ確認
SELECT * FROM orders;
```

## ライセンス

AGPL-3.0 - 詳細は [LICENSE](LICENSE) を参照。

### 使用サービス

- **Google Maps Platform**: [利用規約](https://cloud.google.com/maps-platform/terms)に従って使用
  - Maps JavaScript API
  - Geocoding API（クリックした場所の住所検索）
  - 以前の月額$200の無料枠は終わり、サービスごとの無料利用枠に変わっています。料金は[公式の料金ページ](https://developers.google.com/maps/billing-and-pricing/pricing)を確認してください
- **OpenStreetMap Nominatim**: `/api/geocode` の住所検索に使用（[利用ポリシー](https://operations.osmfoundation.org/policies/nominatim/)）

## 作者

田邉 優汰 (tanabe-yudai)
