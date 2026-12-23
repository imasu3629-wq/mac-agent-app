// 本物のモデルにつなぐときは、APIキーを画面側(JS)に置かず、
// ここに #[tauri::command] を作って Rust 側から API を呼ぶのが安全です。

mod agents;
mod agy;
mod api;
mod attach;
mod pdf;
mod preview;

use std::{fs, path::PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Runtime, WebviewWindow};

/// 画面の大きさ（拡大率）の範囲。画面側の選択肢（src/lib/settings.ts）もこの中に収める
const MIN_SCALE: f64 = 0.8;
const MAX_SCALE: f64 = 1.6;
const SETTINGS_FILE: &str = "ui-settings.json";

#[derive(Serialize, Deserialize)]
struct UiSettings {
    ui_scale: f64,
}

fn settings_path<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(SETTINGS_FILE))
}

/// 保存してある拡大率。ファイルがない・壊れているときは 1.0（標準）
fn saved_scale<R: Runtime>(app: &AppHandle<R>) -> f64 {
    settings_path(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str::<UiSettings>(&text).ok())
        .map(|s| s.ui_scale)
        .filter(|v| v.is_finite())
        .map(|v| v.clamp(MIN_SCALE, MAX_SCALE))
        .unwrap_or(1.0)
}

/// 画面全体の大きさを変えて保存する。Safari の ⌘＋ と同じ仕組み（WKWebView の pageZoom）
#[tauri::command]
fn set_ui_scale(app: AppHandle, window: WebviewWindow, scale: f64) -> Result<f64, String> {
    if !scale.is_finite() {
        return Err("大きさの値が正しくありません".into());
    }
    let scale = scale.clamp(MIN_SCALE, MAX_SCALE);
    window.set_zoom(scale).map_err(|e| e.to_string())?;
    if let Some(path) = settings_path(&app) {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let text =
            serde_json::to_string(&UiSettings { ui_scale: scale }).map_err(|e| e.to_string())?;
        fs::write(path, text).map_err(|e| e.to_string())?;
    }
    Ok(scale)
}

/// 今の拡大率（起動時に画面側の値と食い違っていないか確かめる用）
#[tauri::command]
fn get_ui_scale(app: AppHandle) -> f64 {
    saved_scale(&app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // AI エージェント（Claude Code・Codex・Gemini CLI・Copilot CLI・Kiro CLI・Devin）を動かす（src/agents.rs）
        .manage(agents::Agents::default())
        // API キーで使う AI とカスタム API（src/api.rs）。キーはキーチェーンに入れる
        .manage(api::Api::default())
        // 3D モデルのプレビュー（src/preview.rs）。決まった種類のファイルだけを画面に渡す
        .manage(preview::Preview::default())
        // Antigravity のアカウントの追加（src/agy.rs）
        .manage(agy::Login::default())
        .register_asynchronous_uri_scheme_protocol(preview::SCHEME, preview::handle)
        .invoke_handler(tauri::generate_handler![
            set_ui_scale,
            get_ui_scale,
            agents::agent_start,
            agents::agent_send,
            agents::agent_stop,
            agents::agent_default_cwd,
            agents::agent_check_cwd,
            api::api_connect,
            api::api_connect_custom,
            api::api_models,
            api::api_disconnect,
            api::api_chat,
            api::api_cancel,
            preview::preview_info,
            attach::attach_read,
            pdf::pdf_save,
            agy::agy_accounts,
            agy::agy_account_save,
            agy::agy_account_use,
            agy::agy_account_remove,
            agy::agy_login_start,
            agy::agy_login_finish,
            agy::agy_login_cancel,
            agy::agy_plan,
            agy::agy_usage
        ])
        .setup(|app| {
            // 画面が出る前に、前回の大きさに合わせておく（標準の大きさで一瞬表示されるのを防ぐ）
            let scale = saved_scale(app.handle());
            if (scale - 1.0).abs() > 1e-6 {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_zoom(scale);
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");
    app.run(|app, event| {
        // アプリを閉じるときは、動いている AI も止める
        if let tauri::RunEvent::Exit = event {
            agents::stop_all(app);
        }
    });
}
