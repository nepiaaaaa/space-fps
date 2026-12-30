# 宇宙FPS 試作版

低重力の宇宙ステーションで戦う、ブラウザで遊べるFPSです。1人用のウェーブ戦、CPUとの対戦、友達との対戦(最大8人)があります。

**遊ぶ: https://nepiaaaaa.github.io/space-fps/**

パソコンのChromeかEdge、キーボードとマウスが必要です。

## 友達対戦の通信

対戦の通信は、`server` フォルダの中継サーバー(Cloudflare Workers)を通ります。参加者どうしにIPアドレスは伝わりません。ゲームは名前と位置などを送りますが、中継サーバーのプログラムは内容もIPアドレスも保存しません。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/nepiaaaaa/space-fps/tree/main/server)

## 使っているもの

- [Three.js](https://threejs.org/)(MIT License)
- 書体: [Oxanium](https://fonts.google.com/specimen/Oxanium)、[WDXL Lubrifont JP N](https://fonts.google.com/specimen/WDXL+Lubrifont+JP+N)、[M PLUS 1](https://fonts.google.com/specimen/M+PLUS+1)(SIL Open Font License 1.1)
- 3Dモデル、背景、効果音は、このゲームのために作ったものです。

設定画面にあるゲーム名は、それぞれの会社の商標です。このゲームとは関係ありません。
