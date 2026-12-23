# Macエージェントアプリ（試作）

Macで動く「AIエージェント」アプリの画面の試作です。React + Tailwind + Motion（アニメーション、MIT）で作り、Tauri で Mac アプリにできるようにしてあります。
見た目と動きは Apple の ChatGPT アプリのような、落ち着いた Mac らしい形を目指しています。
この Mac に入っている **Claude Code**・**Codex**・**Gemini CLI**・**Copilot CLI**・**Kiro** を、そのまま動かせます（API キーはいりません）。OpenAI・Anthropic・Gemini・DeepSeek などの **API** や、自分で用意した **カスタム API** も、設定の「プロバイダーを追加」でキーを登録すると会話に使えます。

## 画面

この Mac の Claude Code・Codex・Antigravity などに作業を任せられます。ファイルを書き換える前やコマンドを動かす前には、何が起きるかを見せて許可を聞きます。

![許可のカード：変更点を見てから許可する](docs/images/approval.png)

テストの結果と、何を変えたかの表が残ります。

![作業の結果：コマンドの出力と変更のまとめ](docs/images/work.png)

モデルと思考量（Effort）は、入力欄の 1 つのチップで選べます。

![モデルと思考量のメーター](docs/images/model-effort.png)

Antigravity は Google アカウントを複数登録して切り替えられます。アカウントの横に Google AI のプランが出ます。

![設定：プロバイダーと Antigravity のアカウント](docs/images/accounts.png)

Claude Code・Codex・Antigravity のプランの残りの量を、ドーナツのグラフで確かめられます。

![設定：使用量](docs/images/usage.png)

（画面の写真は、作りもののデータで撮ったものです）

## できること

- 入力欄の「＋」の横のメニューで、つないだ AI（Claude Code・Codex・Gemini CLI・Copilot CLI・Kiro・Devin・各社の API・カスタム API）を切り替えます（選んだものは次回も残ります）。エージェントは、その横でモデルと考える深さ、AI に任せる範囲も選べます。API は使うモデルを選べます
- 設定の「プロバイダーを追加」から、AI をつなぎます（「プロバイダーをつなぐ」を参照）
- 入力欄のメニューで「チーム」を選ぶと、司令塔の AI が依頼を分けてサブエージェントに任せ、報告をまとめて答えます（「チーム（司令塔とサブエージェント）」を参照）
- 入力欄の「＋」で、フォルダやファイルを依頼に添えられます。Finder から落としても添えられます
- 左のタブに会話の一覧（検索・新規 ⌘N・削除）。フォルダごとに会話をまとめる「プロジェクト」も作れます。会話はアプリ内に保存されます。消した会話は、出てくるお知らせの「元に戻す」で戻せます
- 左のタブの幅は、タブと会話の間をドラッグして変えられます。会話の欄の幅も、設定の「レイアウト」で変えられます
- 送ると「考え中 → 計画 → ツール実行 → 許可の確認 → 答えが流れる」の順に動きます
- 答えは Markdown として表示します（見出し・番号付きリスト・表・チェックリスト・コード・リンク・数式）。数式は LaTeX（`$…$`・`$$…$$`・`\(…\)`・`\[…\]`）を KaTeX で描きます。お金の「$5」などは数式にしません。コードには色分けとコピーボタンが付きます。リンクはアプリの中ではなく、Mac の既定のブラウザで開きます。画像は勝手に読み込まず、押すとブラウザで開くリンクにしています
- 続けて行った「読む・探す・ページを開く」ツールは「1回検索し、ファイルを3つ読みました」のように1行にまとまり、押すと1つずつ見られます。ファイルの書き換えは変更点（足した行・消した行）、コマンドは結果をターミナル風に表示します
- 許可カードには、実際に起きること（コマンド・変更点・送るメールの中身）が出ます。⌘⏎ で許可、esc でやめる。「次からは同じ操作を確認しない」も選べます
- 入力欄の「＋」の横にモデル選択とコンテキストメーターがあります。メーターは、AI が一度に覚えていられる量のうち、この会話でどれだけ使ったかの目安です（7割で黄色、9割で赤）。押すと内訳が出ます
- 送信中は ■ で止められます。日本語入力の変換中に Enter を押しても送信されません
- ボタンにマウスを乗せると、名前とショートカットが出ます。準備中の機能やエラーは右上のお知らせで知らせます
- AI が作った 3D モデル（glb・gltf・stl・obj・ply・3mf）と PDF は、右のプレビューで見られます。3D モデルはメッシュの線や部品ごとの一覧も見られます（「プレビュー」を参照）
- 答えや会話を PDF で保存できます（「PDF で保存」を参照）
- 最初の画面には、つないだプロバイダーのアイコンが輪の上に並ぶイラストが出ます（つないだものだけ。設定で足したり外したりすると、すぐに変わります）。横にドラッグすると回ります（高さが足りない画面では出しません）

## Claude Code と Codex を使う

必要なもの: Node.js 22 以上（`npx` が使えること）と、ログイン済みの Claude Code（`claude`）・Codex（`codex`）。

- **つなぎ方:** AI エージェント共通の通信の決まり ACP（Agent Client Protocol）の公式の変換ツール（`@agentclientprotocol/claude-agent-acp@0.118.0`、`@agentclientprotocol/codex-acp@2.16.0`）を `npx` で動かします。版は固定しています（`src-tauri/src/agents.rs` の `AGENTS`）。初めて使うときは変換ツールのダウンロードで少し待ちます。
- **アカウントと料金:** ターミナルでログインしているアカウント（Claude は claude.ai、Codex は ChatGPT）で動き、使った分はそれぞれのプランの利用枠から引かれます。
- **作業フォルダ:** AI はこのフォルダの中で読み書きし、コマンドを実行します。最初は `~/Documents/Agent` です。設定の「AI の作業」で変えられます。プロジェクトの会話では、そのプロジェクトのフォルダを使います。
- **モデルと考える深さ:** 入力欄の 1 つのチップ（「標準のモデル · default」のように、モデルと思考量を並べて出す）で選びます。ChatGPT のように、押すと出る板の上にいまのモデル、その下に思考量（Effort。low・medium・high・xhigh・max など、AI と同じ英語の名前で出します）のメーターが並びます。メーターは目盛りを押すか、つまみを横にドラッグして選びます（←→ キーでも動きます）。「default に戻す」で AI の設定のままに戻ります。モデルの行を押すと、同じ板の中がモデルの一覧に替わり、選ぶと元に戻ります（esc か「‹」でも戻ります）。思考量のない AI では、押すとすぐモデルの一覧が出ます（`ModelEffortPicker.tsx`。UI SDK の Popover）。選択肢は AI に聞いて出します（ACP の `session/options`。初めて開いたときに AI を起動して聞き、覚えておきます）。送るときに `session/set_config_option` で AI に伝えます。「標準のモデル」は、ターミナルの Claude Code・Codex の設定のままです。
- **任せる範囲:** 入力欄の盾のボタンか、設定で選べます。次に送ったときから変わります。
  - 計画だけ: Claude は Plan、Codex は Read-only ＋計画モード。ファイルは変えずに計画を立てます
  - 毎回確認（最初の設定）: Claude は Manual、Codex は Read-only。ファイルの書き換えやコマンドの前に、毎回許可カードが出ます
  - 編集は任せる: Claude は Accept edits、Codex は Workspace access
  - おまかせ: Claude は Auto、Codex は Auto review。AI が危ないと判断したときだけ確認します
  - すべて許可: Claude は Bypass permissions、Codex は Full access。確認せずに何でも実行するので、信頼できる作業だけに使ってください
- **添付:** 添えたフォルダやファイルは、場所のリンク（ACP の `resource_link`）と依頼の文の両方で AI に渡します。AI は自分でその中を読みます。作業フォルダの外のものを読むときは、許可カードが出ることがあります。
- **画面での見え方:** 考えた中身、ツール（読み込みのまとめ・変更点・コマンドの結果）、許可カード、答えを見せます。コンテキストメーターは AI から届いた実際の値です。
- **止める:** ■ を押すと AI に取り消しを伝えます。アプリを閉じると、動いていた AI も止まります。
- **会話の続き:** 同じ会話の中では、AI が前のやりとりを覚えています。アプリを開き直したあとに古い会話で続けるときは、これまでのやりとりを最初の依頼に添えて渡します。
- **うまく動かないとき:** 「ログインしていません」と出たら、Claude Code はターミナルで `claude` を開いて `/login`、Codex は `codex login` を実行してください。

## プロバイダーをつなぐ

設定（⌘,）の「接続済みプロバイダ」には、つなぎ終わったものだけが並びます。新しくつなぐときは「プロバイダーを追加」を押します（入力欄の AI のメニューと、チームの編成画面からも開けます）。

- **選べるもの:** 一覧は上から次の順です。名前で絞り込めます。各行の左の「接続」を押すとつなぎます。
  - **この Mac のエージェント**（ファイルの読み書き・コマンドができる）: Claude Code、Codex、Gemini CLI（`gemini --acp`）、GitHub Copilot CLI（`copilot --acp --stdio`）、Kiro CLI（`kiro-cli acp`）。ターミナルで入れてログインしておきます。「接続」を押すと実際に起動してセッションを作れるかを確かめ、だめならその場で入れ方・ログインの仕方を出します。
  - **クラウドのエージェント**: Devin（試作。個人用アクセストークン `cog_…` を貼ります。`wss://api.devin.ai/acp/live` に ACP でつなぎます）。
  - **API**（会話だけ）: OpenAI、Anthropic（Claude API）、Google Gemini、DeepSeek、xAI（Grok）、Mistral、Groq、OpenRouter、Together AI、Perplexity、Moonshot（Kimi）、Qwen、Z.ai（GLM）。「接続」を押すとキーの欄が開くので、「キーを作る」で開くサイトで作ったキーを貼ります。保存の前に、そのキーでモデルの一覧を聞いて確かめます（料金はかかりません）。
  - **この Mac で動くモデル**（キーはいらない）: Ollama（`http://localhost:11434`）、LM Studio（`http://localhost:1234`）。
  - **カスタム API**（一覧のいちばん下）: 形式（OpenAI 互換の `/chat/completions` か、Anthropic 互換の `/messages`）、名前、エンドポイント（例: `https://example.com/v1`）、キー（いらなければ空）、モデル名（一覧を返さない API のとき）を入れます。エンドポイントは `https://` か、この Mac の中（`http://localhost`・`127.0.0.1`）だけ受け付けます。vLLM・LiteLLM などの互換サーバーがこれでつながります（OpenAI 互換はキーを `Authorization: Bearer`、Anthropic 互換は `x-api-key` で送ります。Azure OpenAI のように別の決まりで送るものはつながりません）。
- **キーのしまい方:** キーは Mac のキーチェーン（サービス `com.example.macagent`、アカウント `api:<プロバイダの id>`）に入れます。使うのは Rust 側（`src-tauri/src/api.rs`）だけで、画面側（JavaScript）へは戻しません。画面に出すのは末尾の4文字だけです。決まったプロバイダの送り先は Rust 側に固定しています。カスタム API の送り先はキーと一緒にキーチェーンに入れ、あとから送り先だけを変えることはできません（変えるときは外してつなぎ直します）。
- **モデル:** API のプロバイダは、接続済みプロバイダの行・入力欄のチップ・チームの席で、使うモデルを選べます（一覧は ↻ で聞き直せます）。
- **外す:** 接続済みプロバイダの行の「外す」で、キーもキーチェーンから消します。前の版で登録した DeepSeek のキーは、そのまま DeepSeek の接続として引き継ぎます。
- **API でできること:** 会話だけです。ファイルの読み書きやコマンドの実行はしません。添えたフォルダやファイルはアプリが中身を読んで、文章として一緒に送ります（`src-tauri/src/attach.rs`。ホームフォルダか一時フォルダの中の文字のファイルだけ、1 ファイル 64 KB・全部で 400 KB まで。`.env`・鍵・隠しファイル・`node_modules` などは読みません）。送った分も料金に入ります。
- **考えた中身:** DeepSeek・Qwen・OpenRouter などが返す考えた中身（`reasoning_content`・`reasoning`）と、Anthropic の thinking は「◯秒 考えました」で見られます。DeepSeek はモデルと同じチップの思考量のメーターで、off・low・high（標準）・max から選べます。
- **料金:** それぞれのサービスの残高・利用枠から引かれます。
- **キーチェーンの確認:** アプリを作り直したあと、最初に送るときに、Mac が「キーチェーンの情報を使おうとしています」と聞くことがあります。「常に許可」を選んでください。
- **アイコン:** カスタム API 以外は、各サービスのロゴ（LobeHub Icons、MIT）を `src/assets/providers/` に入れて出しています（THIRD_PARTY_NOTICES.md）。

## Antigravity（複数のアカウント）

- **入れ方:** ターミナルで `curl -fsSL https://antigravity.google/cli/install.sh | bash` を実行して `agy`（Antigravity CLI）を入れ、「プロバイダーを追加」で Antigravity をつなぎます。このアプリは `agy acp`（Google 公式の ACP サーバー）で動かします。Antigravity のアプリでサインイン済みなら、そのアカウントでそのまま動きます。
- **アカウントの登録:** 設定の「プロバイダー」のタブの Antigravity に、アカウントの一覧が出ます。いまサインインしているアカウントは「登録」で登録します。「アカウントを追加」を押すと、ブラウザで Google のサインインの画面が開くので、追加したいアカウントでサインインします。サインインのあとに出るコードを、アプリに出る画面に貼り付けると登録されます（`agy login --no-browser` を使います。agy acp の `authenticate` で開く agy の画面は、ブラウザで真っ黒になることがあったため使っていません）。追加の前に、いまのアカウントは自動で登録されます。新しいサインインが成功するまで、いまのサインインは消しません（やめても、そのまま）。
- **プラン:** アカウントの横に、Google AI のプラン（Pro・Plus・Ultra など）の札を出します。agy にはプランを出すコマンドがないので、`agy acp` の `authenticate` の返事（`_meta.antigravity.tier`）から読みます（`agy_plan`）。サインインしていないときに `authenticate` を呼ぶとサインインの画面が開くので、先に `agy login --status` で確かめ、個人の Google アカウントのときだけ聞きます。いま使っているアカウントの分しか読めないので、ほかのアカウントのプランは、切り替えたときに出ます。このアプリを開いてから、アカウントごとに 1 回だけ確かめます（agy を 2〜3 秒起動します）。
- **切り替え:** 設定の「切り替える」か、入力欄のアカウントのチップで選びます。次に送ったときから、そのアカウントで動きます。入力欄の下とサイドバーにも、どのアカウントで動くかが出ます。
- **しくみと注意:** Mac の Antigravity は、サインインをキーチェーンに 1 つだけ置き、Antigravity のアプリと agy がそれを一緒に使います（サービス `gemini`、アカウント `antigravity-unified`）。そこで、アカウントごとのサインインの写しをこのアプリのキーチェーン（`com.example.macagent` / `agy-account:<id>`）にしまい、切り替えるときに写しを戻します（`src-tauri/src/agy.rs`）。そのため、切り替えると **Antigravity のアプリと agy も同じアカウントになり**、同時に 2 つのアカウントでは動かせません。写しは画面側へ渡さず、画面にはメールアドレスだけを出します。Antigravity の置き場所は、agy と同じく `/usr/bin/security` で読み書きします（許可の画面が出ないように）。
- **任せる範囲:** 計画だけ＝Plan、毎回確認＝Default、編集は任せる＝Accept edits、おまかせ＝Auto。「すべて許可」は Auto にして、それでも確認してきた操作はこのアプリが代わりに許可します。
- **Gemini CLI について:** 個人の Google アカウントでは、Gemini CLI にサインインできなくなりました（Google が Antigravity に移しました）。個人のアカウントでは Antigravity を使ってください。

## チーム（司令塔とサブエージェント）

いくつかの AI をまとめて 1 つのチームとして動かせます。司令塔を 1 つ、サブエージェントを最大 6 つ置けます。

- **編成:** 設定（⌘,）の「チーム」の「編成する…」か、チームを選んでいるときの入力欄のチップ（司令塔の印と「サブ ◯」）で開きます。上に司令塔の欄、その下にサブエージェントの欄、いちばん下につながっている AI の一覧が並びます。一覧から上の欄へドラッグして置きます（一覧の 👑 と ＋ のボタンでも置けます）。
  - 一覧の AI は何度でも置けます。**司令塔とサブに同じ AI を置いても、サブに同じ AI を何人置いても動きます**（「Claude Code 2」のように番号が付きます）。席ごとに別の会話（セッション）として動くので、お互いのやりとりは混ざりません。
  - サブを司令塔の欄へドラッグすると入れ替わります（サブのカードの 👑 でも同じ）。席のカードを一覧へドラッグするか、ごみ箱のボタンで外せます。
  - サブには「役割」（例: テストを書く係）を書けます。司令塔が分担を決めるときに読みます。
  - 「サブエージェントを同時に動かす」をオフにすると、1 人ずつ順番に作業します（同じフォルダのファイルを触る作業が重ならないので安全です）。同じサブに任せた作業は、オンでも順番に行います。
  - 一覧には、つないだプロバイダーだけが出ます（いちばん後ろの「プロバイダーを追加」からつなげます）。API の席は、席ごとにモデルを選べます。外したプロバイダーが席に残っていると、その席は休みます。
- **動き方:**
  1. **計画:** 司令塔に、サブの一覧（名前・できること・役割）と依頼を渡し、だれに何を任せるかを JSON で出してもらいます。簡単な依頼なら、分けずに司令塔がそのまま答えます。
  2. **分担:** サブが 1 人ずつ作業カードの中で作業します。カードには、任された作業・考えた中身・ツール・許可カード・答えが出ます。作業中は開き、終わると閉じて答えの 1 行目だけ見せます。許可を待っているカードは必ず開きます。
  3. **まとめ:** 司令塔がサブの報告を読んで、最終的な答えを書きます。失敗したサブがあれば、そのことも伝えます。
- **ファイルの作業:** Claude Code と Codex のサブは、ふだんと同じ作業フォルダ（プロジェクトの会話ならそのフォルダ）で、同じ「任せる範囲」で動きます。Gemini CLI・Copilot CLI・Kiro も同じです。API は会話だけなので、司令塔にはファイルの作業を任せないよう伝えています。
- **料金:** 1 回の依頼で、司令塔に 2 回（計画とまとめ）、サブに任せた作業の数だけ頼みます。それぞれの AI の利用枠・残高から引かれます。
- **止める:** ■ で、動いているすべての AI を止めます。
- **仕組み:** `src/lib/team.ts`（計画・分担・まとめ）、`src/components/agent/TeamEditor.tsx`（編成の画面）、`src/components/agent/PartList.tsx`（作業カード）。編成は設定と一緒に `localStorage` の `mac-agent-app:prefs` の `team` に保存します。Claude Code・Codex のセッションは「会話の id#席の id」ごとに分けています（`src/lib/acpProvider.ts` の `sessions`）。

## プロジェクト

- 左のタブの「プロジェクト」の「＋」でフォルダを選ぶと、そのフォルダのプロジェクトができます。プロジェクトの中で始めた会話では、Claude Code と Codex はそのフォルダで作業します。
- プロジェクトの行の「…」から、新しい会話・名前を変える・Finder で表示・一覧から外す ができます。一覧から外しても、フォルダとファイルは消しません。中の会話は「チャット」に移ります。
- 会話の行の「…」から、ほかのプロジェクトへ移す・プロジェクトから外す・PDF で保存・削除 ができます。
- プロジェクトは `localStorage` の `mac-agent-app:projects` に保存します（`src/lib/projects.ts`）。

## PDF で保存

- 答えの下の ⤓ ボタンで、その答え（と直前の質問）を PDF にします。会話の行の「…」の「PDF で保存…」で、会話全部を PDF にします。
- 保存先を選ぶと、A4 の PDF を作ります。数式・表・コードもそのまま入り、長いときはページが分かれます。
- 仕組み: 画面の裏に PDF 用の見た目（`src/components/agent/PrintView.tsx`、`src/index.css` の `@media print`）を用意し、Mac の印刷の仕組み（NSPrintOperation）で、印刷の画面を出さずにファイルに保存します（`src-tauri/src/pdf.rs`）。

## プレビュー（3D モデルと PDF）

- **開き方:** AI が 3D モデルや PDF のファイルを作ったり、答えの中でファイル名を出したりすると、答えの下にカードが出ます。押すと右にプレビューが開きます。答えの中の `house.obj` のようなファイル名も押せます。Finder から 3D モデルのファイルをウィンドウに落としても開けます（ほかのファイルを落とすと、依頼に添えます）。
- **自動で開く:** 答えが終わったときに新しいファイルがあれば、プレビューが空いているときだけ自動で開きます。
- **見方:** ドラッグで回す、スクロール（2本指）で拡大、右ドラッグで移動。下のボタンで、視点を戻す・自動で回す・表示（面／面＋線／線）・メッシュの一覧・上下の向きの入れ替え・アニメーションの再生と停止・Finder で表示ができます。三角形・頂点・メッシュの数と大きさ（ファイルの単位のまま）も出ます。
- **メッシュ:** 「面＋線」で、面の上にメッシュ（三角形の線）を重ねます。アニメーションにもついていきます。「メッシュの一覧」では部品ごとの名前と三角形の数が出て、目のボタンで隠す・見せる、指すと枠で示す、名前を押すとその部品に寄る ができます。
- **PDF:** Mac の WebKit の表示機能でそのまま見せます。
- **形式:** GLB / glTF（Draco・meshopt・KTX2 の圧縮、アニメーションにも対応）、STL、OBJ（.mtl の色と画像も読む）、PLY（面がないものは点群として表示）、3MF。STL と 3MF は Z が上の向きで作られることが多いので、立たせて表示します。
- **幅:** 広いウィンドウでは会話の横に並び、左のふちをドラッグすると幅を変えられます（ダブルクリックで元の幅）。狭いウィンドウでは右から重なって出ます。
- **読めるファイル:** Rust 側（`src-tauri/src/preview.rs`）が `agent-preview://` で画面に渡します。開けるのはホームフォルダか一時フォルダの中の 3D モデルと PDF だけです。付属ファイル（.bin・.mtl・画像）は、開いたモデルと同じフォルダかその下にあるものだけを渡します。ほかの種類のファイルは渡しません。
- **表示の仕組み:** three.js（MIT）で描きます。three.js はプレビューを初めて開いたときに読み込むので、起動は遅くなりません。動かしていないときは描き直さないので、電池をあまり使いません。

## 動き（アニメーション）

- 最初は画面の真ん中に入力欄があり、送ると下へすべるように移動します
- あいさつの文字が1文字ずつぼかしから浮かび上がります
- 答えは文字がふわっと出てきて、最後に黒い点が呼吸するように動きます
- 計画のチェックマークは線を描くように付き、全部終わると1行にたたまれます
- 許可カードはふちがゆっくり光り、答えると小さくたたまれます
- サイドバー（⌘\）、モデル選択メニュー、ツールの詳細はバネのように開閉します
- Mac の「視差効果を減らす」がオンのときは動きを止めます
- Tauri では、サイドバーに Mac 本物のすりガラス（vibrancy）が出ます

## 見た目（Liquid Glass 風）

- サイドバー・入力欄・ボタン・カードは、後ろが透けてぼける「ガラス」にしてあります（`src/index.css` の `.glass` `.glass-strong` `.glass-side`）
- ガラスのふちには細い光の線、上の方には光の反射（`.sheen`）が乗ります
- サイドバーはウィンドウのふちから少し浮いた、角の丸いパネルです
- 色は Apple のシステムカラー（青 #007AFF など）。自分のメッセージと送信ボタンは青です
- スイッチ・タブ・いくつかのボタン・チェック・お知らせは、[Liquid Glass UI](https://liquidglass.onemorethink.dev)（MIT）の部品です。WebGL2 で後ろの画面を本当に曲げて映し、押すとふくらみ、タブの選んだところはガラスのレンズが動きます。お知らせは、届くときに画面が少しそちらへ寄ります
  - ガラスの動きは、アプリ全体で部品の「quick」の速さにしています（メニューは約 250ms で開き 200ms で閉じる。動きの形は同じで速さだけ。`src/main.tsx` の `setGlassTempo`）。入力欄のメニューは、見出し・区切り線・注意書きも、選ぶ行と同じく上から順に出ます
  - 部品は `src/components/liquid-glass/` にそのまま写してあり、手を加えません（見た目の数値がそろっていることが前提の部品なので）。色や大きさは、部品の props と `className` で変えます。新しい版にするときは、元のリポジトリのそのフォルダを丸ごと写し直し、`@ui-sdk/core`・`@ui-sdk/react` を同じ版にそろえます
  - アプリの外観（自動・ライト・ダーク）は `<html data-theme>` に書き、部品はそれを見てガラスの色を決めます（`src/lib/themes.ts`）。スイッチとチェックの色はアクセントカラーです（`src/lib/glass.ts`）
  - WebGL2 が使えないときや動きを減らす設定のときは、部品が自分でふつうの見た目に切り替わります
- 大きな画面のブラウザでは、Mac のデスクトップに浮かぶウィンドウとして表示します（信号機ボタンは見た目だけ）。Mac アプリにすると本物のウィンドウになります

- それ以外 … Web検索とメモ保存の流れになります


## 設定

右上の歯車ボタン、サイドバーの一番下の名前の行、または ⌘, で設定を開けます。変えた設定はすぐに保存され、次に開いたときも残ります。

設定は左のタブで分けています（「プロバイダー」「AI の作業」「使用量」「表示」「入力とプロフィール」）。↑↓ キーでもタブを移れます。閉じて開き直すと、前に見ていたタブが出ます。ウィンドウが狭いときは、タブが上に横並びになります。

- **使用量:** つないだ AI のプランの残りの量を、ドーナツのグラフで出します。外側の輪が 5 時間の枠、内側の輪が 1 週間の枠で、真ん中は少ないほうの残りです。リセットまでの時間も出ます。残りが 25% を切ると黄色、10% を切ると赤になります。
  - Claude Code・Codex：ACP の `quota/status` で聞きます（1 つの円）。Claude Code は会話を始めるまで量を読まないので、空のときは会話（セッション）を始めてから聞き直します。何も送らないので、利用枠は使いません。返事のたびに届く `quota/status_update` で、表示も入れ替わります。Codex はクレジットの残りも出します。
  - Antigravity：`agy usage --json` で聞きます。Gemini のモデルと、Claude と GPT のモデルで枠が分かれているので、円を 2 つ出します。いま使っているアカウントの量です。
  - API キーで使うもの（DeepSeek など）は、使った分だけ払うので「量を出せないプロバイダ」に理由と一緒に並べます。
  - 開いたときに読み、1 分以内に読んだものはそのまま使います。「すべて読み直す」か、カードの読み直すボタンで読み直します（`src/lib/usage.ts`、`src/components/agent/UsagePanel.tsx`）。

- **表示の大きさ:** 文字やボタンなど、画面全体の大きさを 85%・100%・115%・130%・150% から選べます。⌘＋ / ⌘− で一段ずつ、⌘0 で標準に戻ります。Mac アプリでは Safari の拡大と同じ仕組み（`src-tauri/src/lib.rs` の `set_ui_scale`）で拡大し、起動したときも前回の大きさで開きます。左上の信号機ボタンは大きくならないので、上の列の位置は `src/index.css` の `--head-h` などで合わせています。
- **レイアウト:** 「カスタマイズ…」を押すと、設定が閉じて下に調整の板が出ます。後ろの画面がそのままプレビューで、会話の欄と左のタブが点線で囲まれ、幅が書かれます（空の会話のときは見本の会話を出します）。会話の欄は 560〜1200px、左のタブは 220〜420px。左のタブは、ふだんもタブと会話の間をドラッグして変えられます（ダブルクリックで標準の 268px、矢印キーでも動きます）。
- **外観:** 自動（Mac の設定に合わせる）、ライト、ダーク。
- **アクセントカラー:** ブルー、パープル、ピンク、レッド、オレンジ、イエロー、グリーン、グラファイトの 8 色。macOS のアクセントカラーと同じ並びです。ボタン、吹き出し、壁紙、最初の画面の光がまとめて変わります。
- **入力:** 「⌘ + Enter で送る」をオンにすると、Enter は改行になります（長い文章を書くとき向け）。
- **プロフィール:** サイドバーの一番下に出る名前を変えられます。
- **接続済みプロバイダ:** つないだ AI の一覧と、モデルの選択・外す。「プロバイダーを追加」で新しくつなぎます（「プロバイダーをつなぐ」を参照）。

色を足すときは `src/lib/themes.ts` の `THEMES` に 1 行足します。大きさの段階は `src/lib/settings.ts` の `SCALES` で変えられます（Rust 側で受け付けるのは 80%〜160%）。

## 部品の一覧（src/components/agent/）

ほとんどは自分で書いた部品です。`CodeBlock.tsx` と `AgentOrbit.tsx` は affectUI の無料部品（Code Block、Model Orbit。MIT）をもとに、このアプリの色と日本語に合わせています（著作権表示は `THIRD_PARTY_NOTICES.md`）。外部の有料部品は使っていません。

| ファイル | 役割 |
|---|---|
| ChatComposer.tsx | 入力欄・送信・停止。下の列に＋・モデル選択・コンテキストメーター |
| GlassPicker.tsx | 入力欄のチップから開くガラスのセレクト（AI・モデル・Effort の選択で共通に使う。Liquid Glass の GlassSelect と同じ作りをチップの大きさにしたもの）。アイコンだけのチップと、入力欄が狭くて名前を隠したチップは、まん丸の 36px にする（`index.css` の `.chip[data-round]`・`.chip[data-compact]`）。とても狭いときは、ボタンを縮めずに 2 行に折り返す |
| ModelPicker.tsx | AI の選択（入力欄のチップ） |
| ContextMeter.tsx | コンテキストメーター（使った量の輪と内訳） |
| ThinkingLoader.tsx | 考え中の表示 |
| AgentPlan.tsx | 計画のチェックリスト |
| ToolCallCard.tsx | ツール実行のカード（変更点・コマンドの結果も出す） |
| ToolGroup.tsx | 続けて行ったツールを1行にまとめる |
| DiffView.tsx | ファイルの変更点（足した行は緑、消した行は赤） |
| TerminalView.tsx | コマンドとその結果 |
| ApprovalCard.tsx | 許可の確認（⌘⏎ / esc、「次からは確認しない」） |
| ResponseStream.tsx / Markdown.tsx | 答えを Markdown として少しずつ表示 |
| CodeBlock.tsx | コードの表示（色分け・コピー・行番号） |
| AgentOrbit.tsx | 最初の画面のイラスト |
| SettingsDialog.tsx | 設定の画面（左のタブで分ける） |
| UsagePanel.tsx | 設定の「使用量」（残りの量のドーナツのグラフ） |
| LayoutEditor.tsx | レイアウトのカスタマイズ（会話の欄と左のタブの幅） |
| ModeSwitch.tsx | 入力欄の「AI に任せる範囲」（盾のアイコンだけの丸いボタン。マウスを止めると、いまの範囲の名前が出る） |
| ModelEffortPicker.tsx | 入力欄の「モデルと思考量」のチップ（上にモデル、その下に思考量のメーター） |
| AgentModelPicker.tsx | エージェントのモデルと思考量（ModelEffortPicker を使う） |
| Popover.tsx | 小さなメニュー（入力欄や左のタブの「…」で使う） |
| PrintView.tsx | PDF で保存するときの見た目 |
| PreviewPanel.tsx / ModelViewer.tsx | 3D モデルのプレビュー（右のパネルと、three.js で描く部分） |
| ModelFiles.tsx | 答えの下に出る「3D で見る」のカード |
| Tooltip.tsx / Kbd.tsx | ボタンの名前とショートカットの札 |
| Toaster.tsx | 右上のお知らせ（Liquid Glass の GlassToaster。`src/lib/notify.ts` の `notify()` で出す） |
| Switch.tsx / TextField.tsx | 設定で使うスイッチ（Liquid Glass の Switch を行の形にしたもの）と入力欄 |
| Sidebar.tsx | 会話の一覧とプロジェクト |
| TeamEditor.tsx | チームの編成（司令塔とサブエージェントをドラッグで置く） |
| PartList.tsx | 答えの部品を並べる。チームの作業カード（司令塔・サブ1人分）もここ |
| ProviderBadge.tsx | AI ごとの目印（各社のアイコン。カスタム API はサーバーの印） |
| AddProviderDialog.tsx | プロバイダーを追加（一覧と左の「接続」、いちばん下にカスタム API） |
| ApiModelPicker.tsx | API のモデル選択（DeepSeek は思考量も。ModelEffortPicker を使う） |

画面側（App.tsx）は Part というデータを部品に渡しているだけなので、部品ごとに入れ替えられます。
ツールの種類（`kind`）と中身（`content` の `diff` / `terminal`）の形は、AI エージェント共通の通信の決まり ACP（Agent Client Protocol）の `tool_call` に合わせてあります。

## Macで動かす

必要なもの: Node.js 20 以上

```bash
npm install
npm run dev
```

ブラウザで http://localhost:1420 を開くと動きます。

## Macアプリにする（Tauri）

1. Xcode のコマンドラインツールを入れる

```bash
xcode-select --install
```

2. Rust を入れる（入れたらターミナルを開き直す）

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

3. アプリとして起動（初回は Rust の部品のダウンロードで数分かかります）

```bash
npm run tauri dev
```

4. 配れる .app を作る

```bash
npm run tauri build
```

`src-tauri/target/release/bundle/macos/Agent.app` ができます。
ウィンドウは上のタイトルバーを消して、左上の信号機ボタンがサイドバーに重なる Mac らしい形にしてあります（`src-tauri/tauri.conf.json` の `titleBarStyle: "Overlay"`）。
サイドバーのすりガラスは `windowEffects: sidebar` と `macOSPrivateApi` で出しています。App Store に出すときは、この2つを外してください。
アイコンを変えるときは `app-icon.png` を差し替えて `npx tauri icon app-icon.png` を実行します。

Apple シリコンの Mac（macOS 26）でビルドして、起動することを確かめてあります。答えの中のリンクを開くのには、Tauri 公式の opener プラグインを使っています。開けるのは http / https / mailto / tel だけです（`src-tauri/capabilities/default.json`）。

## ほかの AI をつなぐ

ACP に対応した AI（Kiro CLI など）は、`src-tauri/src/agents.rs` の `AGENTS` に起動のしかたを足し、`src/lib/models.ts` の `BASE_MODELS` に足すとつなげます。足した AI は、チームの編成の一覧にも自動で出ます。
ACP を使わない AI は、`src/lib/types.ts` の `AgentProvider` を実装して、`src/lib/provider.ts` で差し替えます。

```ts
export const realProvider: AgentProvider = {
  models: [{ id: "my-model", name: "本物のモデル", note: "", contextWindow: 200_000 }],
  async run(prompt, history, model, ctx) {
    ctx.emit({ type: "thinking", label: "考えています" });
    // 1. モデルを呼ぶ（ストリーミング）
    // 2. 文章が来たら        ctx.emit({ type: "text", delta })
    // 3. ツールを使うなら    ctx.emit({ type: "tool", call: { ...kind: "edit", status: "running" } }) → 実行 → status: "done"
    //    変更点やコマンドの結果は call.content に { type: "diff", path, oldText, newText } や { type: "terminal", command, output } で入れる
    // 4. 危ない操作の前は    const ok = await ctx.requestApproval({ title, detail, risk: "high", preview: { type: "command", command } })
    //                        ok は "once"（今回だけ）/ "always"（次からは確認しない）/ false（やめる）
    // 5. 最後に              ctx.emit({ type: "text-end" })
  },
};
```

- **APIキーは画面側（JavaScript）に書かない**でください。Mac アプリでは `#[tauri::command]` を作って Rust 側から API を呼び、結果を画面に送るのが安全です。API のプロバイダ（`src-tauri/src/api.rs` と `src/lib/api.ts`）がその例で、キーはキーチェーンに入れ、答えは Channel で少しずつ画面へ流しています。OpenAI 互換か Anthropic 互換の API なら、`api.rs` の `PRESETS` と `src/lib/catalog.ts` の `CATALOG` に 1 行ずつ足すだけでつなげます。
- ブラウザだけで試す間は、自分の Mac で動かす小さなサーバーを経由させる方法もあります。

## ファイル構成

```
index.html              画面の入り口
src/App.tsx             画面全体と、エージェントの知らせを部品に振り分ける処理
src/components/agent/   部品
src/lib/provider.ts     どのエージェントを使うかの切り替え
src/lib/models.ts       ひとりで動く AI の一覧と、1 回頼む処理
src/lib/team.ts         チーム（司令塔が計画 → サブが分担 → 司令塔がまとめる）
src/lib/parts.ts        エージェントの知らせを答えの部品に反映する（作業カードの中も）
src/lib/acp.ts          ACP（JSON-RPC）でエージェントとやりとりするつなぎ役
src/lib/acpProvider.ts  Claude Code・Codex からの知らせを、画面の部品に置き換える
src-tauri/src/agents.rs エージェント（Claude Code・Codex・Gemini CLI・Copilot CLI・Kiro・Devin）を起動・停止し、1行ずつ受け渡す（決まったものだけ起動できる）
src/lib/catalog.ts      「プロバイダーを追加」に出す一覧（名前・アイコン・キーを作るページ）
src/lib/connections.ts  つないだプロバイダの一覧（キーは持たない）と、つなぐ・外す
src/lib/api.ts          API との会話
src/lib/preview.ts      会話の中の 3D モデルと PDF を見つける・プレビューで開く
src/lib/agyAccounts.ts  Antigravity のアカウントの一覧・切り替え・追加・プラン
src/lib/usage.ts        設定の「使用量」：Claude Code・Codex・Antigravity の残りの量
src-tauri/src/agy.rs    Antigravity のサインインの写しをしまって、切り替える。プランと使用量も読む
src/lib/projects.ts     プロジェクト（フォルダごとの会話のまとまり）
src/lib/agentConfig.ts  Claude Code・Codex の設定の選択肢（モデル・考える深さ・モード）
src/lib/pdf.ts          答えや会話を PDF で保存する
src-tauri/src/pdf.rs    PDF 用の見た目を、Mac の印刷の仕組みでファイルにする
src-tauri/src/attach.rs 添えたフォルダの中身を読む（API に渡す）
src/lib/modelStage.ts   3D モデルを描く（three.js。読み込み・カメラ・光・影）
src-tauri/src/preview.rs 3D モデルとその付属ファイルだけを画面に渡す（agent-preview://）
src-tauri/src/api.rs    API を呼ぶ（OpenAI 互換・Anthropic 互換。キーはキーチェーン、送り先は固定）
src/assets/providers/   プロバイダーのアイコン（LobeHub Icons）
src/components/liquid-glass/ Liquid Glass UI のガラスの部品（そのまま写したもの。手を加えない）
src/lib/glass.ts        ガラスの部品に渡す色（アクセントカラー・ライト/ダーク）
src/lib/settings.ts     設定（表示の大きさ・外観・色・送るキー・名前）の保存と反映
src/lib/tokens.ts       コンテキストメーター用の、使った量の目安の計算
src/lib/diff.ts         変更点を行ごとに比べる計算
THIRD_PARTY_NOTICES.md  もとにしたオープンソースの著作権表示
src/lib/types.ts        データの形
src-tauri/              Mac アプリ化の設定（Tauri 2）
```

`npm run build:single` で、1ファイルの HTML（dist-single/index.html）も作れます。

### プレビュー版（ブラウザで試す用）

`npm run build:demo` で、ブラウザだけで動くプレビュー版（dist-demo/index.html、1ファイル）を作れます。Mac がなくても、画面と動きをひととおり試せます。

- AI の返事は作りものです。`src/demo/bridge.js` が Mac アプリの裏側（Rust）の代わりをして、決まった返事を少しずつ返します。本物の AI・キー・ファイルにはさわりません
- Claude Code・Codex に送ると、ファイルを読む・コマンドを動かす（許可カードが出ます）・答える、の流れになります。API に送ると、考えた中身と答えが出ます
- 初めて開いたときは、Claude Code・Codex・OpenAI・DeepSeek をつないだ形と、司令塔 Claude Code・サブ Codex と DeepSeek のチームが入っています。「プロバイダーを追加」では、キーは何を入れてもつながったことになります
- 最初に「プレビュー版です」のお知らせが出ます
- ファイルの添付・プロジェクト・Finder など Mac だけの機能は、ふつうのブラウザで開いたときと同じく使えません
- 作りものの裏側は、プレビュー版にだけ入ります（ふつうの `npm run build` には入りません）
