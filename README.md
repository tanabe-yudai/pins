# 📍 Pin-Deli

pin-deli は、出前先を地図にピン留めして配達状況を可視化する軽量なWebアプリです。

## 特徴

- 🗺️ **地図ベースの配達管理**: OpenStreetMapを使用した配達先の可視化
- 📍 **ジオコーディング対応**: 住所入力から自動で座標を取得
- 📱 **スマホ対応**: 配達員がスマートフォンから簡単にステータス更新
- 🚚 **リアルタイム更新**: 配達状況をリアルタイムで追跡
- 📊 **ステータス管理**: 待機中 → 配達中 → 配達済 → 下げ膳済の4段階管理
- 🗺️ **ナビゲーション連携**: Google Mapsとの連携で簡単にナビ起動

## 技術スタック

- **Frontend**: HTML, CSS, JavaScript, Leaflet.js
- **Backend**: Node.js, Express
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
```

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
3. 住所を入力して「ジオコーディング」ボタンをクリックすると自動で緯度経度を取得
4. または地図上をクリックして直接座標を指定
5. 金額、配達予定時刻、所要時間、備考を入力
6. 「登録」ボタンをクリック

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

- **OpenStreetMap**: 地図データは [OpenStreetMap](https://www.openstreetmap.org/) の貢献者によって提供され、[Open Database License (ODbL)](https://www.openstreetmap.org/copyright) の下でライセンスされています。
- **Nominatim Geocoding API**: [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/) は [usage policy](https://operations.osmfoundation.org/policies/nominatim/) に従って使用されています。
- **Leaflet.js**: BSD 2-Clause License

## 作者

田邉 優汰 (tanabe-yudai)
