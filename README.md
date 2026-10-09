# holo-wiki-scraper

ホロライブ非公式wiki（Seesaa Wiki）のイベントスケジュールをスクレイピングし、JSON形式で配信するNode.js / Hono / pnpm製APIサーバーです。

## 動作要件

* **OS**: Ubuntu Server 20.04 / 22.04 / 24.04 LTS 等（Linux）
* **ランタイム**: Node.js (v20+)
* **パッケージマネージャー**: [pnpm](https://pnpm.io/) (v9+)
* **ネットワーク**: 日本国内のIPアドレス環境（※Seesaa Wikiの海外IP制限を回避するため）

---

## セットアップ手順（Ubuntu Server）

### 1. Node.js と pnpm のインストール

Node.js および pnpm が未導入の場合はインストールします。

```bash
# Node.js LTSの導入（NodeSource経由の例）
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git

# pnpmの有効化またはインストール
corepack enable
corepack prepare pnpm@latest --activate
# または npm i -g pnpm

# バージョン確認
node -v
pnpm -v
```

### 2. リポジトリのクローンと依存関係インストール

```bash
git clone https://github.com/y-moriya/holo-wiki-scraper.git
cd holo-wiki-scraper
pnpm install
```

### 3. 起動と動作確認

```bash
# デフォルトポート（38520）で起動
pnpm start

# 開発モード（ファイル監視付き）
pnpm dev

# テスト実行
pnpm test
```

起動後、別のターミナルやブラウザから動作を確認します。

```bash
# ルート確認
curl http://localhost:38520/

# イベント一覧APIの確認
curl http://localhost:38520/api/events
```

---

## 起動ポートについて

* **デフォルトポート**: **`38520`**
  他の一般的なサーバーアプリケーションやWeb開発ポート（80, 443, 3000, 8000, 8080等）と重複しにくい高位ポートをデフォルトとしています。
* **ポートの変更**:
  環境変数 `PORT` を指定することで、任意のポート番号に変更可能です。

```bash
PORT=40000 pnpm start
```

---

## systemd による自動起動・常駐化（推奨）

Ubuntu Server上でサーバー再起動時にも自動的に立ち上がるよう、systemd サービスとして常駐化する手順です。

### 1. サービスファイルの作成

`/etc/systemd/system/holo-wiki-scraper.service` を作成します。  
（※`<YOUR_USER>` はログインユーザー名、パスは実際のクローン先パスやpnpm/nodeのパスに合わせて置き換えてください）

```ini
[Unit]
Description=Holo Wiki Scraper API Service
After=network.target

[Service]
Type=simple
User=<YOUR_USER>
WorkingDirectory=/home/<YOUR_USER>/holo-wiki-scraper
Environment="PATH=/usr/local/bin:/usr/bin:/bin"
Environment="PORT=38520"
ExecStart=/usr/bin/pnpm start
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

### 2. サービスの有効化と起動

```bash
# systemd設定の再読み込み
sudo systemctl daemon-reload

# 自動起動を有効化して即時起動
sudo systemctl enable --now holo-wiki-scraper

# 稼働ステータスの確認
sudo systemctl status holo-wiki-scraper
```

### 3. ログの確認

```bash
# リアルタイムログ出力
journalctl -u holo-wiki-scraper -f
```

---

## API 仕様

### `GET /`
ヘルスチェック・案内メッセージを返します。

### `GET /api/events`
現在時刻以降のホロライブイベント情報をJSON形式で返します。

#### レスポンス例:
```json
{
  "events": [
    {
      "date": "2026-09-19T19:00:00+09:00",
      "title": "獅白ぼたん生誕祭2026 Stray & Stay",
      "youtubeUrl": "https://www.youtube.com/watch?v=...",
      "xUrl": "https://x.com/shishirobotan/status/...",
      "relatedMembers": ["獅白ぼたん"]
    }
  ]
}
```
