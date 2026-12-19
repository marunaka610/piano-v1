# Piano

Web Audio API で音を合成するブラウザピアノ。バックエンドなし・依存パッケージなしで、GitHub Pages に配置します。

## 機能

- 2オクターブ（25鍵）、オクターブ切替（1〜6）
- マルチタッチ、指を滑らせるグリッサンド
- PCキーボード演奏: `A W S E D F T G Y H U J K O L P ; '`、`Z` / `X` でオクターブ移動
- 音色: ピアノ / オルガン / サイン / スクエア / ノコギリ
- チューニング: 基準音 A4 = 442Hz（422〜462Hz、1Hz刻み）
- 音律: 平均律 / 純正律（5リミット）/ ピタゴラス音律。純正律・ピタゴラスは主音を選択可（A4は常に基準音どおり）
- 弾いた音の周波数と平均律からのずれ（セント）を表示
- 音量、サステイン（`Space` を押している間）、音名表示の切替

## 開発

```sh
npm run dev    # http://localhost:8080 (src/ を配信)
npm run build  # dist/ に出力
```

## デプロイ

`main` に push すると GitHub Actions が `dist/` をビルドして Pages に公開します。
初回のみ、リポジトリの **Settings → Pages → Source** を **GitHub Actions** にしてください。
