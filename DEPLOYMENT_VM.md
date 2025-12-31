# VM デプロイメントガイド（GCP Compute Engine）

このドキュメントでは、Pin-DeliアプリをGCP Compute Engine VMインスタンスにデプロイする最もシンプルな手順を説明します。

## 📋 前提条件

- Google Cloudアカウント
- Google Maps APIキー
- gcloudコマンドラインツール（オプション、ブラウザでも可）

## 💰 コスト見積もり

### 推奨スペック: e2-small

- **vCPU**: 2コア共有
- **メモリ**: 2GB
- **ディスク**: 20GB SSD
- **料金**: 約 **$15-20/月** (東京リージョン)
- **無料枠**: 新規ユーザーは$300クレジット（90日間有効）

### より安価な構成: e2-micro

- **vCPU**: 0.25-2コア共有
- **メモリ**: 1GB
- **ディスク**: 10GB SSD
- **料金**: 約 **$7-10/月**
- **注意**: メモリが少ないため、ビルド時にスワップが必要な場合あり

## 🚀 デプロイ手順

### 1. GCP VMインスタンスの作成

#### ブラウザから作成（推奨）

1. [GCP Console](https://console.cloud.google.com/compute/instances) にアクセス
2. プロジェクトを選択（なければ新規作成）
3. 「インスタンスを作成」をクリック

**設定項目**:

- **名前**: `pin-deli-vm`
- **リージョン**: `asia-northeast1` (東京)
- **ゾーン**: `asia-northeast1-a`
- **マシンタイプ**: `e2-small` (2GB RAM)
- **ブートディスク**:
  - OS: `Ubuntu 22.04 LTS`
  - サイズ: `20GB` SSD
- **ファイアウォール**:
  - ✅ HTTPトラフィックを許可
  - ✅ HTTPSトラフィックを許可

1. 「作成」をクリック

#### gcloudコマンドで作成（上級者向け）

```bash
gcloud compute instances create pin-deli-vm \
  --zone=asia-northeast1-a \
  --machine-type=e2-small \
  --image-family=ubuntu-2204-lts \
  --image-project=ubuntu-os-cloud \
  --boot-disk-size=20GB \
  --boot-disk-type=pd-ssd \
  --tags=http-server,https-server
```

### 2. ファイアウォールルールの設定

VMインスタンスのページで「ネットワークの詳細を表示」をクリックし、ファイアウォールルールを確認:

```bash
# ポート3000（Web）とポート3001（API）を開放
gcloud compute firewall-rules create allow-pin-deli \
  --allow=tcp:3000,tcp:3001 \
  --target-tags=http-server
```

または、ブラウザから:

1. VPC ネットワーク > ファイアウォール
2. 「ファイアウォールルールを作成」
3. 以下を設定:
   - **名前**: `allow-pin-deli`
   - **ターゲットタグ**: `http-server`
   - **送信元IPv4範囲**: `0.0.0.0/0`
   - **プロトコルとポート**: `tcp:3000,3001`

### 3. VMへのSSH接続

#### ブラウザから接続（最も簡単）

1. Compute Engine > VMインスタンス
2. `pin-deli-vm` の行で「SSH」ボタンをクリック
3. ブラウザでターミナルが開く

#### gcloudコマンドで接続

```bash
gcloud compute ssh pin-deli-vm --zone=asia-northeast1-a
```

### 4. 必要なソフトウェアのインストール

VMに接続したら、以下のコマンドを実行:

```bash
# システムアップデート
sudo apt update && sudo apt upgrade -y

# Dockerのインストール
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# Docker Composeのインストール
sudo apt install -y docker-compose-plugin

# 現在のユーザーをdockerグループに追加（sudo不要にする）
sudo usermod -aG docker $USER

# Gitのインストール
sudo apt install -y git

# 一度ログアウトして再ログイン（dockerグループ反映のため）
exit
```

再度SSHで接続:

```bash
gcloud compute ssh pin-deli-vm --zone=asia-northeast1-a
```

### 5. アプリケーションのデプロイ

```bash
# リポジトリをクローン
git clone https://github.com/tanabe-yudai/pin-deli.git
cd pin-deli

# 環境変数を設定
cp .env.example .env
nano .env  # またはvi .env
```

`.env`ファイルを編集（必須項目）:

```bash
# データベース設定（本番用の強力なパスワードに変更）
DB_USER=postgres
DB_PASSWORD=<ランダムな強力なパスワード>
DB_NAME=pindeli

# Google Maps APIキー（必須）
VITE_GOOGLE_MAPS_API_KEY=<あなたのAPIキー>

# サイトタイトル（オプション）
VITE_SITE_TITLE=Pin-Deli
VITE_SITE_TITLE_ICON=📍
```

保存して終了（nano: `Ctrl+X` → `Y` → `Enter`）

### 6. アプリケーションの起動

```bash
# 本番環境用にビルド＆起動
docker compose -f docker-compose.prod.yml up -d --build
```

初回ビルドは5-10分かかります。進行状況を確認:

```bash
docker compose -f docker-compose.prod.yml logs -f
```

ログが流れるのを確認したら `Ctrl+C` で抜ける（アプリは停止しない）

### 7. 動作確認

VMの外部IPアドレスを確認:

```bash
# VMインスタンスページで確認、または
gcloud compute instances describe pin-deli-vm \
  --zone=asia-northeast1-a \
  --format='get(networkInterfaces[0].accessConfigs[0].natIP)'
```

ブラウザでアクセス:

```
http://<外部IP>:3000
```

APIヘルスチェック:

```bash
curl http://<外部IP>:3001/api/health
```

期待されるレスポンス:

```json
{
  "status": "ok",
  "timestamp": "2025-01-01T00:00:00.000Z",
  "database": "connected"
}
```

### 8. 独自ドメインの設定（オプション）

#### 8.1 静的IPアドレスの予約

```bash
# 現在のエフェメラルIPを静的IPに変換
gcloud compute addresses create pin-deli-ip \
  --region=asia-northeast1 \
  --addresses=<現在の外部IP>

# VMに静的IPを割り当て
gcloud compute instances delete-access-config pin-deli-vm \
  --zone=asia-northeast1-a \
  --access-config-name="External NAT"

gcloud compute instances add-access-config pin-deli-vm \
  --zone=asia-northeast1-a \
  --address=<予約した静的IP>
```

#### 8.2 DNSレコードの設定

ドメインレジストラ（お名前.com、Google Domainsなど）で:

1. Aレコードを追加:
   - **ホスト名**: `@` または `www`
   - **タイプ**: `A`
   - **値**: `<静的IP>`
   - **TTL**: `3600`

2. 反映を待つ（最大48時間、通常は数分〜数時間）

3. 確認:

```bash
nslookup yourdomain.com
```

#### 8.3 Nginxリバースプロキシ（HTTPSサポート）

VMにNginxをインストールしてリバースプロキシとして使用:

```bash
sudo apt install -y nginx certbot python3-certbot-nginx

# Nginx設定
sudo nano /etc/nginx/sites-available/pin-deli
```

設定内容:

```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        proxy_pass http://localhost:3001/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

設定を有効化:

```bash
sudo ln -s /etc/nginx/sites-available/pin-deli /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

SSL証明書を取得（Let's Encrypt）:

```bash
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
```

自動更新の確認:

```bash
sudo systemctl status certbot.timer
```

### 9. 自動起動の設定

VMが再起動した時に自動的にアプリを起動:

```bash
# systemdサービスファイルを作成
sudo nano /etc/systemd/system/pin-deli.service
```

内容:

```ini
[Unit]
Description=Pin-Deli Application
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/<あなたのユーザー名>/pin-deli
ExecStart=/usr/bin/docker compose -f docker-compose.prod.yml up -d
ExecStop=/usr/bin/docker compose -f docker-compose.prod.yml down
User=<あなたのユーザー名>

[Install]
WantedBy=multi-user.target
```

サービスを有効化:

```bash
sudo systemctl daemon-reload
sudo systemctl enable pin-deli.service
sudo systemctl start pin-deli.service
```

## 🔄 アップデート手順

新しいコードをデプロイする場合:

```bash
cd ~/pin-deli

# 最新コードを取得
git pull origin main

# コンテナを再ビルド＆再起動
docker compose -f docker-compose.prod.yml up -d --build

# ログを確認
docker compose -f docker-compose.prod.yml logs -f
```

## 🔧 運用コマンド

### ログの確認

```bash
# 全サービスのログ
docker compose -f docker-compose.prod.yml logs -f

# 特定サービスのログ
docker compose -f docker-compose.prod.yml logs -f api
docker compose -f docker-compose.prod.yml logs -f web
docker compose -f docker-compose.prod.yml logs -f db
```

### コンテナの状態確認

```bash
docker compose -f docker-compose.prod.yml ps
```

### データベースバックアップ

```bash
# バックアップディレクトリを作成
mkdir -p ~/backups

# PostgreSQLをバックアップ
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U postgres pindeli > ~/backups/pindeli-$(date +%Y%m%d-%H%M%S).sql

# 古いバックアップを削除（30日以上前）
find ~/backups -name "pindeli-*.sql" -mtime +30 -delete
```

### データベースリストア

```bash
# バックアップファイルを指定してリストア
cat ~/backups/pindeli-20250101-120000.sql | \
  docker compose -f docker-compose.prod.yml exec -T db \
  psql -U postgres pindeli
```

### コンテナの再起動

```bash
# 全サービス再起動
docker compose -f docker-compose.prod.yml restart

# 特定サービスのみ
docker compose -f docker-compose.prod.yml restart api
```

### リソース使用状況の確認

```bash
# Dockerコンテナのリソース使用状況
docker stats

# ディスク使用状況
df -h

# メモリ使用状況
free -h
```

## 📊 モニタリング

### GCP Monitoring（推奨）

1. [GCP Monitoring](https://console.cloud.google.com/monitoring) にアクセス
2. VMインスタンスを選択
3. 以下のメトリクスを確認:
   - CPU使用率
   - メモリ使用率
   - ディスクI/O
   - ネットワークトラフィック

### アラート設定

CPU使用率が80%を超えたら通知:

```bash
gcloud alpha monitoring policies create \
  --notification-channels=<チャネルID> \
  --display-name="Pin-Deli High CPU" \
  --condition-display-name="CPU > 80%" \
  --condition-threshold-value=0.8 \
  --condition-threshold-duration=300s
```

## 🐛 トラブルシューティング

### コンテナが起動しない

```bash
# ログを確認
docker compose -f docker-compose.prod.yml logs

# 特定のコンテナを再起動
docker compose -f docker-compose.prod.yml restart db
docker compose -f docker-compose.prod.yml restart api
```

### データベース接続エラー

```bash
# データベースコンテナの状態確認
docker compose -f docker-compose.prod.yml exec db pg_isready -U postgres

# データベースに直接接続
docker compose -f docker-compose.prod.yml exec db psql -U postgres -d pindeli
```

### ディスク容量不足

```bash
# Dockerの未使用リソースを削除
docker system prune -a --volumes

# ログファイルのクリーンアップ
sudo journalctl --vacuum-time=7d
```

### メモリ不足（e2-microの場合）

スワップファイルを作成:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile

# 永続化
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 🔐 セキュリティのベストプラクティス

### 1. ファイアウォールの最小化

不要なポートは閉じる:

```bash
# SSHのみに制限（開発完了後）
gcloud compute firewall-rules update default-allow-ssh \
  --source-ranges=<あなたのIPアドレス>/32
```

### 2. 自動セキュリティアップデート

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

### 3. SSH鍵認証のみに制限

```bash
sudo nano /etc/ssh/sshd_config
```

以下を変更:

```
PasswordAuthentication no
PermitRootLogin no
```

再起動:

```bash
sudo systemctl restart sshd
```

### 4. fail2ban のインストール

ブルートフォース攻撃を防ぐ:

```bash
sudo apt install -y fail2ban
sudo systemctl enable fail2ban
sudo systemctl start fail2ban
```

## 💡 コスト削減のヒント

### 1. プリエンプティブルVM（最大80%割引）

テスト環境向け（24時間以内に自動停止）:

```bash
gcloud compute instances create pin-deli-preempt \
  --preemptible \
  --machine-type=e2-small \
  --zone=asia-northeast1-a
```

### 2. スケジュール停止

夜間・休日は停止してコスト削減:

```bash
# Cloud Schedulerで定期停止を設定
# 例: 毎日22時に停止、翌朝8時に起動
```

### 3. スナップショットでバックアップ

データ保護とコスト削減:

```bash
gcloud compute disks snapshot pin-deli-vm \
  --zone=asia-northeast1-a \
  --snapshot-names=pin-deli-snapshot-$(date +%Y%m%d)
```

## 📚 参考リンク

- [GCP Compute Engine ドキュメント](https://cloud.google.com/compute/docs)
- [Docker Compose ドキュメント](https://docs.docker.com/compose/)
- [Ubuntu サーバーガイド](https://ubuntu.com/server/docs)
- [Let's Encrypt](https://letsencrypt.org/)

---

Happy Deploying! 🚀
