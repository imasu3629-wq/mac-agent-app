// API キーで使う AI（OpenAI・Anthropic・Gemini・DeepSeek など）と、カスタム API を呼ぶ。
//
// - API キーは Mac のキーチェーンに入れる。画面側（JavaScript）へは戻さない（登録したときに末尾4文字だけ返す）
// - 決まった AI（PRESETS）の送り先はここに書いた URL だけ。画面側から送り先を変えることはできない
// - カスタム API の送り先は、キーと一緒に登録したときにキーチェーンへしまう。
//   あとから送り先だけを変えることはできない（キーを別の場所へ送られないように）
// - 送り方は 2 種類: OpenAI 互換（/chat/completions）と Anthropic 互換（/messages）
// - 答えは少しずつ（SSE）受け取り、そのまま画面へ流す
// チャットの API なので、ファイルの操作やコマンドの実行はしない。

use std::{
    collections::HashMap,
    sync::atomic::{AtomicU32, Ordering},
    time::Duration,
};

use security_framework::{base::Error as KeychainError, passwords};
use serde::{Deserialize, Serialize};
use tauri::{async_runtime::JoinHandle, ipc::Channel, AppHandle, Manager, State};
use tokio::sync::Mutex;

const SERVICE: &str = "com.example.macagent";
/// 前の版で DeepSeek のキーをしまっていた場所（そのまま読めるようにしておく）
const LEGACY_DEEPSEEK: &str = "deepseek-api-key";
/// キーチェーンの番号: 項目がない / 許可の画面で断られた / 認証に失敗した
const NOT_FOUND: i32 = -25300;
const USER_CANCELED: i32 = -128;
const AUTH_FAILED: i32 = -25293;
const ANTHROPIC_VERSION: &str = "2023-06-01";

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    /// OpenAI の Chat Completions と同じ形（多くの AI がこの形で受け付ける）
    Openai,
    /// Anthropic の Messages API と同じ形
    Anthropic,
}

/// 決まった AI。id・送り先・送り方・キーが要るか
struct Preset {
    id: &'static str,
    name: &'static str,
    base: &'static str,
    format: Format,
    needs_key: bool,
}

const PRESETS: &[Preset] = &[
    Preset { id: "openai", name: "OpenAI", base: "https://api.openai.com/v1", format: Format::Openai, needs_key: true },
    Preset { id: "anthropic", name: "Anthropic", base: "https://api.anthropic.com/v1", format: Format::Anthropic, needs_key: true },
    // Gemini は OpenAI 互換の入り口を使う
    Preset { id: "gemini", name: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", format: Format::Openai, needs_key: true },
    Preset { id: "deepseek", name: "DeepSeek", base: "https://api.deepseek.com", format: Format::Openai, needs_key: true },
    Preset { id: "xai", name: "xAI", base: "https://api.x.ai/v1", format: Format::Openai, needs_key: true },
    Preset { id: "mistral", name: "Mistral", base: "https://api.mistral.ai/v1", format: Format::Openai, needs_key: true },
    Preset { id: "groq", name: "Groq", base: "https://api.groq.com/openai/v1", format: Format::Openai, needs_key: true },
    Preset { id: "openrouter", name: "OpenRouter", base: "https://openrouter.ai/api/v1", format: Format::Openai, needs_key: true },
    Preset { id: "together", name: "Together AI", base: "https://api.together.xyz/v1", format: Format::Openai, needs_key: true },
    Preset { id: "perplexity", name: "Perplexity", base: "https://api.perplexity.ai", format: Format::Openai, needs_key: true },
    Preset { id: "moonshot", name: "Moonshot（Kimi）", base: "https://api.moonshot.ai/v1", format: Format::Openai, needs_key: true },
    Preset { id: "qwen", name: "Qwen（Alibaba Cloud）", base: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", format: Format::Openai, needs_key: true },
    Preset { id: "zhipu", name: "Z.ai（GLM）", base: "https://api.z.ai/api/paas/v4", format: Format::Openai, needs_key: true },
    // この Mac で動かすもの。キーはいらない
    Preset { id: "ollama", name: "Ollama", base: "http://localhost:11434/v1", format: Format::Openai, needs_key: false },
    Preset { id: "lmstudio", name: "LM Studio", base: "http://localhost:1234/v1", format: Format::Openai, needs_key: false },
];

/// キーチェーンにしまうもの。base と format はカスタム API のときだけ使う
#[derive(Serialize, Deserialize)]
struct Stored {
    key: String,
    #[serde(default)]
    base: Option<String>,
    #[serde(default)]
    format: Option<Format>,
}

/// 送るときに使う、送り先とキー
struct Target {
    name: String,
    base: String,
    format: Format,
    key: String,
}

#[derive(Default)]
pub struct Api {
    next: AtomicU32,
    running: Mutex<HashMap<u32, JoinHandle<()>>>,
}

#[derive(Deserialize)]
pub struct ChatMessage {
    role: String,
    content: String,
}

/// 送るときの細かい指定。いまは DeepSeek の考える深さだけ
#[derive(Deserialize, Default)]
pub struct ChatOptions {
    #[serde(default)]
    thinking: Option<bool>,
    #[serde(default)]
    effort: Option<String>,
}

/// 画面へ送る知らせ
#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ApiEvent {
    /// 考えている中身
    Thinking { delta: String },
    /// 答えの文章
    Text { delta: String },
    /// 使ったトークン数（最後に届く）
    Usage { prompt: u64, completion: u64, total: u64 },
    /// 終わった。finish は stop / length など
    Done { finish: Option<String> },
    Error { message: String, status: Option<u16> },
}

/// 登録したときに画面へ返すもの
#[derive(Serialize)]
pub struct Connected {
    /// 「…末尾4文字」。キーがいらない AI は空
    masked: String,
    /// 使えるモデルの一覧（聞けなかったときは空）
    models: Vec<String>,
}

// ---- キーチェーン ----

fn account(id: &str) -> String {
    format!("api:{id}")
}

fn keychain_error(head: &str, e: KeychainError) -> String {
    match e.code() {
        USER_CANCELED | AUTH_FAILED => {
            "キーチェーンの使用が許可されませんでした。もう一度試して、出てきた画面で「常に許可」を選んでください。".into()
        }
        _ => format!("{head}: {e}"),
    }
}

/// キーチェーンは、許可を求める画面が出ると答えるまで戻ってこない。画面が固まらないよう、別のスレッドで動かす
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

fn read_item(account: &str) -> Result<Option<Vec<u8>>, String> {
    match passwords::get_generic_password(SERVICE, account) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.code() == NOT_FOUND => Ok(None),
        Err(e) => Err(keychain_error("キーチェーンを読めませんでした", e)),
    }
}

fn read_stored(id: &str) -> Result<Option<Stored>, String> {
    if let Some(bytes) = read_item(&account(id))? {
        return serde_json::from_slice(&bytes).map(Some).map_err(|_| "キーチェーンの値を読めませんでした".to_string());
    }
    // 前の版の DeepSeek のキー
    if id == "deepseek" {
        if let Some(bytes) = read_item(LEGACY_DEEPSEEK)? {
            let key = String::from_utf8(bytes).map_err(|_| "キーチェーンの値を読めませんでした".to_string())?;
            return Ok(Some(Stored { key, base: None, format: None }));
        }
    }
    Ok(None)
}

fn write_stored(id: &str, s: &Stored) -> Result<(), String> {
    let bytes = serde_json::to_vec(s).map_err(|e| e.to_string())?;
    passwords::set_generic_password(SERVICE, &account(id), &bytes).map_err(|e| keychain_error("キーチェーンに保存できませんでした", e))
}

fn delete_item(account: &str) -> Result<(), String> {
    match passwords::delete_generic_password(SERVICE, account) {
        Ok(()) => Ok(()),
        Err(e) if e.code() == NOT_FOUND => Ok(()),
        Err(e) => Err(keychain_error("キーチェーンから消せませんでした", e)),
    }
}

/// ほかの場所（agents.rs の Devin）からキーを読む
pub async fn stored_key(id: &'static str) -> Result<Option<String>, String> {
    blocking(move || read_stored(id).map(|s| s.map(|s| s.key))).await
}

// ---- 送り先 ----

fn preset(id: &str) -> Option<&'static Preset> {
    PRESETS.iter().find(|p| p.id == id)
}

/// カスタム API の id は「custom-」で始まる英数字だけ
fn is_custom(id: &str) -> bool {
    id.len() <= 48 && id.strip_prefix("custom-").is_some_and(|rest| !rest.is_empty() && rest.chars().all(|c| c.is_ascii_alphanumeric()))
}

/// カスタム API の送り先を確かめる。https か、この Mac の中（localhost）の http だけ
fn check_base(raw: &str) -> Result<String, String> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|_| "エンドポイントの URL が正しくありません（例: https://api.example.com/v1）".to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    match url.scheme() {
        "https" => {}
        "http" if local => {}
        _ => return Err("エンドポイントは https:// で始まる URL にしてください（この Mac の中なら http://localhost も使えます）".into()),
    }
    if url.query().is_some() || url.fragment().is_some() || !url.username().is_empty() || url.password().is_some() {
        return Err("エンドポイントの URL に ? や # や ユーザー名は入れられません".into());
    }
    let s = url.as_str().trim_end_matches('/');
    // よくある書き間違い：最後まで書いてしまったとき
    let s = s.strip_suffix("/chat/completions").or_else(|| s.strip_suffix("/messages")).unwrap_or(s);
    Ok(s.to_string())
}

fn check_key(key: &str) -> Result<(), String> {
    if key.len() < 8 || key.len() > 400 || !key.is_ascii() || key.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("API キーの形が正しくありません。サイトでコピーし直してください".into());
    }
    Ok(())
}

/// 送り先とキーを決める（送るたびにキーチェーンから読む）
async fn target(id: String) -> Result<Target, String> {
    let stored = blocking({
        let id = id.clone();
        move || read_stored(&id)
    })
    .await?;
    if let Some(p) = preset(&id) {
        let key = match stored {
            Some(s) => s.key,
            None if !p.needs_key => String::new(),
            None => return Err(format!("{} の API キーが登録されていません。設定の「接続済みプロバイダ」でつなぎ直してください。", p.name)),
        };
        return Ok(Target { name: p.name.into(), base: p.base.into(), format: p.format, key });
    }
    if is_custom(&id) {
        let s = stored.ok_or("このカスタム API の設定が見つかりません。設定でつなぎ直してください。")?;
        let base = s.base.ok_or("このカスタム API の送り先が見つかりません。設定でつなぎ直してください。")?;
        return Ok(Target { name: "カスタム API".into(), base, format: s.format.unwrap_or(Format::Openai), key: s.key });
    }
    Err(format!("知らない AI です: {id}"))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        // 考える時間が長いことがあるので、受け取りの間は長めに待つ
        .read_timeout(Duration::from_secs(300))
        .user_agent("mac-agent-app/0.1")
        .build()
        .map_err(|e| e.to_string())
}

/// 送り方に合わせて、キーを付ける
fn authed(req: reqwest::RequestBuilder, t: &Target) -> reqwest::RequestBuilder {
    match t.format {
        Format::Anthropic => {
            let req = req.header("anthropic-version", ANTHROPIC_VERSION);
            if t.key.is_empty() { req } else { req.header("x-api-key", &t.key) }
        }
        Format::Openai => {
            if t.key.is_empty() { req } else { req.bearer_auth(&t.key) }
        }
    }
}

fn net_error(name: &str, base: &str, e: reqwest::Error) -> String {
    if e.is_timeout() {
        format!("{name} から時間内に返事がありませんでした。少し待ってから送ってください")
    } else if e.is_connect() {
        if base.starts_with("http://localhost") {
            format!("{name} につながりませんでした。この Mac で {name} を起動して、サーバーを動かしているか確かめてください")
        } else {
            format!("{name} につながりませんでした。インターネットにつながっているか確かめてください")
        }
    } else {
        format!("{name} とのやりとりに失敗しました: {e}")
    }
}

/// エラーの番号を、わかる言葉にする
fn explain(name: &str, status: u16, body: &str) -> String {
    let v = serde_json::from_str::<serde_json::Value>(body).ok();
    let detail = v
        .as_ref()
        .and_then(|v| v["error"]["message"].as_str().or_else(|| v["error"].as_str()).or_else(|| v["message"].as_str()).map(str::to_owned))
        .unwrap_or_default();
    let head = match status {
        400 | 422 => "送った内容が受け付けられませんでした".to_string(),
        401 | 403 => "API キーが正しくないか、使う権限がありません。設定でつなぎ直してください".to_string(),
        402 => format!("{name} の残高が足りません。{name} のサイトでチャージしてください"),
        404 => "送り先かモデルが見つかりませんでした。モデルを選び直してください".to_string(),
        429 => "短い時間に送りすぎたか、利用枠を使い切りました。少し待ってから送ってください".to_string(),
        500..=599 => format!("{name} 側が混み合っています。少し待ってから送ってください"),
        _ => format!("{name} でエラーが起きました"),
    };
    let detail: String = detail.chars().take(300).collect();
    if detail.is_empty() { format!("{head}（{status}）") } else { format!("{head}（{status}: {detail}）") }
}

/// チャットに使わないモデル（埋め込み・音声・画像など）を一覧から外す
fn chat_model(id: &str) -> bool {
    let l = id.to_ascii_lowercase();
    !["embed", "whisper", "tts", "dall-e", "moderation", "transcribe", "realtime", "image", "audio", "rerank", "guard"].iter().any(|w| l.contains(w))
}

/// 使えるモデルの一覧を聞く。聞けない AI（一覧の入り口がない）は Ok(None)
async fn list_models(client: &reqwest::Client, t: &Target) -> Result<Option<Vec<String>>, String> {
    let res = authed(client.get(format!("{}/models", t.base)), t).send().await.map_err(|e| net_error(&t.name, &t.base, e))?;
    let status = res.status().as_u16();
    if status == 404 || status == 405 {
        return Ok(None);
    }
    let body = res.text().await.unwrap_or_default();
    if !(200..300).contains(&status) {
        if status == 401 || status == 403 {
            return Err("この API キーは使えませんでした。コピーし直して、もう一度試してください".into());
        }
        return Err(explain(&t.name, status, &body));
    }
    let v: serde_json::Value = serde_json::from_str(&body).map_err(|_| "モデルの一覧を読めませんでした。エンドポイントの URL を確かめてください".to_string())?;
    let list = v["data"].as_array().or_else(|| v["models"].as_array()).cloned().unwrap_or_default();
    let mut ids: Vec<String> = list
        .iter()
        .filter_map(|m| m["id"].as_str().or_else(|| m["name"].as_str()))
        // Gemini は「models/gemini-…」の形で返してくる
        .map(|s| s.strip_prefix("models/").unwrap_or(s).to_string())
        .filter(|s| chat_model(s))
        .collect();
    ids.sort();
    ids.dedup();
    Ok(Some(ids))
}

fn mask(key: &str) -> String {
    if key.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = key.chars().collect();
    let tail: String = chars[chars.len().saturating_sub(4)..].iter().collect();
    format!("…{tail}")
}

// ---- 画面から呼ぶもの ----

/// 決まった AI につなぐ。キーを確かめて（モデルの一覧を聞く。料金はかからない）、キーチェーンに保存する
#[tauri::command]
pub async fn api_connect(id: String, key: String) -> Result<Connected, String> {
    let key = key.trim().to_string();
    // Devin はつなぐときに会話の窓口（agents.rs）で確かめるので、ここではしまうだけ
    if id == "devin" {
        check_key(&key)?;
        if !key.starts_with("cog_") {
            return Err("Devin のキーは cog_ で始まる個人用アクセストークン（Personal Access Token）です".into());
        }
        let masked = mask(&key);
        blocking(move || write_stored("devin", &Stored { key, base: None, format: None })).await?;
        return Ok(Connected { masked, models: vec![] });
    }
    let p = preset(&id).ok_or_else(|| format!("知らない AI です: {id}"))?;
    if p.needs_key {
        check_key(&key)?;
    } else if !key.is_empty() {
        check_key(&key)?;
    }
    let t = Target { name: p.name.into(), base: p.base.into(), format: p.format, key: key.clone() };
    let models = list_models(&client()?, &t).await?.unwrap_or_default();
    let masked = mask(&key);
    if !key.is_empty() {
        blocking(move || write_stored(&id, &Stored { key, base: None, format: None })).await?;
    }
    Ok(Connected { masked, models })
}

/// カスタム API につなぐ。送り先・送り方・キーを一緒にしまう（キーがいらない API は空でよい）
#[tauri::command]
pub async fn api_connect_custom(id: String, base: String, format: Format, key: String) -> Result<Connected, String> {
    if !is_custom(&id) {
        return Err("カスタム API の id が正しくありません".into());
    }
    let base = check_base(&base)?;
    let key = key.trim().to_string();
    if !key.is_empty() {
        check_key(&key)?;
    }
    let t = Target { name: "カスタム API".into(), base: base.clone(), format, key: key.clone() };
    let models = list_models(&client()?, &t).await?.unwrap_or_default();
    let masked = mask(&key);
    blocking(move || write_stored(&id, &Stored { key, base: Some(base), format: Some(format) })).await?;
    Ok(Connected { masked, models })
}

/// モデルの一覧を聞き直す
#[tauri::command]
pub async fn api_models(id: String) -> Result<Vec<String>, String> {
    let t = target(id).await?;
    Ok(list_models(&client()?, &t).await?.unwrap_or_default())
}

/// つなぐのをやめる（キーチェーンから消す）
#[tauri::command]
pub async fn api_disconnect(id: String) -> Result<(), String> {
    if !(preset(&id).is_some() || is_custom(&id) || id == "devin") {
        return Err(format!("知らない AI です: {id}"));
    }
    blocking(move || {
        delete_item(&account(&id))?;
        if id == "deepseek" {
            delete_item(LEGACY_DEEPSEEK)?;
        }
        Ok(())
    })
    .await
}

/// 会話を送り、答えを少しずつ画面へ流す。返す番号で、あとから止められる
#[tauri::command]
pub async fn api_chat(
    app: AppHandle,
    state: State<'_, Api>,
    id: String,
    model: String,
    messages: Vec<ChatMessage>,
    options: Option<ChatOptions>,
    on_event: Channel<ApiEvent>,
) -> Result<u32, String> {
    let model = model.trim().to_string();
    if model.is_empty() || model.len() > 200 || model.chars().any(|c| c.is_control()) {
        return Err("モデルを選んでください".into());
    }
    let mut system = String::new();
    let mut turns: Vec<serde_json::Value> = Vec::new();
    for m in messages {
        if m.content.is_empty() {
            continue;
        }
        match m.role.as_str() {
            "system" => system = m.content,
            "user" | "assistant" => turns.push(serde_json::json!({ "role": m.role, "content": m.content })),
            _ => {}
        }
    }
    if turns.is_empty() {
        return Err("送る内容がありません".into());
    }
    let options = options.unwrap_or_default();
    let is_deepseek = id == "deepseek";
    let t = target(id).await?;
    let (url, body) = match t.format {
        Format::Openai => {
            let mut all = Vec::new();
            if !system.is_empty() {
                all.push(serde_json::json!({ "role": "system", "content": system }));
            }
            all.extend(turns);
            let mut body = serde_json::json!({ "model": model, "messages": all, "stream": true });
            // 使った量を最後に送ってもらう（対応していない API もあるので、決まった AI のうち対応しているものだけ）
            if matches!(t.base.as_str(), b if b.contains("openai.com") || b.contains("deepseek.com") || b.contains("openrouter.ai") || b.contains("groq.com") || b.contains("x.ai")) {
                body["stream_options"] = serde_json::json!({ "include_usage": true });
            }
            // DeepSeek の考える深さ（https://api-docs.deepseek.com/guides/thinking_mode）
            if is_deepseek {
                let thinking = options.thinking.unwrap_or(true);
                body["thinking"] = serde_json::json!({ "type": if thinking { "enabled" } else { "disabled" } });
                if let (true, Some(e)) = (thinking, options.effort.as_deref()) {
                    if ["low", "high", "max"].contains(&e) {
                        body["reasoning_effort"] = serde_json::Value::String(e.to_string());
                    }
                }
            }
            (format!("{}/chat/completions", t.base), body)
        }
        Format::Anthropic => {
            let mut body = serde_json::json!({ "model": model, "messages": turns, "stream": true, "max_tokens": 16000 });
            if !system.is_empty() {
                body["system"] = serde_json::Value::String(system);
            }
            (format!("{}/messages", t.base), body)
        }
    };
    let client = client()?;
    let id = state.next.fetch_add(1, Ordering::Relaxed) + 1;
    // 先に表を押さえてから始める。すぐ終わった仕事が表に残ったままにならないように
    let mut running = state.running.lock().await;
    let task = tauri::async_runtime::spawn(async move {
        if let Err(message) = stream_chat(client, &t, url, body, &on_event).await {
            let _ = on_event.send(ApiEvent::Error { message, status: None });
        }
        app.state::<Api>().running.lock().await.remove(&id);
    });
    running.insert(id, task);
    drop(running);
    Ok(id)
}

async fn stream_chat(client: reqwest::Client, t: &Target, url: String, body: serde_json::Value, out: &Channel<ApiEvent>) -> Result<(), String> {
    let mut res = authed(client.post(url), t)
        .header("Content-Type", "application/json")
        .header("Accept", "text/event-stream")
        .body(body.to_string())
        .send()
        .await
        .map_err(|e| net_error(&t.name, &t.base, e))?;
    let status = res.status();
    if !status.is_success() {
        let text = res.text().await.unwrap_or_default();
        let _ = out.send(ApiEvent::Error { message: explain(&t.name, status.as_u16(), &text), status: Some(status.as_u16()) });
        return Ok(());
    }
    // 1行ずつ読む。日本語の文字が途中で切れないよう、改行までためてから文字にする
    let mut buf: Vec<u8> = Vec::new();
    let mut finish: Option<String> = None;
    // Anthropic は使った量を、始め（入力）と終わり（出力）に分けて送ってくる
    let mut input_tokens = 0u64;
    loop {
        let chunk = res.chunk().await.map_err(|e| {
            if e.is_timeout() {
                format!("{} からの返事が途中で止まりました。もう一度送ってください", t.name)
            } else {
                format!("受け取りの途中で切れました: {e}")
            }
        })?;
        let Some(chunk) = chunk else { break };
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let raw: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&raw);
            // 「: keep-alive」や「event: …」の行は飛ばす（中身は data の行に入っている）
            let Some(data) = line.trim().strip_prefix("data:") else { continue };
            let data = data.trim();
            if data == "[DONE]" {
                let _ = out.send(ApiEvent::Done { finish: finish.take() });
                return Ok(());
            }
            let Ok(v) = serde_json::from_str::<serde_json::Value>(data) else { continue };
            if let Some(err) = v.get("error").filter(|e| !e.is_null()) {
                return Err(err["message"].as_str().or_else(|| err.as_str()).unwrap_or("エラーが起きました").to_owned());
            }
            match t.format {
                Format::Openai => {
                    if let Some(choice) = v["choices"].get(0) {
                        let delta = &choice["delta"];
                        // 考えた中身は AI によって名前が違う（DeepSeek・Qwen・Kimi は reasoning_content、OpenRouter・Groq は reasoning）
                        for k in ["reasoning_content", "reasoning"] {
                            if let Some(s) = delta[k].as_str().filter(|s| !s.is_empty()) {
                                let _ = out.send(ApiEvent::Thinking { delta: s.to_owned() });
                            }
                        }
                        if let Some(s) = delta["content"].as_str().filter(|s| !s.is_empty()) {
                            let _ = out.send(ApiEvent::Text { delta: s.to_owned() });
                        }
                        if let Some(f) = choice["finish_reason"].as_str() {
                            finish = Some(f.to_owned());
                        }
                    }
                    if let Some(u) = v.get("usage").filter(|u| u.is_object()) {
                        let prompt = u["prompt_tokens"].as_u64().unwrap_or(0);
                        let completion = u["completion_tokens"].as_u64().unwrap_or(0);
                        let total = u["total_tokens"].as_u64().unwrap_or(prompt + completion);
                        let _ = out.send(ApiEvent::Usage { prompt, completion, total });
                    }
                }
                Format::Anthropic => match v["type"].as_str().unwrap_or("") {
                    "message_start" => {
                        input_tokens = v["message"]["usage"]["input_tokens"].as_u64().unwrap_or(0);
                    }
                    "content_block_delta" => {
                        let d = &v["delta"];
                        match d["type"].as_str().unwrap_or("") {
                            "text_delta" => {
                                if let Some(s) = d["text"].as_str().filter(|s| !s.is_empty()) {
                                    let _ = out.send(ApiEvent::Text { delta: s.to_owned() });
                                }
                            }
                            "thinking_delta" => {
                                if let Some(s) = d["thinking"].as_str().filter(|s| !s.is_empty()) {
                                    let _ = out.send(ApiEvent::Thinking { delta: s.to_owned() });
                                }
                            }
                            _ => {}
                        }
                    }
                    "message_delta" => {
                        if let Some(r) = v["delta"]["stop_reason"].as_str() {
                            // Anthropic の言い方を OpenAI の言い方にそろえる
                            finish = Some(match r {
                                "max_tokens" => "length",
                                "refusal" => "content_filter",
                                _ => "stop",
                            }
                            .to_owned());
                        }
                        if let Some(o) = v["usage"]["output_tokens"].as_u64() {
                            let _ = out.send(ApiEvent::Usage { prompt: input_tokens, completion: o, total: input_tokens + o });
                        }
                    }
                    "message_stop" => {
                        let _ = out.send(ApiEvent::Done { finish: finish.take() });
                        return Ok(());
                    }
                    _ => {}
                },
            }
        }
    }
    let _ = out.send(ApiEvent::Done { finish });
    Ok(())
}

/// 止める（受け取りをやめる）
#[tauri::command]
pub async fn api_cancel(state: State<'_, Api>, id: u32) -> Result<(), String> {
    if let Some(task) = state.running.lock().await.remove(&id) {
        task.abort();
    }
    Ok(())
}
