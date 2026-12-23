// Antigravity（agy）のアカウントを複数しまって、切り替える。
//
// Mac の Antigravity は、サインインを1つだけキーチェーンに置く（サービス gemini、アカウント antigravity-unified）。
// Antigravity のアプリと agy（CLI）は、この1つを一緒に使う。アカウントごとに置き場所を分ける方法はない。
// そこで、アカウントごとのサインインの写しをこのアプリのキーチェーンにしまっておき、
// 切り替えるときに写しを Antigravity の置き場所へ戻す（Antigravity のアプリのアカウントも一緒に切り替わる）。
//
// - Antigravity の置き場所は、agy と同じく /usr/bin/security で読み書きする（agy が作った項目は /usr/bin/security を信頼しているので、許可の画面が出ない）
// - 写しは、このアプリのキーチェーンの項目（com.example.macagent / agy-account:<id>）にしまう。画面側へは渡さない
// - 画面に出すのは、メールアドレスとサインインの種類だけ（agy-accounts.json）
// - 追加は agy login --no-browser（Google のふつうのサインイン画面と、表示されたコードの貼り付け）

use std::{
    io::Write,
    path::PathBuf,
    process::{Command as StdCommand, Stdio},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use base64::Engine;
use security_framework::passwords;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
};

const SECURITY: &str = "/usr/bin/security";
const LIVE_SERVICE: &str = "gemini";
const LIVE_ACCOUNT: &str = "antigravity-unified";
const STORE_SERVICE: &str = "com.example.macagent";
const META_FILE: &str = "agy-accounts.json";
/// security で「見つからない」
const SEC_NOT_FOUND: i32 = 44;
/// キーチェーン（security-framework）で「見つからない」
const KC_NOT_FOUND: i32 = -25300;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    id: String,
    email: String,
    /// consumer（個人の Google アカウント）・gcp（Google Cloud のプロジェクト）など
    auth_method: String,
    added_at: u64,
    last_used_at: u64,
}

/// Google AI のプラン（Google AI Pro など）。agy が ACP の authenticate の返事で教えてくれる
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Plan {
    /// g1-pro-tier など
    id: String,
    /// Google AI Pro など
    name: String,
}

#[derive(Serialize, Deserialize, Default)]
struct Meta {
    accounts: Vec<Account>,
    /// アカウント（plan_key）ごとの、最後に確かめたプラン。登録していないアカウントの分も持つ
    #[serde(default)]
    plans: std::collections::BTreeMap<String, Plan>,
}

/// agy-accounts.json を読んで書き直す処理が重ならないようにする（プランの確かめは裏で動くため）
static META_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn meta_lock() -> std::sync::MutexGuard<'static, ()> {
    META_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn plan_key(email: &str, method: &str) -> String {
    format!("{method}:{email}")
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Live {
    email: String,
    auth_method: String,
    /// このアプリに登録済みか
    saved: bool,
    plan: Option<Plan>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    /// agy が入っているか
    installed: bool,
    accounts: Vec<AccountView>,
    /// いま Antigravity でサインインしているアカウント
    live: Option<Live>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    #[serde(flatten)]
    account: Account,
    /// いま使っているアカウントか
    active: bool,
    /// 最後に確かめたプラン（まだ確かめていなければ null）
    plan: Option<Plan>,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

// ---- Antigravity の置き場所（/usr/bin/security） ----

/// agy（go-keyring）の書き方の値だけを受け付ける。security -i に渡しても崩れない文字だけ
fn valid_value(v: &str) -> bool {
    !v.is_empty() && v.len() < 64 * 1024 && v.bytes().all(|b| b.is_ascii_alphanumeric() || b"+/=:_.-".contains(&b))
}

fn read_live_at(service: &str, account: &str) -> Result<Option<String>, String> {
    let out = StdCommand::new(SECURITY)
        .args(["find-generic-password", "-s", service, "-a", account, "-w"])
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("キーチェーンを読めませんでした: {e}"))?;
    match out.status.code() {
        Some(0) => {
            let v = String::from_utf8(out.stdout).map_err(|_| "キーチェーンの値を読めませんでした".to_string())?;
            let v = v.trim().to_string();
            Ok(if v.is_empty() { None } else { Some(v) })
        }
        Some(SEC_NOT_FOUND) => Ok(None),
        _ => Err("Antigravity のサインインを読めませんでした（キーチェーン）".into()),
    }
}

/// 書いたあとに読み直して、同じになったか確かめる。値はコマンドの引数ではなく標準入力で渡す（ps に出ないように）
fn write_live_at(service: &str, account: &str, value: &str) -> Result<(), String> {
    if !valid_value(value) {
        return Err("しまってあるサインインの形が正しくありません".into());
    }
    let mut child = StdCommand::new(SECURITY)
        .arg("-i")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("キーチェーンに書けませんでした: {e}"))?;
    {
        let stdin = child.stdin.as_mut().ok_or("キーチェーンに書けませんでした")?;
        writeln!(stdin, "add-generic-password -U -s {service} -a {account} -w {value}").map_err(|e| e.to_string())?;
    }
    drop(child.stdin.take());
    child.wait().map_err(|e| e.to_string())?;
    match read_live_at(service, account)? {
        Some(v) if v == value => Ok(()),
        _ => Err("Antigravity のサインインを書き換えられませんでした（キーチェーン）".into()),
    }
}

#[cfg_attr(not(test), allow(dead_code))]
fn delete_live_at(service: &str, account: &str) -> Result<(), String> {
    let out = StdCommand::new(SECURITY)
        .args(["delete-generic-password", "-s", service, "-a", account])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("キーチェーンを書き換えられませんでした: {e}"))?;
    match out.code() {
        Some(0) | Some(SEC_NOT_FOUND) => Ok(()),
        _ => Err("Antigravity のサインインを外せませんでした（キーチェーン）".into()),
    }
}

/// サインインの中身から、だれのものか（メールアドレスと種類）を読む。トークンそのものは使わない
fn identity(value: &str) -> Option<(String, String)> {
    let json = match value.strip_prefix("go-keyring-base64:") {
        Some(b64) => base64::engine::general_purpose::STANDARD.decode(b64).ok()?,
        None => match value.strip_prefix("go-keyring-encoded:") {
            Some(hex) => (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok()).collect::<Option<Vec<u8>>>()?,
            None => value.as_bytes().to_vec(),
        },
    };
    let v: serde_json::Value = serde_json::from_slice(&json).ok()?;
    let email = v["id_token_email"].as_str().or_else(|| v["email"].as_str())?.trim().to_lowercase();
    if email.is_empty() || !v["token"].is_object() {
        return None;
    }
    let method = v["auth_method"].as_str().unwrap_or("consumer").to_string();
    Some((email, method))
}

// ---- このアプリの写し ----

fn store_key(id: &str) -> String {
    format!("agy-account:{id}")
}

fn meta_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(META_FILE))
}

fn load_meta(app: &AppHandle) -> Meta {
    meta_path(app)
        .ok()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save_meta(app: &AppHandle, meta: &Meta) -> Result<(), String> {
    let path = meta_path(app)?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(meta).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

fn read_copy(id: &str) -> Result<Option<String>, String> {
    match passwords::get_generic_password(STORE_SERVICE, &store_key(id)) {
        Ok(b) => String::from_utf8(b).map(Some).map_err(|_| "しまってあるサインインを読めませんでした".to_string()),
        Err(e) if e.code() == KC_NOT_FOUND => Ok(None),
        Err(e) => Err(format!("しまってあるサインインを読めませんでした: {e}")),
    }
}

/// いまのサインインを写しとしてしまう（同じアカウントがあれば上書きして新しくする）。しまったアカウントの id を返す
fn save_copy(meta: &mut Meta, value: &str) -> Result<String, String> {
    let (email, method) = identity(value).ok_or("Antigravity のサインインから、アカウントを読み取れませんでした")?;
    let id = match meta.accounts.iter().find(|a| a.email == email && a.auth_method == method) {
        Some(a) => a.id.clone(),
        None => {
            let t = now();
            let id = format!("a{t:x}");
            meta.accounts.push(Account { id: id.clone(), email, auth_method: method, added_at: t, last_used_at: t });
            id
        }
    };
    passwords::set_generic_password(STORE_SERVICE, &store_key(&id), value.as_bytes()).map_err(|e| format!("キーチェーンにしまえませんでした: {e}"))?;
    Ok(id)
}

fn touch(meta: &mut Meta, id: &str) {
    if let Some(a) = meta.accounts.iter_mut().find(|a| a.id == id) {
        a.last_used_at = now();
    }
}

fn view(app: &AppHandle, installed: bool) -> Result<View, String> {
    let meta = load_meta(app);
    let live = read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)?.and_then(|v| identity(&v));
    let accounts = meta
        .accounts
        .iter()
        .map(|a| AccountView {
            account: a.clone(),
            active: live.as_ref().is_some_and(|(e, m)| *e == a.email && *m == a.auth_method),
            plan: meta.plans.get(&plan_key(&a.email, &a.auth_method)).cloned(),
        })
        .collect::<Vec<_>>();
    Ok(View {
        installed,
        live: live.map(|(email, auth_method)| Live {
            saved: meta.accounts.iter().any(|a| a.email == email && a.auth_method == auth_method),
            plan: meta.plans.get(&plan_key(&email, &auth_method)).cloned(),
            email,
            auth_method,
        }),
        accounts,
    })
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

async fn agy_path(agents: &crate::agents::Agents) -> Option<PathBuf> {
    agents.find("agy").await
}

// ---- 画面から呼ぶもの ----

/// 登録してあるアカウントと、いまのサインイン
#[tauri::command]
pub async fn agy_accounts(app: AppHandle, agents: State<'_, crate::agents::Agents>) -> Result<View, String> {
    let installed = agy_path(&agents).await.is_some();
    blocking(move || view(&app, installed)).await
}

/// いまサインインしているアカウントを登録する
#[tauri::command]
pub async fn agy_account_save(app: AppHandle, agents: State<'_, crate::agents::Agents>) -> Result<View, String> {
    let installed = agy_path(&agents).await.is_some();
    blocking(move || {
        let _g = meta_lock();
        let live = read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)?.ok_or("Antigravity にサインインしていません。「アカウントを追加」からサインインしてください")?;
        let mut meta = load_meta(&app);
        let id = save_copy(&mut meta, &live)?;
        touch(&mut meta, &id);
        save_meta(&app, &meta)?;
        view(&app, installed)
    })
    .await
}

/// 登録したアカウントに切り替える。いまのアカウントの写しは、先に新しくしておく（あとで戻ってきたときのため）
#[tauri::command]
pub async fn agy_account_use(app: AppHandle, agents: State<'_, crate::agents::Agents>, id: String) -> Result<View, String> {
    let installed = agy_path(&agents).await.is_some();
    blocking(move || {
        let _g = meta_lock();
        let mut meta = load_meta(&app);
        if !meta.accounts.iter().any(|a| a.id == id) {
            return Err("そのアカウントは登録されていません".into());
        }
        if let Some(live) = read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)? {
            if identity(&live).is_some() {
                save_copy(&mut meta, &live)?;
            }
        }
        let value = read_copy(&id)?.ok_or("このアカウントのサインインが見つかりません。もう一度追加してください")?;
        write_live_at(LIVE_SERVICE, LIVE_ACCOUNT, &value)?;
        touch(&mut meta, &id);
        save_meta(&app, &meta)?;
        view(&app, installed)
    })
    .await
}

/// 登録を外す（Antigravity のサインインそのものはそのまま）
#[tauri::command]
pub async fn agy_account_remove(app: AppHandle, agents: State<'_, crate::agents::Agents>, id: String) -> Result<View, String> {
    let installed = agy_path(&agents).await.is_some();
    blocking(move || {
        let _g = meta_lock();
        let mut meta = load_meta(&app);
        match passwords::delete_generic_password(STORE_SERVICE, &store_key(&id)) {
            Ok(()) => {}
            Err(e) if e.code() == KC_NOT_FOUND => {}
            Err(e) => return Err(format!("キーチェーンから消せませんでした: {e}")),
        }
        meta.accounts.retain(|a| a.id != id);
        save_meta(&app, &meta)?;
        view(&app, installed)
    })
    .await
}

// ---- 別のアカウントを追加する（agy login --no-browser） ----
//
// agy の公式のサインインのうち、Google のふつうの画面を使うもの。
// 1. agy login --no-browser を起動すると、Google のサインインの URL が出る → ブラウザで開く
// 2. サインインすると、Google（antigravity.google の画面）にコードが出る → 画面に貼ってもらい、agy に渡す
// 3. 成功したら、新しいアカウントのサインインを写しとしてしまう
// いまのアカウントのサインインは、新しいサインインが成功するまで消さない（やめても、そのまま）。

/// 進んでいるサインイン
#[derive(Default)]
pub struct Login {
    running: tokio::sync::Mutex<Option<Pending>>,
}

struct Pending {
    child: tokio::process::Child,
    stdin: tokio::process::ChildStdin,
    /// agy が出した文（失敗したときの理由に使う）
    output: std::sync::Arc<std::sync::Mutex<Vec<String>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginStart {
    /// Google のサインインの URL（ブラウザで開く）
    url: String,
}

/// サインインを始める。いまのアカウントは先に登録しておく（新しいサインインで置き換わるため）
#[tauri::command]
pub async fn agy_login_start(app: AppHandle, agents: State<'_, crate::agents::Agents>, login: State<'_, Login>) -> Result<LoginStart, String> {
    let agy = agy_path(&agents)
        .await
        .ok_or("agy が見つかりません。ターミナルで curl -fsSL https://antigravity.google/cli/install.sh | bash を実行して入れてください")?;
    let path = agents.path_env().await;
    let mut slot = login.running.lock().await;
    if let Some(mut old) = slot.take() {
        let _ = old.child.start_kill();
    }
    blocking(move || {
        if let Some(v) = read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)? {
            if identity(&v).is_some() {
                let _g = meta_lock();
                let mut meta = load_meta(&app);
                save_copy(&mut meta, &v)?;
                save_meta(&app, &meta)?;
            }
        }
        Ok(())
    })
    .await?;
    let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
    let mut child = Command::new(&agy)
        .args(["login", "--no-browser"])
        .current_dir(&home)
        .env("PATH", &path)
        .env("NO_COLOR", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("agy を起動できませんでした: {e}"))?;
    let stdin = child.stdin.take().ok_or("agy につなげませんでした")?;
    let stdout = child.stdout.take().ok_or("agy につなげませんでした")?;
    let stderr = child.stderr.take().ok_or("agy につなげませんでした")?;
    let output = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    let tx = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));
    for stream in [Box::new(stdout) as Box<dyn tokio::io::AsyncRead + Unpin + Send>, Box::new(stderr)] {
        let out = output.clone();
        let tx = tx.clone();
        tauri::async_runtime::spawn(async move {
            let mut lines = BufReader::new(stream).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let t = line.trim().to_string();
                if t.starts_with("https://accounts.google.com/") {
                    if let Some(s) = tx.lock().ok().and_then(|mut g| g.take()) {
                        let _ = s.send(t.clone());
                    }
                }
                if let Ok(mut o) = out.lock() {
                    o.push(t);
                }
            }
        });
    }
    let url = match tokio::time::timeout(Duration::from_secs(30), rx).await {
        Ok(Ok(u)) => u,
        _ => {
            let _ = child.start_kill();
            let said = output.lock().map(|o| o.join(" ")).unwrap_or_default();
            return Err(format!("サインインの画面を用意できませんでした。{said}").trim().to_string());
        }
    };
    *slot = Some(Pending { child, stdin, output });
    Ok(LoginStart { url })
}

/// サインインしたあとに出たコードを agy に渡して、新しいアカウントを登録する
#[tauri::command]
pub async fn agy_login_finish(app: AppHandle, agents: State<'_, crate::agents::Agents>, login: State<'_, Login>, code: String) -> Result<View, String> {
    let code = code.trim().to_string();
    if code.is_empty() || code.len() > 4096 || code.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("コードの形が正しくありません。表示されたコードをそのまま貼り付けてください".into());
    }
    let mut pending = login.running.lock().await.take().ok_or("サインインが始まっていません。もう一度「アカウントを追加」を押してください")?;
    pending.stdin.write_all(format!("{code}\n").as_bytes()).await.map_err(|e| e.to_string())?;
    pending.stdin.flush().await.map_err(|e| e.to_string())?;
    let status = match tokio::time::timeout(Duration::from_secs(90), pending.child.wait()).await {
        Ok(Ok(s)) => s,
        _ => {
            let _ = pending.child.start_kill();
            return Err("サインインが終わりませんでした。もう一度試してください".into());
        }
    };
    if !status.success() {
        let said = pending.output.lock().map(|o| o.iter().filter(|l| l.starts_with("Error")).cloned().collect::<Vec<_>>().join(" ")).unwrap_or_default();
        let why = if said.contains("invalid_grant") || said.is_empty() {
            "コードがまちがっているか、古くなっています（コードは一度しか使えません）。「最初からやり直す」を押して、もう一度サインインしてください".to_string()
        } else {
            said
        };
        return Err(format!("サインインできませんでした。{why}"));
    }
    let installed = agy_path(&agents).await.is_some();
    blocking(move || {
        let _g = meta_lock();
        let v = read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)?.ok_or("サインインは終わりましたが、サインインの中身が見つかりませんでした")?;
        let mut meta = load_meta(&app);
        let id = save_copy(&mut meta, &v)?;
        touch(&mut meta, &id);
        save_meta(&app, &meta)?;
        view(&app, installed)
    })
    .await
}

/// サインインをやめる（いまのアカウントはそのまま）
#[tauri::command]
pub async fn agy_login_cancel(login: State<'_, Login>) -> Result<(), String> {
    if let Some(mut p) = login.running.lock().await.take() {
        let _ = p.child.start_kill();
        let _ = p.child.wait().await;
    }
    Ok(())
}

// ---- プラン（Google AI Pro など） ----
//
// agy にはプランを出すコマンドがない。ACP（agy acp）で authenticate を呼ぶと、返事の _meta.antigravity.tier にプランが入っている。
// サインインしていないときに authenticate を呼ぶと、ブラウザでサインインの画面（黒い画面）が開くので、
// 先に agy login --status でサインインしているか確かめ、個人の Google アカウント（consumer）のときだけ聞く。

fn home_dir() -> String {
    std::env::var("HOME").unwrap_or_else(|_| "/".into())
}

/// agy login --status：サインインしていれば true
async fn signed_in(agy: &std::path::Path, path: &str) -> bool {
    let status = Command::new(agy)
        .args(["login", "--status"])
        .current_dir(home_dir())
        .env("PATH", path)
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .status();
    matches!(tokio::time::timeout(Duration::from_secs(15), status).await, Ok(Ok(s)) if s.success())
}

async fn send_line(stdin: &mut tokio::process::ChildStdin, msg: serde_json::Value) -> Result<(), String> {
    stdin.write_all(format!("{msg}\n").as_bytes()).await.map_err(|e| e.to_string())?;
    stdin.flush().await.map_err(|e| e.to_string())
}

/// 番号 id の返事を待つ。途中で agy から頼まれたこと（ファイルの読み書きなど）は、できないと答える
async fn wait_reply<R: tokio::io::AsyncBufRead + Unpin>(lines: &mut tokio::io::Lines<R>, stdin: &mut tokio::process::ChildStdin, id: u64) -> Result<serde_json::Value, String> {
    while let Some(line) = lines.next_line().await.map_err(|e| e.to_string())? {
        let Ok(msg) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
        if msg.get("method").is_some() {
            if let Some(rid) = msg.get("id").filter(|v| !v.is_null()) {
                send_line(stdin, serde_json::json!({ "jsonrpc": "2.0", "id": rid, "error": { "code": -32601, "message": "Method not found" } })).await?;
            }
            continue;
        }
        if msg.get("id").and_then(|v| v.as_u64()) != Some(id) {
            continue;
        }
        if let Some(err) = msg.get("error") {
            return Err(err["message"].as_str().unwrap_or("agy がエラーを返しました").to_string());
        }
        return Ok(msg.get("result").cloned().unwrap_or(serde_json::Value::Null));
    }
    Err("agy が途中で止まりました".into())
}

/// authenticate の返事からプランを読む
fn tier_of(result: &serde_json::Value) -> Option<Plan> {
    let t = &result["_meta"]["antigravity"]["tier"];
    let name = t["name"].as_str()?.trim();
    if name.is_empty() || name.len() > 80 {
        return None;
    }
    Some(Plan { id: t["id"].as_str().unwrap_or("").trim().chars().take(80).collect(), name: name.to_string() })
}

/// いまサインインしているアカウントのプランを agy に聞く（サインインしていなければ None）
async fn read_tier(agy: &std::path::Path, path: &str) -> Result<Option<Plan>, String> {
    if !signed_in(agy, path).await {
        return Ok(None);
    }
    let mut child = Command::new(agy)
        .arg("acp")
        .current_dir(home_dir())
        .env("PATH", path)
        .env("NO_COLOR", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("agy を起動できませんでした: {e}"))?;
    let mut stdin = child.stdin.take().ok_or("agy につなげませんでした")?;
    let stdout = child.stdout.take().ok_or("agy につなげませんでした")?;
    let mut lines = BufReader::new(stdout).lines();
    let work = async {
        send_line(&mut stdin, serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": 1,
            "clientCapabilities": { "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false },
            "clientInfo": { "name": "mac-agent-app", "title": "Agent", "version": "0.1.0" }
        } }))
        .await?;
        let init = wait_reply(&mut lines, &mut stdin, 1).await?;
        // プランを教えてくれない agy なら、authenticate は呼ばない
        if init["agentCapabilities"]["_meta"]["antigravity"]["tier"] != serde_json::Value::Bool(true) {
            return Ok(None);
        }
        send_line(&mut stdin, serde_json::json!({ "jsonrpc": "2.0", "id": 2, "method": "authenticate", "params": { "methodId": "oauth-personal" } })).await?;
        Ok::<_, String>(tier_of(&wait_reply(&mut lines, &mut stdin, 2).await?))
    };
    let out = tokio::time::timeout(Duration::from_secs(25), work).await;
    let _ = child.start_kill();
    let _ = child.wait().await;
    out.unwrap_or_else(|_| Err("プランを読めませんでした（時間切れ）".into()))
}

/// いまのアカウントのプランを確かめて、しまう。確かめている間にアカウントが替わったら、しまわない
#[tauri::command]
pub async fn agy_plan(app: AppHandle, agents: State<'_, crate::agents::Agents>) -> Result<View, String> {
    let Some(agy) = agy_path(&agents).await else {
        return blocking(move || view(&app, false)).await;
    };
    let path = agents.path_env().await;
    let before = blocking(|| Ok(read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)?.and_then(|v| identity(&v)))).await?;
    if let Some((email, method)) = before.filter(|(_, m)| m == "consumer") {
        if let Some(plan) = read_tier(&agy, &path).await? {
            let app = app.clone();
            blocking(move || {
                let _g = meta_lock();
                let after = read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)?.and_then(|v| identity(&v));
                if after.as_ref() == Some(&(email.clone(), method.clone())) {
                    let mut meta = load_meta(&app);
                    if meta.plans.get(&plan_key(&email, &method)) != Some(&plan) {
                        meta.plans.insert(plan_key(&email, &method), plan);
                        save_meta(&app, &meta)?;
                    }
                }
                Ok(())
            })
            .await?;
        }
    }
    blocking(move || view(&app, true)).await
}

// ---- 使用量（agy usage --json） ----
//
// Antigravity の残りの量は、モデルのグループ（Gemini のモデル・Claude と GPT のモデル）ごとに、
// 5 時間の枠と 1 週間の枠がある。agy usage --json がそのまま教えてくれる。

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct UsageBucket {
    #[serde(default)]
    id: String,
    #[serde(default)]
    name: String,
    /// weekly・5h
    #[serde(default)]
    window: String,
    /// 残りの割合（0〜1）
    remaining_fraction: f64,
    #[serde(default)]
    reset_time: Option<String>,
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct UsageGroup {
    /// Gemini Models・Claude and GPT models
    name: String,
    /// グループに入っているモデル
    #[serde(default)]
    description: String,
    #[serde(default)]
    buckets: Vec<UsageBucket>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    /// どのアカウントの量か
    email: Option<String>,
    groups: Vec<UsageGroup>,
}

/// agy usage --json の出力から、グループごとの残りの量を読む
fn parse_usage(stdout: &str) -> Result<Vec<UsageGroup>, String> {
    let start = stdout.find('{').ok_or("agy usage の出力を読めませんでした")?;
    let v: serde_json::Value = serde_json::Deserializer::from_str(&stdout[start..])
        .into_iter::<serde_json::Value>()
        .next()
        .ok_or("agy usage の出力を読めませんでした")?
        .map_err(|_| "agy usage の出力を読めませんでした".to_string())?;
    if let Some(s) = v["status"].as_str().filter(|s| *s != "SUCCESS") {
        let why = v["response"].as_str().unwrap_or(s).trim().chars().take(300).collect::<String>();
        return Err(format!("使用量を読めませんでした: {why}"));
    }
    let mut groups: Vec<UsageGroup> = serde_json::from_value(v["command"]["data"]["groups"].clone()).map_err(|_| "agy usage の出力の形が変わっていて、読めませんでした".to_string())?;
    for g in &mut groups {
        g.buckets.retain(|b| b.remaining_fraction.is_finite());
        for b in &mut g.buckets {
            b.remaining_fraction = b.remaining_fraction.clamp(0.0, 1.0);
        }
    }
    Ok(groups)
}

/// いまのアカウントの残りの量
#[tauri::command]
pub async fn agy_usage(agents: State<'_, crate::agents::Agents>) -> Result<Usage, String> {
    let agy = agy_path(&agents)
        .await
        .ok_or("agy が見つかりません。ターミナルで curl -fsSL https://antigravity.google/cli/install.sh | bash を実行して入れてください")?;
    let path = agents.path_env().await;
    if !signed_in(&agy, &path).await {
        return Err("Antigravity にサインインしていません。設定の「プロバイダー」で、Antigravity の「アカウントを追加」からサインインしてください".into());
    }
    let run = Command::new(&agy)
        .args(["usage", "--json"])
        .current_dir(home_dir())
        .env("PATH", &path)
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .output();
    let out = match tokio::time::timeout(Duration::from_secs(40), run).await {
        Ok(Ok(o)) => o,
        Ok(Err(e)) => return Err(format!("agy を起動できませんでした: {e}")),
        Err(_) => return Err("使用量を読めませんでした（時間切れ）".into()),
    };
    let groups = parse_usage(&String::from_utf8_lossy(&out.stdout))?;
    let email = blocking(|| Ok(read_live_at(LIVE_SERVICE, LIVE_ACCOUNT)?.and_then(|v| identity(&v)).map(|(e, _)| e))).await.unwrap_or(None);
    Ok(Usage { email, groups })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_plan_and_usage() {
        let auth = serde_json::json!({ "_meta": { "antigravity": { "tier": { "name": "Google AI Pro", "id": "g1-pro-tier", "upgradeUri": "https://x" } } } });
        assert_eq!(tier_of(&auth), Some(Plan { id: "g1-pro-tier".into(), name: "Google AI Pro".into() }));
        assert_eq!(tier_of(&serde_json::json!({})), None);

        let out = r#"{"status":"SUCCESS","response":"x","command":{"name":"usage","data":{"groups":[
            {"name":"Gemini Models","description":"Models within this group: Gemini 4 Neon","buckets":[
                {"id":"gemini-weekly","name":"Weekly Limit Remaining","window":"weekly","remaining_fraction":0.99,"reset_time":"2026-12-25T10:31:58Z"},
                {"id":"gemini-5h","name":"Five Hour Limit Remaining","window":"5h","remaining_fraction":1.2}]},
            {"name":"Claude and GPT models","buckets":[{"id":"3p-5h","window":"5h","remaining_fraction":0}]}]}}}"#;
        let g = parse_usage(out).unwrap();
        assert_eq!(g.len(), 2);
        assert_eq!(g[0].buckets[0].reset_time.as_deref(), Some("2026-12-25T10:31:58Z"));
        assert_eq!(g[0].buckets[1].remaining_fraction, 1.0);
        assert_eq!(g[1].buckets[0].remaining_fraction, 0.0);
        let json = serde_json::to_value(&g[0].buckets[0]).unwrap();
        assert_eq!(json["remainingFraction"], 0.99);
        assert_eq!(json["resetTime"], "2026-12-25T10:31:58Z");
        assert!(parse_usage(r#"{"status":"ERROR","response":"not signed in"}"#).unwrap_err().contains("not signed in"));
        assert!(parse_usage("nothing").is_err());
    }

    /// 本物の agy で、プランと使用量を読む（サインインした Mac で cargo test -- --ignored real_agy）
    #[test]
    #[ignore]
    fn real_agy() {
        let agy = PathBuf::from(format!("{}/.local/bin/agy", home_dir()));
        let path = format!("{}/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin", home_dir());
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let plan = rt.block_on(read_tier(&agy, &path)).unwrap();
        println!("plan: {plan:?}");
        assert!(plan.is_some_and(|p| p.name.starts_with("Google AI")));
        let out = std::process::Command::new(&agy).args(["usage", "--json"]).env("PATH", &path).output().unwrap();
        let groups = parse_usage(&String::from_utf8_lossy(&out.stdout)).unwrap();
        println!("groups: {groups:?}");
        assert!(groups.iter().any(|g| g.name == "Gemini Models") && groups.iter().all(|g| !g.buckets.is_empty()));
    }

    fn sample(email: &str) -> String {
        let doc = serde_json::json!({ "token": { "access_token": "a", "token_type": "Bearer", "refresh_token": "r", "expiry": "2030-01-01T00:00:00Z" }, "auth_method": "consumer", "unified": true, "id_token_email": email, "writer_id": "w" });
        format!("go-keyring-base64:{}", base64::engine::general_purpose::STANDARD.encode(doc.to_string()))
    }

    #[test]
    fn reads_identity_without_using_the_token() {
        assert_eq!(identity(&sample("User@Example.com")), Some(("user@example.com".into(), "consumer".into())));
        assert_eq!(identity("go-keyring-base64:!!!"), None);
        assert_eq!(identity("plain text"), None);
        assert!(valid_value(&sample("a@b.c")));
        assert!(!valid_value("has space"));
        assert!(!valid_value("quote\"d"));
    }

    /// 本物の Antigravity の項目ではなく、試し用の名前の項目で、読み書きと削除を確かめる
    #[test]
    fn security_round_trip_on_a_test_item() {
        let (svc, acct) = ("mac-agent-app-selftest", "agy-test");
        let _ = delete_live_at(svc, acct);
        assert_eq!(read_live_at(svc, acct).unwrap(), None);
        let one = sample("one@example.com");
        let two = sample("two@example.com");
        write_live_at(svc, acct, &one).unwrap();
        assert_eq!(read_live_at(svc, acct).unwrap().as_deref(), Some(one.as_str()));
        write_live_at(svc, acct, &two).unwrap();
        assert_eq!(read_live_at(svc, acct).unwrap().as_deref(), Some(two.as_str()));
        assert!(write_live_at(svc, acct, "bad value with spaces").is_err());
        delete_live_at(svc, acct).unwrap();
        assert_eq!(read_live_at(svc, acct).unwrap(), None);
    }
}
