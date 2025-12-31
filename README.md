# 📍 Pin-Deli

pin-deli は、出前先を地図にピン留めして配達状況を可視化する軽量なWebアプリです。

## 特徴

- 🗺️ **地図ベースの配達管理**: Google Mapsを使用した配達先の可視化
- 📍 **ジオコーディング対応**: 住所入力から自動で座標を取得（Google Maps Geocoding API）
- 📱 **スマホ対応**: 配達員がスマートフォンから簡単にステータス更新
- 🚚 **リアルタイム更新**: 配達状況をリアルタイムで追跡
- 📊 **ステータス管理**: 待機中 → 配達中 → 配達済 → 下げ膳済の4段階管理
- 🗺️ **ナビゲーション連携**: Google Mapsとの連携で簡単にナビ起動
- 📍 **現在地取得**: GPS機能で現在地を地図に表示

## 技術スタック

- **Frontend**: TypeScript, HTML, CSS, Google Maps JavaScript API
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL
- **Infrastructure**: Docker, Docker Compose

## セットアップ

### 前提条件

- Docker
- Docker Compose

### インストール手順

1. リポジトリをクローン

```bash
git clone https://github.com/tanabe-yudai/pin-deli.git
cd pin-deli
```

1. 環境変数を設定

```bash
cp .env.example .env
# .envファイルを編集してGoogle Maps APIキーを設定
# GOOGLE_MAPS_API_KEY=あなたのAPIキー
```

**環境変数の種類:**

- `GOOGLE_MAPS_API_KEY`: Google Maps APIキー（必須）
- `VITE_SITE_TITLE`: サイトタイトル（デフォルト: Pin-Deli）
- `VITE_SITE_TITLE_ICON`: サイトタイトルアイコン（デフォルト: 📍）
- その他UI関連の環境変数（ナビゲーション、フォームラベル等）

`.env`ファイルで全てのUIテキストをカスタマイズ可能です。変更後は以下のコマンドで反映されます：

```bash
docker compose up -d --force-recreate web
```

**Google Maps APIキーの取得方法:**

1. [Google Cloud Console](https://console.cloud.google.com/)にアクセス
2. 新しいプロジェクトを作成（または既存のプロジェクトを選択）
3. [APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials)に移動
4. 「CREATE CREDENTIALS」→「API key」をクリック
5. 以下のAPIを有効化:
   - Maps JavaScript API
   - Geocoding API
   - Places API (オプション)
6. 作成されたAPIキーを`.env`ファイルの`GOOGLE_MAPS_API_KEY`に設定

**注意:** 本番環境では、APIキーに適切な制限（HTTPリファラー、IPアドレスなど）を設定してください。

1. Dockerコンテナを起動

```bash
docker-compose up -d
```

1. データベースの初期化が完了するまで待機（約10秒）

2. サンプルデータを投入（オプション）

```bash
docker-compose exec api npm run seed
```

1. アプリケーションにアクセス

- Web UI: <http://localhost:3000>
- API: <http://localhost:3001>

## 使い方

### 店舗側（配達先登録）

1. ブラウザで `http://localhost:3000` にアクセス
2. 「地図・登録」ページで配達先情報を入力
3. 以下の3つの方法で住所を設定:
   - **手入力**: 住所を直接入力
   - **地図クリック**: 地図上をクリックして自動で住所を取得（逆ジオコーディング）
   - **現在地取得**: 右上の「📍 現在地」ボタンをクリックして現在地を地図に表示
4. 金額、配達予定時刻、所要時間、備考を入力
5. 「登録」ボタンをクリック

### 配達員側（ステータス更新）

1. スマートフォンで `http://localhost:3000/delivery.html` にアクセス
2. 配達案件一覧が表示される
3. 各案件のボタンで以下のアクションが可能:
   - 🚚 配達開始: ステータスを「配達中」に変更
   - ✅ 出前済: ステータスを「配達済」に変更
   - 🍽️ 下げ膳済: ステータスを「下げ膳済」に変更
   - 🗺️ ナビ起動: Google Mapsでナビゲーションを開始

### 案件一覧・地図表示

1. 「案件一覧」ページで全案件を表示
2. ステータスでフィルタリング可能
3. 地図上に色分けされたピンで表示:
   - 🟠 オレンジ: 待機中
   - 🔵 青: 配達中
   - 🟢 緑: 配達済
   - ⚪ グレー: 下げ膳済
4. 案件カードをクリックで詳細ページへ

## データベース構造

### orders テーブル

| カラム名 | 型 | 説明 |
| --------- | ----- | ------ |
| id | SERIAL | 主キー |
| address | TEXT | 配達先住所 |
| lat | DECIMAL(10,8) | 緯度 |
| lng | DECIMAL(11,8) | 経度 |
| amount | INTEGER | 金額（円） |
| eta | TIMESTAMP | 配達予定時刻 |
| duration | INTEGER | 所要時間（分） |
| status | VARCHAR(50) | ステータス |
| note | TEXT | 備考 |
| created_at | TIMESTAMP | 作成日時 |
| updated_at | TIMESTAMP | 更新日時 |

### status_history テーブル

| カラム名 | 型 | 説明 |
| --------- | ----- | ------ |
| id | SERIAL | 主キー |
| order_id | INTEGER | 注文ID（外部キー） |
| status | VARCHAR(50) | ステータス |
| note | TEXT | メモ |
| changed_at | TIMESTAMP | 変更日時 |

## API エンドポイント

### Orders

- `GET /api/orders` - 全案件取得
- `GET /api/orders/:id` - 案件詳細取得
- `POST /api/orders` - 案件作成
- `PUT /api/orders/:id` - 案件更新
- `DELETE /api/orders/:id` - 案件削除
- `PATCH /api/orders/:id/status` - ステータス更新

### Geocoding

- `POST /api/geocode` - 住所からジオコーディング

### Health Check

- `GET /api/health` - ヘルスチェック

## 本番環境へのデプロイ

### VM インスタンスへのデプロイ（最もシンプル）

GCP Compute EngineやAWS EC2などのVMインスタンスに直接デプロイする方法です。

```bash
# 1. VMインスタンスを作成（Ubuntu 22.04推奨）
# 2. Docker & Docker Composeをインストール
# 3. リポジトリをクローン
git clone https://github.com/tanabe-yudai/pin-deli.git
cd pin-deli

# 4. 環境変数を設定
cp .env.example .env
# .envファイルを編集（VITE_GOOGLE_MAPS_API_KEY等）

# 5. アプリケーションを起動
docker compose -f docker-compose.prod.yml up -d --build
```

**コスト**: 月額 $7-20（GCP e2-microからe2-small）
**所要時間**: 約30分

詳細な手順は [DEPLOYMENT_VM.md](DEPLOYMENT_VM.md) を参照してください。

### Railway へのデプロイ（PaaS）

Railwayは docker-compose に対応しており、GitHubから自動デプロイできます。

詳細な手順は [DEPLOYMENT.md](DEPLOYMENT.md) を参照してください。

### その他のデプロイ先

- **AWS EC2**: VMインスタンス（VM手順と同様）
- **Google Cloud Run**: コンテナベースのサーバーレス
- **Render**: docker-compose 対応、無料プランあり
- **DigitalOcean Droplets**: シンプルなVMサービス

## 開発

### ローカル開発環境

```bash
# APIサーバーを開発モードで起動
cd api
npm install
npm run dev

# Webサーバーを開発モードで起動
cd web
npm install
npm start
```

### データベース操作

```bash
# PostgreSQLに接続
docker-compose exec db psql -U postgres -d pindeli

# テーブル一覧表示
\dt

# データ確認
SELECT * FROM orders;
SELECT * FROM status_history;
```

## ライセンス

MIT License - 詳細は [LICENSE](LICENSE) ファイルを参照してください。

### 使用しているサービスとライセンス

- **Google Maps Platform**: 地図表示とジオコーディングに使用。[Google Maps Platform Terms of Service](https://cloud.google.com/maps-platform/terms)に従って使用されています。
  - Maps JavaScript API
  - Geocoding API
  - 月額$200の無料枠が利用可能

## 作者

田邉 優汰 (tanabe-yudai)
