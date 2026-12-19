# Piano

Web Audio API で音を合成するブラウザピアノ。バックエンドなし・依存パッケージなしで、GitHub Pages に配置します。

## 機能

- 2オクターブ（25鍵）、オクターブ切替（1〜6）
- マルチタッチ、指を滑らせるグリッサンド
- PCキーボード演奏: `A W S E D F T G Y H U J K O L P ; '`、`Z` / `X` でオクターブ移動
- 音色: ピアノ / オルガン / サイン / スクエア / ノコギリ
- 音量、サステイン（`Space` を押している間）、音名表示の切替

## 開発

```sh
npm run dev    # http://localhost:8080 (src/ を配信)
npm run build  # dist/ に出力
```

## デプロイ

`main` に push すると GitHub Actions が `dist/` をビルドして Pages に公開します。
初回のみ、リポジトリの **Settings → Pages → Source** を **GitHub Actions** にしてください。
