// 画面に用意した「PDF 用の見た目」（src/components/agent/PrintView.tsx）を、A4 の PDF にして保存する。
// Mac の印刷の仕組み（NSPrintOperation）で「ファイルに保存」を選んだのと同じことを、印刷の画面を出さずに行う。

use std::{
    path::PathBuf,
    time::{Duration, Instant},
};

use tauri::WebviewWindow;

/// 保存先を確かめてから、PDF を作る。できあがる（ファイルの大きさが落ち着く）まで待つ
#[tauri::command]
pub async fn pdf_save(window: WebviewWindow, path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    let is_pdf = target.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
    if !target.is_absolute() || !is_pdf {
        return Err("保存先が正しくありません（.pdf の場所を選んでください）".into());
    }
    if !target.parent().is_some_and(|d| d.is_dir()) {
        return Err("保存先のフォルダが見つかりません".into());
    }
    // 上書きを選んだときは、前のファイルを先に消す（新しいファイルができたことがわかるように）
    if target.exists() {
        std::fs::remove_file(&target).map_err(|e| format!("前のファイルを消せませんでした: {e}"))?;
    }
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let p = path.clone();
    window
        .with_webview(move |wv| {
            let _ = tx.send(start(wv, &p));
        })
        .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|_| "PDF を作り始められませんでした".to_string())??;

    let began = Instant::now();
    let (mut last, mut steady) = (0u64, 0u8);
    loop {
        tokio::time::sleep(Duration::from_millis(200)).await;
        if let Ok(meta) = std::fs::metadata(&target) {
            let size = meta.len();
            if size > 0 && size == last {
                steady += 1;
                if steady >= 2 {
                    return Ok(());
                }
            } else {
                steady = 0;
            }
            last = size;
        }
        if began.elapsed() > Duration::from_secs(90) {
            return Err("PDF を作れませんでした（時間がかかりすぎました）".into());
        }
    }
}

#[cfg(target_os = "macos")]
fn start(wv: tauri::webview::PlatformWebview, path: &str) -> Result<(), String> {
    use objc2::runtime::AnyObject;
    use objc2_app_kit::{NSPrintInfo, NSPrintJobSavingURL, NSPrintSaveJob, NSPrintingPaginationMode, NSWindow};
    use objc2_foundation::{NSCopying, NSSize, NSString, NSURL};
    use objc2_web_kit::WKWebView;

    // SAFETY: Tauri から渡される WKWebView と NSWindow のポインタ。この関数はメインスレッドで呼ばれる
    unsafe {
        let webview = &*(wv.inner() as *const WKWebView);
        let window = &*(wv.ns_window() as *const NSWindow);
        // 共有の設定は変えずに、写しを使う
        let info = NSPrintInfo::sharedPrintInfo().copy();
        info.setPaperSize(NSSize::new(595.28, 841.89)); // A4
        info.setTopMargin(42.0);
        info.setBottomMargin(42.0);
        info.setLeftMargin(46.0);
        info.setRightMargin(46.0);
        info.setHorizontalPagination(NSPrintingPaginationMode::Fit);
        info.setVerticalPagination(NSPrintingPaginationMode::Automatic);
        info.setHorizontallyCentered(false);
        info.setVerticallyCentered(false);
        info.setJobDisposition(NSPrintSaveJob);
        let url = NSURL::fileURLWithPath(&NSString::from_str(path));
        let value: &AnyObject = url.as_ref();
        info.dictionary().insert(NSPrintJobSavingURL, value);

        let op = webview.printOperationWithPrintInfo(&info);
        op.setShowsPrintPanel(false);
        op.setShowsProgressPanel(false);
        // 大きさを渡さないと、白紙になることがある
        if let Some(view) = op.view() {
            view.setFrame(webview.bounds());
        }
        op.runOperationModalForWindow_delegate_didRunSelector_contextInfo(window, None, None, std::ptr::null_mut());
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn start(_wv: tauri::webview::PlatformWebview, _path: &str) -> Result<(), String> {
    Err("PDF の保存は Mac でだけ使えます".into())
}
