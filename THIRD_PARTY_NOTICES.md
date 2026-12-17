# 使わせてもらっているもの（第三者のライセンス）

このアプリには、次のオープンソースのコードをもとにした部分があります。

## affectUI

- 使っている場所: `src/components/agent/CodeBlock.tsx`（Code Block）、`src/components/agent/AgentOrbit.tsx`（Model Orbit）、`src/index.css` の `.ui-code` と `.ui-mor`
- 入手元: https://www.affectui.com （ui-app-resources-light.zip に収録されていた無料の部品）
- ライセンス: MIT

```
MIT License

Copyright (c) 2026 Florian Höller (adfects)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

npm の部品（react-markdown、remark-gfm、motion、lucide-react など）のライセンスは、それぞれの `node_modules/<名前>/LICENSE` にあります。

## 3D プレビューで同梱しているライブラリ

3D プレビュー（`src/lib/modelStage.ts`）は、次のライブラリをアプリに同梱して使っています。どれも改変していません。

| ライブラリ | 用途 | ライセンス | 著作権 |
|---|---|---|---|
| three.js 0.187.0（https://threejs.org） | 3D の表示と、各形式の読み込み（GLTFLoader・STLLoader・OBJLoader・MTLLoader・PLYLoader・3MFLoader・OrbitControls など） | MIT | Copyright © 2010-2026 three.js authors |
| meshoptimizer の decoder（three/examples/jsm/libs/meshopt_decoder.module.js） | 圧縮された glTF を開く | MIT | Copyright (C) 2016-2026, by Arseny Kapoulkine |
| Draco decoder（three/examples/jsm/libs/draco、https://github.com/google/draco） | Draco で圧縮された glTF を開く | Apache License 2.0 | Copyright Google LLC |
| Basis Universal transcoder（three/examples/jsm/libs/basis、https://github.com/BinomialLLC/basis_universal） | KTX2 の画像を開く | Apache License 2.0 | Copyright Binomial LLC |

MIT ライセンスの本文は、上の affectUI の項と同じです。Apache License 2.0 の本文は https://www.apache.org/licenses/LICENSE-2.0 にあります。

## 数式の表示で同梱しているライブラリ

| ライブラリ | 用途 | ライセンス | 著作権 |
|---|---|---|---|
| KaTeX 0.19.1（https://katex.org） | 数式（LaTeX）の表示と、その文字（フォント） | MIT | Copyright (c) 2013-2020 Khan Academy and other contributors |
| remark-math 6 / rehype-katex 7（https://github.com/remarkjs/remark-math） | Markdown の中の数式を見つけて KaTeX に渡す | MIT | Copyright (c) Junyoung Choi, Titus Wormer and contributors |

## LobeHub Icons（プロバイダーのアイコン）

- 使っている場所: `src/assets/providers/*.svg`（「プロバイダーを追加」の一覧、接続済みプロバイダ、入力欄のメニュー、チームの席に出るアイコン）
- 入手元: npm の `@lobehub/icons-static-svg@1.107.0`（https://github.com/lobehub/lobe-icons ）。SVG をそのまま写しています（ファイル名だけ変えています）
- ライセンス: MIT
- 各ロゴは、それぞれの会社の商標です。どのサービスにつなぐかを見分けるためだけに使っています

```
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Liquid Glass UI（ガラスの部品）

- 使っている場所: `src/components/liquid-glass/`（そのまま写したもの。手を加えていません）。アプリから使っているのは、入力欄の AI・モデル・Effort の選択（GlassPopup。`src/components/agent/GlassPicker.tsx` から使う）、設定のスイッチ・タブ・ボタン、チームの編成画面のスイッチとボタン、許可カードのボタンとチェック、右上のお知らせ
- 入手元: https://github.com/bilalgursen/liquid-glass （コミット eb79ea775ff7f099145a2731c4468dc756337fbf、2026年12月16日）。説明は https://liquidglass.onemorethink.dev
- ライセンス: MIT
- 中のファイルの一部は、ほかのオープンソースの作品をもとにしていて、その著作権表示とライセンス（MIT）はファイルの中にそのまま残しています（例: `glass-wave-model.ts`・`glass-wave-renderer.ts` の Jakub Antalik による Distortion Waves）
- 動きのもとにしている UI SDK（`@ui-sdk/core`・`@ui-sdk/react`、0.1.0-beta.13 に固定）は npm から入れています。こちらのライセンスは下の「UI SDK」にあります

```
MIT License

Copyright (c) 2026 Bilal Abdullah Gürşen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## UI SDK（メニュー・スイッチなどの動き）

- 使っている場所: npm の `@ui-sdk/core`・`@ui-sdk/react`（0.1.0-beta.13 に固定）。Liquid Glass UI の部品と、入力欄のセレクト（`GlassPicker.tsx`）の開け閉め・キーボード操作に使います。手は加えていません
- ライセンス: Apache License 2.0（全文は `node_modules/@ui-sdk/react/LICENSE` と https://www.apache.org/licenses/LICENSE-2.0 ）
- Copyright 2026 Vercel, Inc.
