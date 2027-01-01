# 飲酒ログ Google Apps Script (GAS) バックエンド

Googleドライブ上の JSON ファイル（`drink_log_v1.json`）を排他制御付きで読み書きする同期APIです。

## 構成ファイル

- `Code.gs`: API本体（`doGet`, `doPost`, `doOptions`）
- `appsscript.json`: GASマニフェスト（`Asia/Tokyo`, V8, Drive権限）

## セットアップ手順

1. [Google Apps Script](https://script.google.com/) で新しいプロジェクトを作成します。
2. 既存の `Code.gs` をこのディレクトリの `Code.gs` の内容で置き換えます。
3. エディタ左側の「プロジェクトの設定（歯車）」を開き、「`appsscript.json` マニフェスト ファイルをエディタで表示する」を有効にします。
4. エディタに表示された `appsscript.json` をこのディレクトリの `appsscript.json` の内容で置き換えます。

## スクリプトプロパティ設定

「プロジェクトの設定」→「スクリプト プロパティ」に以下を追加します。

| キー | 必須 | 説明 |
| --- | --- | --- |
| `API_TOKEN` | 必須 | 推測されにくい任意の英数字トークン（例: 32文字以上のランダム文字列） |
| `FOLDER_ID` | 任意 | 保存先GoogleドライブフォルダのID。未指定時はマイドライブ直下に作成されます |
| `MAX_BACKUPS` | 任意 | バックアップJSONの保持上限件数（既定: `30`、指定範囲 `1`〜`365`） |

※`LAST_DAILY_BACKUP_DATE` は日次バックアップ制御用にスクリプトが自動更新します。手動設定は不要です。

## ウェブアプリ公開手順

1. 右上の「デプロイ」→「新しいデプロイ」を選択します。
2. 種類の選択（歯車）から「ウェブアプリ」を選びます。
3. 以下のように設定して「デプロイ」を実行します。
   - **次のユーザーとして実行**: `自分`
   - **アクセスできるユーザー**: `全員`（`ANYONE_ANONYMOUS`）
4. 初回は権限の承認画面が表示されるため、ご自身のGoogleアカウントで Drive アクセスを承認します。
5. 発行されたウェブアプリURL（`https://script.google.com/macros/s/.../exec`）を控えます。

※URLと `API_TOKEN` はソースコードに書かず、アプリ側の「設定」画面から入力してください（`localStorage` に保存されます）。

## アプリ側の設定

1. 飲酒ログアプリを開き、下部タブの「設定」→「Googleドライブ同期（GAS）」へ進みます。
2. **GAS WebアプリURL** と **シークレットトークン**（`API_TOKEN` と同じ値）を入力して保存します。
3. 「接続テスト」ボタンで `pong` が返れば連携完了です。

## API仕様

レスポンスはすべて `ContentService` の JSON テキストで返却されます。HTTPステータスはGASの仕様上常に 200 で返るため、成否と相当ステータスコードはボディ内の `ok` / `status` で判定します。

### 接続確認
```
GET <WEBAPP_URL>?action=ping&token=<API_TOKEN>
```
レスポンス:
```json
{ "ok": true, "status": 200, "message": "pong", "serverTime": "2027-01-01T05:00:00.000Z" }
```

### 読み込み
```
GET <WEBAPP_URL>?action=load&token=<API_TOKEN>
```
レスポンス（未作成時は初期スキーマを返却）:
```json
{ "ok": true, "status": 200, "exists": true, "fileId": "...", "data": { ... } }
```

### 保存
```
POST <WEBAPP_URL>
Content-Type: text/plain;charset=utf-8

{
  "action": "save",
  "token": "<API_TOKEN>",
  "data": { ... },
  "backup": false,
  "force": false
}
```
- **排他制御**: `LockService.getScriptLock()`（タイムアウト 15秒、失敗時 `status: 423`）。
- **競合検証**: リモートの `updatedAt` が受信データより新しい場合は上書きせず `status: 409`, `code: "CONFLICT"`, `remoteUpdatedAt`, `remoteData` を返します。`force: true` の場合のみ強制上書きします。
- **バックアップ**: `backup: true` 指定時（`drink_log_backup_YYYY-MM-DD_HHmmss.json`）または1日初回保存時（`drink_log_backup_YYYY-MM-DD.json`）に旧内容を別名保存し、`MAX_BACKUPS` を超えた古いバックアップはゴミ箱へ移動します。

### CORS制約について
GAS Webアプリは `Access-Control-Allow-Headers` などのCORSヘッダを自由に変更できないため、ブラウザから `application/json` で POST するとプリフライト（`OPTIONS`）で失敗することがあります。そのためフロントエンド側では `Content-Type: text/plain;charset=utf-8`（単純リクエスト）で JSON 文字列を送信しています。

### 主なエラーコード（ボディ内 `status`）
- `400`: リクエスト不正・JSON不正・必須フィールド欠落
- `401`: `API_TOKEN` 不一致
- `409`: リモート側が新しいデータ（`CONFLICT`）
- `423`: 排他ロック取得タイムアウト（`LOCK_TIMEOUT`）
- `500`: `API_TOKEN` 未設定、または予期しないエラー

## 更新・再デプロイ時の注意点

`Code.gs` を編集しただけでは公開URLには反映されません。「デプロイ」→「デプロイを管理」→ 鉛筆アイコン → バージョンで「新バージョン」を選択して「デプロイ」してください（URLは変わりません）。
