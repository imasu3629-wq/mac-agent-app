// この Mac に入っている AI（Claude Code と Codex）を動かす。
//
// どちらも ACP（Agent Client Protocol）の公式の変換ツールを通して動かし、
// 1行に1つの JSON（JSON-RPC 2.0）を標準入力・標準出力でやりとりする。
// やりとりの中身（会話の始め方、許可の答え方など）は画面側（src/lib/acp.ts）が受け持ち、
// ここでは「決まった変換ツールを起動する」「行をそのまま受け渡す」「止める」だけをする。
//
// 安全のため、画面側から起動できるのは下の AGENTS にあるものだけ。任意のコマンドは実行できない。

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        atomic::{AtomicU32, Ordering},
        Arc,
    },
    time::Duration,
};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, Command},
    sync::{Mutex, OnceCell},
};

/// 起動してよい変換ツール。版を固定して、知らないうちに中身が変わらないようにする
const AGENTS: &[(&str, &str)] = &[
    ("claude", "@agentclientprotocol/claude-agent-acp@0.118.0"),
    ("codex", "@agentclientprotocol/codex-acp@2.16.0"),
];

/// 画面へ送る知らせ
#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AgentOutput {
    /// 変換ツールが標準出力に書いた1行（JSON-RPC のメッセージ）
    Line { line: String },
    /// 標準エラー出力の1行（うまく動かないときの手がかり）
    Log { line: String },
    /// 終わった。code は終了コード（止めたときなどは null）
    Exit { code: Option<i32> },
}

struct Running {
    stdin: Mutex<ChildStdin>,
    child: Mutex<Child>,
}

#[derive(Default)]
pub struct Agents {
    next_id: AtomicU32,
    running: Mutex<HashMap<u32, Arc<Running>>>,
    path: OnceCell<String>,
}

/// Finder から開いたアプリは、ターミナルと違って PATH が短い（node や npx が見つからない）。
/// ログインシェルに PATH を聞いて、ターミナルと同じ場所からコマンドを探せるようにする。
async fn login_path() -> String {
    let fallback = {
        let home = std::env::var("HOME").unwrap_or_default();
        format!("{home}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
    };
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let ask = Command::new(&shell)
        .args(["-ilc", "printf '__PATH__%s__PATH__' \"$PATH\""])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .output();
    // 設定ファイルが重いシェルでも、待ちすぎないようにする
    match tokio::time::timeout(Duration::from_secs(8), ask).await {
        Ok(Ok(out)) => {
            let text = String::from_utf8_lossy(&out.stdout);
            match text.split("__PATH__").nth(1) {
                Some(p) if !p.is_empty() => format!("{p}:{fallback}"),
                _ => fallback,
            }
        }
        _ => fallback,
    }
}

fn find_in(path: &str, name: &str) -> Option<PathBuf> {
    path.split(':')
        .filter(|d| !d.is_empty())
        .map(|d| Path::new(d).join(name))
        .find(|p| p.is_file())
}

/// 変換ツールを起動する。返す番号で、あとから送る・止める
#[tauri::command]
pub async fn agent_start(
    agents: State<'_, Agents>,
    kind: String,
    on_output: Channel<AgentOutput>,
) -> Result<u32, String> {
    let package = AGENTS
        .iter()
        .find(|(k, _)| *k == kind)
        .map(|(_, p)| *p)
        .ok_or_else(|| format!("知らないエージェントです: {kind}"))?;
    let path = agents.path.get_or_init(login_path).await.clone();
    let npx = find_in(&path, "npx").ok_or(
        "npx が見つかりません。Node.js（22 以上）を入れて、ターミナルで npx が使えるか確かめてください。",
    )?;
    let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());

    let mut cmd = Command::new(npx);
    cmd.args(["--yes", package])
        .current_dir(&home)
        .env("PATH", &path)
        .env("NO_COLOR", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // 止めるときに、変換ツールが立ち上げたものもまとめて止められるよう、別のグループにする
        .process_group(0)
        .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| format!("起動できませんでした: {e}"))?;
    let stdin = child.stdin.take().ok_or("標準入力をつなげませんでした")?;
    let stdout = child.stdout.take().ok_or("標準出力をつなげませんでした")?;
    let stderr = child.stderr.take().ok_or("標準エラー出力をつなげませんでした")?;

    let id = agents.next_id.fetch_add(1, Ordering::Relaxed) + 1;
    let running = Arc::new(Running { stdin: Mutex::new(stdin), child: Mutex::new(child) });
    agents.running.lock().await.insert(id, running.clone());

    // 出てきた行をそのまま画面へ送る。標準出力が閉じたら（＝終わったら）終了を知らせる
    let out = on_output.clone();
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if out.send(AgentOutput::Line { line }).is_err() {
                break;
            }
        }
        let code = running.child.lock().await.wait().await.ok().and_then(|s| s.code());
        let _ = out.send(AgentOutput::Exit { code });
    });
    let log = on_output;
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if log.send(AgentOutput::Log { line }).is_err() {
                break;
            }
        }
    });
    Ok(id)
}

/// 1行（JSON-RPC のメッセージ）を変換ツールへ送る
#[tauri::command]
pub async fn agent_send(agents: State<'_, Agents>, id: u32, line: String) -> Result<(), String> {
    if line.contains('\n') {
        return Err("1回に送れるのは1行だけです".into());
    }
    let running = agents.running.lock().await.get(&id).cloned().ok_or("もう動いていません")?;
    let mut stdin = running.stdin.lock().await;
    stdin.write_all(line.as_bytes()).await.map_err(|e| e.to_string())?;
    stdin.write_all(b"\n").await.map_err(|e| e.to_string())?;
    stdin.flush().await.map_err(|e| e.to_string())
}

fn kill_group(child: &Child) {
    if let Some(pid) = child.id() {
        // process_group(0) で作ったグループごと止める（npx の下で動く node や codex も一緒に）
        unsafe {
            libc::killpg(pid as i32, libc::SIGTERM);
        }
    }
}

/// 変換ツールを止める
#[tauri::command]
pub async fn agent_stop(agents: State<'_, Agents>, id: u32) -> Result<(), String> {
    if let Some(running) = agents.running.lock().await.remove(&id) {
        let mut child = running.child.lock().await;
        kill_group(&child);
        // 3秒たっても終わらなければ、強く止める
        if tokio::time::timeout(Duration::from_secs(3), child.wait()).await.is_err() {
            let _ = child.start_kill();
        }
    }
    Ok(())
}

/// 作業フォルダの最初の値（~/Documents/Agent）。なければ作る
#[tauri::command]
pub fn agent_default_cwd(app: AppHandle) -> Result<String, String> {
    let dir = app.path().document_dir().map_err(|e| e.to_string())?.join("Agent");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

/// 選ばれた作業フォルダが本当にあるフォルダか確かめる
#[tauri::command]
pub fn agent_check_cwd(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    if !p.is_absolute() {
        return Err("フォルダの場所が正しくありません".into());
    }
    let real = p.canonicalize().map_err(|_| "フォルダが見つかりません".to_string())?;
    if !real.is_dir() {
        return Err("フォルダではありません".into());
    }
    Ok(real.to_string_lossy().into_owned())
}

/// アプリを閉じるときに、動いている変換ツールをすべて止める
pub fn stop_all(app: &AppHandle) {
    let agents = app.state::<Agents>();
    if let Ok(map) = agents.running.try_lock() {
        for running in map.values() {
            if let Ok(child) = running.child.try_lock() {
                kill_group(&child);
            }
        }
    };
}
