// DeepSeek の API を呼ぶ。
//
// - API キーは Mac のキーチェーンに入れる。画面側（JavaScript）へは戻さない（登録したときに末尾4文字だけ返す）
// - 送り先は https://api.deepseek.com だけ。画面側から送り先を変えることはできない
// - 答えは少しずつ（SSE）受け取り、そのまま画面へ流す
// DeepSeek はチャットの API なので、ファイルの操作やコマンドの実行はしない。

use std::{
    collections::HashMap,
    sync::atomic::{AtomicU32, Ordering},
    time::Duration,
};

use security_framework::{
    base::Error as KeychainError,
    item::{ItemClass, ItemSearchOptions},
    passwords,
};
use serde::{Deserialize, Serialize};
use tauri::{async_runtime::JoinHandle, ipc::Channel, AppHandle, Manager, State};
use tokio::sync::Mutex;

const SERVICE: &str = "com.example.macagent";
const ACCOUNT: &str = "deepseek-api-key";
const BASE: &str = "https://api.deepseek.com";
/// 使えるモデル（https://api-docs.deepseek.com/quick_start/pricing）
const MODELS: &[&str] = &["deepseek-flash", "deepseek-v4-pro"];
/// 考える深さ（https://api-docs.deepseek.com/guides/thinking_mode）
const EFFORTS: &[&str] = &["low", "high", "max"];
/// キーチェーンの番号: 項目がない / 許可の画面で断られた / 認証に失敗した
const NOT_FOUND: i32 = -25300;
const USER_CANCELED: i32 = -128;
const AUTH_FAILED: i32 = -25293;
const MISSING_KEY: &str = "DeepSeek の API キーが登録されていません。設定の「API キー」で登録してください。";

#[derive(Default)]
pub struct DeepSeek {
    next: AtomicU32,
    running: Mutex<HashMap<u32, JoinHandle<()>>>,
}

#[derive(Deserialize)]
pub struct ChatMessage {
    role: String,
    content: String,
}

/// 画面へ送る知らせ
#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum DeepSeekEvent {
    /// 考えている中身（思考モード）
    Thinking { delta: String },
    /// 答えの文章
    Text { delta: String },
    /// 使ったトークン数（最後に届く）
    Usage { prompt: u64, completion: u64, total: u64 },
    /// 終わった。finish は stop / length など
    Done { finish: Option<String> },
    Error { message: String, status: Option<u16> },
}

/// head は「キーチェーンを読めませんでした」など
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

/// キーの中身を読む。アプリを作り直したあとは、Mac が「許可しますか」と聞いてくることがある
fn read_key() -> Result<Option<String>, String> {
    match passwords::get_generic_password(SERVICE, ACCOUNT) {
        Ok(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| "キーチェーンの値を読めませんでした".to_string()),
        Err(e) if e.code() == NOT_FOUND => Ok(None),
        Err(e) => Err(keychain_error("キーチェーンを読めませんでした", e)),
    }
}

/// 登録してあるかだけを見る。中身は読まないので、許可を求める画面は出ない
fn key_exists() -> Result<bool, String> {
    let found = ItemSearchOptions::new()
        .class(ItemClass::generic_password())
        .service(SERVICE)
        .account(ACCOUNT)
        .load_attributes(true)
        .search();
    match found {
        Ok(items) => Ok(!items.is_empty()),
        Err(e) if e.code() == NOT_FOUND => Ok(false),
        Err(e) => Err(keychain_error("キーチェーンを読めませんでした", e)),
    }
}

/// 画面に見せるのは「sk-…末尾4文字」だけ
fn mask(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    let tail: String = chars[chars.len().saturating_sub(4)..].iter().collect();
    format!("{}…{tail}", if key.starts_with("sk-") { "sk-" } else { "" })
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

/// つながらなかったときの説明
fn net_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "DeepSeek から時間内に返事がありませんでした。少し待ってから送ってください".into()
    } else if e.is_connect() {
        "DeepSeek につながりませんでした。インターネットにつながっているか確かめてください".into()
    } else {
        format!("DeepSeek とのやりとりに失敗しました: {e}")
    }
}

/// エラーの番号を、わかる言葉にする（https://api-docs.deepseek.com/quick_start/error_codes）
fn explain(status: u16, body: &str) -> String {
    let detail = serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| v["error"]["message"].as_str().map(str::to_owned))
        .unwrap_or_default();
    let head = match status {
        400 | 422 => "送った内容が受け付けられませんでした",
        401 => "API キーが正しくありません。設定の「API キー」で登録し直してください",
        402 => "DeepSeek の残高が足りません。DeepSeek のサイトでチャージしてください",
        429 => "短い時間に送りすぎました。少し待ってから送ってください",
        500 | 503 => "DeepSeek 側が混み合っています。少し待ってから送ってください",
        _ => "DeepSeek でエラーが起きました",
    };
    if detail.is_empty() {
        format!("{head}（{status}）")
    } else {
        format!("{head}（{status}: {detail}）")
    }
}

/// 登録してあるか
#[tauri::command]
pub async fn deepseek_key_status() -> Result<bool, String> {
    blocking(key_exists).await
}

/// キーを確かめてから、キーチェーンに保存する。返すのは「sk-…末尾4文字」
#[tauri::command]
pub async fn deepseek_set_key(key: String) -> Result<String, String> {
    let key = key.trim().to_string();
    if key.len() < 20 || key.len() > 200 || !key.is_ascii() || key.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("API キーの形が正しくありません。DeepSeek のサイトでコピーし直してください".into());
    }
    // 使えるキーか、モデルの一覧を聞いて確かめる（料金はかからない）
    let res = client()?
        .get(format!("{BASE}/models"))
        .bearer_auth(&key)
        .send()
        .await
        .map_err(net_error)?;
    let status = res.status();
    if status.as_u16() == 401 {
        return Err("この API キーは使えませんでした。コピーし直して、もう一度試してください".into());
    }
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(explain(status.as_u16(), &body));
    }
    let masked = mask(&key);
    blocking(move || {
        passwords::set_generic_password(SERVICE, ACCOUNT, key.as_bytes()).map_err(|e| keychain_error("キーチェーンに保存できませんでした", e))
    })
    .await?;
    Ok(masked)
}

#[tauri::command]
pub async fn deepseek_delete_key() -> Result<(), String> {
    blocking(|| match passwords::delete_generic_password(SERVICE, ACCOUNT) {
        Ok(()) => Ok(()),
        Err(e) if e.code() == NOT_FOUND => Ok(()),
        Err(e) => Err(keychain_error("キーチェーンから消せませんでした", e)),
    })
    .await
}

/// 会話を送り、答えを少しずつ画面へ流す。返す番号で、あとから止められる
#[tauri::command]
pub async fn deepseek_chat(
    app: AppHandle,
    state: State<'_, DeepSeek>,
    model: String,
    messages: Vec<ChatMessage>,
    thinking: bool,
    effort: Option<String>,
    on_event: Channel<DeepSeekEvent>,
) -> Result<u32, String> {
    if !MODELS.contains(&model.as_str()) {
        return Err(format!("知らないモデルです: {model}"));
    }
    if let Some(e) = effort.as_deref().filter(|e| !EFFORTS.contains(e)) {
        return Err(format!("知らない考える深さです: {e}"));
    }
    let messages: Vec<serde_json::Value> = messages
        .into_iter()
        .filter(|m| matches!(m.role.as_str(), "system" | "user" | "assistant") && !m.content.is_empty())
        .map(|m| serde_json::json!({ "role": m.role, "content": m.content }))
        .collect();
    if messages.is_empty() {
        return Err("送る内容がありません".into());
    }
    let key = blocking(read_key).await?.ok_or(MISSING_KEY)?;
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
        "stream_options": { "include_usage": true },
        "thinking": { "type": if thinking { "enabled" } else { "disabled" } },
    });
    if let (true, Some(e)) = (thinking, effort) {
        body["reasoning_effort"] = serde_json::Value::String(e);
    }
    let client = client()?;
    let id = state.next.fetch_add(1, Ordering::Relaxed) + 1;
    // 先に表を押さえてから始める。すぐ終わった仕事が表に残ったままにならないように
    let mut running = state.running.lock().await;
    let task = tauri::async_runtime::spawn(async move {
        if let Err(message) = stream_chat(client, key, body, &on_event).await {
            let _ = on_event.send(DeepSeekEvent::Error { message, status: None });
        }
        app.state::<DeepSeek>().running.lock().await.remove(&id);
    });
    running.insert(id, task);
    drop(running);
    Ok(id)
}

async fn stream_chat(
    client: reqwest::Client,
    key: String,
    body: serde_json::Value,
    out: &Channel<DeepSeekEvent>,
) -> Result<(), String> {
    let mut res = client
        .post(format!("{BASE}/chat/completions"))
        .bearer_auth(&key)
        .header("Content-Type", "application/json")
        .header("Accept", "text/event-stream")
        .body(body.to_string())
        .send()
        .await
        .map_err(net_error)?;
    let status = res.status();
    if !status.is_success() {
        let text = res.text().await.unwrap_or_default();
        let _ = out.send(DeepSeekEvent::Error { message: explain(status.as_u16(), &text), status: Some(status.as_u16()) });
        return Ok(());
    }
    // 1行ずつ読む。日本語の文字が途中で切れないよう、改行までためてから文字にする
    let mut buf: Vec<u8> = Vec::new();
    let mut finish: Option<String> = None;
    loop {
        let chunk = res.chunk().await.map_err(|e| {
            if e.is_timeout() {
                "DeepSeek からの返事が途中で止まりました。もう一度送ってください".to_string()
            } else {
                format!("受け取りの途中で切れました: {e}")
            }
        })?;
        let Some(chunk) = chunk else { break };
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let raw: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&raw);
            // 「: keep-alive」のようなコメント行などは飛ばす
            let Some(data) = line.trim().strip_prefix("data:") else { continue };
            let data = data.trim();
            if data == "[DONE]" {
                let _ = out.send(DeepSeekEvent::Done { finish: finish.take() });
                return Ok(());
            }
            let Ok(v) = serde_json::from_str::<serde_json::Value>(data) else { continue };
            if let Some(err) = v.get("error").filter(|e| !e.is_null()) {
                return Err(err["message"].as_str().unwrap_or("DeepSeek でエラーが起きました").to_owned());
            }
            if let Some(choice) = v["choices"].get(0) {
                let delta = &choice["delta"];
                if let Some(t) = delta["reasoning_content"].as_str().filter(|t| !t.is_empty()) {
                    let _ = out.send(DeepSeekEvent::Thinking { delta: t.to_owned() });
                }
                if let Some(t) = delta["content"].as_str().filter(|t| !t.is_empty()) {
                    let _ = out.send(DeepSeekEvent::Text { delta: t.to_owned() });
                }
                if let Some(f) = choice["finish_reason"].as_str() {
                    finish = Some(f.to_owned());
                }
            }
            // 使った量は最後のかたまりにだけ入っている（ほかは null）
            if let Some(u) = v.get("usage").filter(|u| u.is_object()) {
                let _ = out.send(DeepSeekEvent::Usage {
                    prompt: u["prompt_tokens"].as_u64().unwrap_or(0),
                    completion: u["completion_tokens"].as_u64().unwrap_or(0),
                    total: u["total_tokens"].as_u64().unwrap_or(0),
                });
            }
        }
    }
    let _ = out.send(DeepSeekEvent::Done { finish });
    Ok(())
}

/// 止める（受け取りをやめる）
#[tauri::command]
pub async fn deepseek_cancel(state: State<'_, DeepSeek>, id: u32) -> Result<(), String> {
    if let Some(task) = state.running.lock().await.remove(&id) {
        task.abort();
    }
    Ok(())
}
