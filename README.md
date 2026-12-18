# takesatoTextbookDigital（デジタルテキスト）

日本語教材（ひらがな・カタカナ・会話・漢字・読み物 全14冊）のデジタルテキストです。
Web版（Cloud Run / Nginx）に加え、**Capacitor** による **iOS / Android ネイティブアプリ** に対応しています。

## アプリの特徴

- **教材データの完全同梱（オフライン対応）**: `site/` 配下の教材データ・画像・HTML/JS（約5.7MB）をアプリ内にすべて同梱しているため、オフラインでもすべてのページ・なぞり書き練習が利用できます。
- **ハイブリッド読み上げ機能（オンライン優先＋オフラインネイティブTTS）**:
  - **オンライン時**: Web版と同等のオンライン日本語TTS音声を再生し、再生済み音声をセッション内キャッシュします。
  - **オフライン時 / 通信失敗時**: アプリ内蔵のネイティブ音声合成エンジン（iOS: `AVSpeechSynthesizer` マナーモード対応 / Android: `android.speech.tts.TextToSpeech`）に自動フォールバックします。
- **Android 戻るボタン対応・バックグラウンド時の自動読み上げ停止**。

## セットアップとビルド

初回または `site/` を更新したときは、以下のコマンドで Web 資産を iOS / Android プロジェクトへ同期します。

```bash
npm install
npm run cap:sync
```

### iOS アプリを開く（Xcode）

iOS プロジェクトは Swift Package Manager (SPM) 構成（CocoaPods 不要）です。

```bash
npm run cap:open:ios
```

Xcode で `ios/App/App.xcodeproj` が開きます。Signing & Capabilities で開発チームを設定し、実機またはシミュレータでビルド・実行してください。
（※ Capacitor 7 / SPM のビルドには Xcode 15 以降を推奨します）

### Android アプリを開く（Android Studio）

```bash
npm run cap:open:android
```

Android Studio で `android/` を開き、Gradle Sync 完了後にエミュレータまたは実機で実行してください。

## オンラインTTSサーバーの切り替え（任意）

デフォルトでは、ネイティブアプリはオンライン時に直接 Google Translate TTS エンドポイントから音声を取得します。
自前の Cloud Run（`/api/tts` プロキシ）を経由させたい場合は、[site/capacitor-bridge.js](site/capacitor-bridge.js) の `window.TTS_API_BASE_URL` にデプロイ先 URL を設定し、`npm run cap:sync` を実行してください。
