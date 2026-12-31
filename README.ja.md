# 📍 Pins

[![en](https://img.shields.io/badge/lang-en-blue.svg)](README.md)

Pins は、出前先を地図にピン留めして配達状況を可視化する軽量なWebアプリです。

## 特徴

- 🗺️ **地図ベースの配達管理**: Google Mapsを使用した配達先の可視化
- 📍 **ジオコーディング対応**: 住所入力から自動で座標を取得（Google Maps Geocoding API）
- 📱 **スマホ対応**: 配達員がスマートフォンから簡単にステータス更新
- 🚚 **リアルタイム更新**: 配達状況をリアルタイムで追跡
- 📊 **ステータス管理**: 待機中 → 配達中 → 配達済 → 下げ膳済の4段階管理
- 🗺️ **ナビゲーション連携**: Google Mapsとの連携で簡単にナビ起動
- 📍 **現在地取得**: GPS機能で現在地を地図に表示
- 🔒 **自動HTTPS**: Let's Encryptによる自動SSL証明書取得・更新

## 技術スタック

- **Frontend**: TypeScript, HTML, CSS, Google Maps JavaScript API
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL
- **Infrastructure**: Docker, Docker Compose, nginx-proxy, Let's Encrypt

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

以前のバージョンの環境が残っている場合や、データを消して最初からやり直す場合は、次を実行します。**ローカルのデータベースは消えます。**

```bash
docker compose down -v --remove-orphans
docker compose up -d
```

Linuxでは、Dockerが `api/node_modules` と `web/node_modules` をroot所有で作ります。Dockerを使わずに `npm install` する前に、`sudo chown` で所有者を変えてください。

## 本番環境へのデプロイ

本番環境では自動HTTPS（Let's Encrypt）が有効になります。

### 1. サーバーの準備

```bash
# VMインスタンスを作成（Ubuntu 22.04推奨）
# Docker & Docker Composeをインストール

# リポジトリをクローン
git clone https://github.com/tanabe-yudai/pins.git
cd pins
```

### 2. 環境変数の設定

```bash
cp .env.example .env
```

`.env` ファイルを編集:

```bash
# 必須: ドメインとSSL設定
DOMAIN=your-domain.com
SSL_EMAIL=admin@your-domain.com

# 必須: Google Maps APIキー
VITE_GOOGLE_MAPS_API_KEY=your-api-key

# 必須: データベース（本番用の強力なパスワードに変更）
DB_PASSWORD=secure-random-password

# 必須: ログイン（Googleの例）
OIDC_ISSUER_URL=https://accounts.google.com
OIDC_CLIENT_ID=your-oidc-client-id
OIDC_CLIENT_SECRET=your-oidc-client-secret
ADMIN_EMAILS=owner@example.com
```

### 3. DNSの設定

ドメインのAレコードをサーバーのIPアドレスに向けてください。

### 4. アプリケーションの起動

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

初回起動時、Let's EncryptがSSL証明書を自動取得します（1-2分）。

### 対応デプロイ先

- **GCP Compute Engine**: VMインスタンス（月額 $7-20）
- **AWS EC2**: VMインスタンス
- **DigitalOcean Droplets**: シンプルなVMサービス

## 使い方

### 店舗側（配達先登録）

1. ブラウザでアプリにアクセス
2. 「地図・登録」ページで配達先情報を入力
3. 以下の3つの方法で住所を設定:
   - **手入力**: 住所を直接入力
   - **地図クリック**: 地図上をクリックして自動で住所を取得
   - **現在地取得**: 「📍 現在地」ボタンをクリック
4. 金額、配達予定時刻、備考を入力
5. 「登録」ボタンをクリック

### 配達員側（ステータス更新）

1. スマートフォンで `/delivery.html` にアクセス
2. 配達案件一覧が表示される
3. 各案件のボタンでアクション:
   - 🚚 配達開始: ステータスを「配達中」に変更
   - ✅ 出前済: ステータスを「配達済」に変更
   - 🍽️ 下げ膳済: ステータスを「下げ膳済」に変更
   - 🗺️ ナビ起動: Google Mapsでナビゲーションを開始

### 訪問記録として使う

配達のほかに、挨拶回りなどの訪問記録にも使えます。管理者が最初の設定か「メンバー」画面で、店舗の用途を「訪問記録」にします。訪問先ごとに訪問日、担当者、メモを何度でも記録でき、地図と一覧に訪問回数と最終訪問日が表示されます。

### ステータスの色分け

- 🟠 オレンジ: 待機中
- 🔵 青: 配達中
- 🟢 緑: 配達済
- ⚪ グレー: 下げ膳済

## API エンドポイント

| メソッド | エンドポイント | 説明 |
| ------- | ------------- | ---- |
| GET | /api/health | ヘルスチェック |
| POST | /api/geocode | 住所→座標変換 |
| GET | /api/orders | 全案件取得 |
| GET | /api/orders/:id | 案件詳細取得 |
| POST | /api/orders | 案件作成 |
| PUT | /api/orders/:id | 案件更新 |
| PATCH | /api/orders/:id/status | ステータス更新 |
| DELETE | /api/orders/:id | 案件削除 |

## 環境変数

### 必須

| 変数 | 説明 |
| ---- | ---- |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps APIキー（本番環境のみ） |
| `DOMAIN` | 本番ドメイン（本番環境のみ） |
| `SSL_EMAIL` | Let's Encrypt通知用メール（本番環境のみ） |

### オプション

| 変数 | デフォルト | 説明 |
| ---- | --------- | ---- |
| `VITE_SITE_TITLE` | Pins | サイトタイトル |
| `VITE_SITE_TITLE_ICON` | 📍 | サイトアイコン |
| `DB_USER` | postgres | DBユーザー |
| `DB_PASSWORD` | postgres | DBパスワード |
| `DB_NAME` | pins | DB名 |
| `TRUST_PROXY_HOPS` | 0 | APIの手前にあるリバースプロキシの数。アクセス回数の制限で接続元のIPを見分けるために使う |

### ビルド済みイメージ

リリースを公開すると、GitHub Actions が `ghcr.io/tanabe-yudai/pins-api` と `ghcr.io/tanabe-yudai/pins-web` を作り、リリースのタグを付けます。`pins-web` は起動時に次の変数を読みます。

| 変数 | デフォルト | 説明 |
| ---- | --------- | ---- |
| `GOOGLE_MAPS_API_KEY` | （空） | Google Maps APIキー。ビルド時に `VITE_GOOGLE_MAPS_API_KEY` を渡した場合はそちらを使う |
| `API_UPSTREAM` | api:3001 | APIの `ホスト:ポート` |
| `PLUGIN_SCRIPT` | （空） | 画面用プラグインのURLパス（カンマ区切り） |

`pins-api` は `NODE_ENV=production` で動くため、セッションとCSRFのCookieに `Secure` が付きます。ブラウザはHTTPではこのCookieを送らないので、HTTPSで公開しないとログインできません。

### プラグイン

このアプリのコードを変えずに、機能を追加できます。API用のプラグインは `PLUGIN_PATH` に、画面用のプラグイン（ESモジュール）は `PLUGIN_SCRIPT` に指定します。どちらもカンマ区切りで複数指定できます。拡張点の説明は [`api/src/plugin.ts`](api/src/plugin.ts) と [`web/src/lib/plugin.ts`](web/src/lib/plugin.ts) にあります。

地図もプラグインです。同梱の [`googleMaps.ts`](web/src/plugins/googleMaps.ts) の代わりに、`map` を持つプラグインを使えます。その場合は、[`nginx.conf`](web/nginx.conf) の Content Security Policy にもその地図サービスを加えてください。

UIテキストは全て環境変数でカスタマイズ可能です。詳細は `.env.example` を参照してください。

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
  - Geocoding API
  - 月額$200の無料枠あり

## 作者

田邉 優汰 (tanabe-yudai)
