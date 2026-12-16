// プレビュー（3D モデルと PDF）。画面が、Mac の中のファイルを読めるようにする。
//
// - 読めるのは 3D モデル（glb / gltf / stl / obj / ply / 3mf）と PDF、モデルの付属ファイル（.bin・.mtl・画像）だけ
// - モデルは、ホームフォルダか一時フォルダの中にあるものだけ開ける
// - 付属ファイルは、開いたモデルと同じフォルダ（とその下）にあるものだけ読める
// - 画面へは agent-preview://localhost/<パス> で渡す。three.js が付属ファイルを相対パスでそのまま読みに来られる

use std::{
    fs,
    path::{Component, Path, PathBuf},
    sync::Mutex,
    time::UNIX_EPOCH,
};

use percent_encoding::{percent_decode_str, utf8_percent_encode, AsciiSet, NON_ALPHANUMERIC};
use serde::Serialize;
use tauri::{
    http::{header, Request, Response, StatusCode},
    Manager, Runtime, State, UriSchemeContext, UriSchemeResponder,
};

pub const SCHEME: &str = "agent-preview";
const MODEL_EXTS: &[&str] = &["glb", "gltf", "stl", "obj", "ply", "3mf", "pdf"];
const COMPANION_EXTS: &[&str] = &["bin", "mtl", "png", "jpg", "jpeg", "webp", "ktx2", "gif", "bmp", "avif"];
/// これより大きいファイルは開かない（メモリに読み込むため）
const MAX_BYTES: u64 = 512 * 1024 * 1024;
/// 覚えておくフォルダの数
const MAX_ROOTS: usize = 64;
/// URL の中で、そのまま残す文字（それ以外は % で書く）
const SEGMENT: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'~');

/// これまでに開いたモデルのフォルダ。付属ファイルはこの中からだけ読める
#[derive(Default)]
pub struct Preview {
    roots: Mutex<Vec<PathBuf>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    path: String,
    name: String,
    ext: String,
    size: u64,
    /// 最後に変わった時刻（ミリ秒）。作り直されたら別の URL になるよう、URL にも付ける
    modified: u64,
    url: String,
}

fn ext_of(p: &Path) -> String {
    p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

/// モデルを開いてよい場所：ホームフォルダと一時フォルダ
fn allowed_bases() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        out.push(home);
    }
    out.push(PathBuf::from("/tmp"));
    out.push(std::env::temp_dir());
    out.into_iter().filter_map(|p| fs::canonicalize(p).ok()).collect()
}

/// パスを URL にする。区切りの「/」は残し、名前のところだけを % で書く
fn url_for(path: &Path, modified: u64) -> String {
    let parts: Vec<String> = path
        .components()
        .filter_map(|c| match c {
            Component::Normal(s) => Some(utf8_percent_encode(&s.to_string_lossy(), SEGMENT).to_string()),
            _ => None,
        })
        .collect();
    format!("{SCHEME}://localhost/{}?v={modified}", parts.join("/"))
}

/// 3D モデルのファイルを確かめて、画面で開くための URL を返す
#[tauri::command]
pub async fn preview_info(state: State<'_, Preview>, path: String) -> Result<ModelInfo, String> {
    let given = PathBuf::from(&path);
    let name = given.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| path.clone());
    if !given.is_absolute() {
        return Err(format!("場所がわかりません: {path}"));
    }
    if !MODEL_EXTS.contains(&ext_of(&given).as_str()) {
        return Err(format!("{name} はプレビューで開けません（開けるのは 3D モデルの glb・gltf・stl・obj・ply・3mf と PDF）"));
    }
    let real = fs::canonicalize(&given).map_err(|_| format!("{name} が見つかりません"))?;
    // シンボリックリンクの先も含めて、拡張子と場所を確かめ直す
    let ext = ext_of(&real);
    if !MODEL_EXTS.contains(&ext.as_str()) {
        return Err(format!("{name} はプレビューで開けません"));
    }
    if !allowed_bases().iter().any(|b| real.starts_with(b)) {
        return Err(format!("{name} はホームフォルダの外にあるので開けません"));
    }
    let meta = fs::metadata(&real).map_err(|e| format!("{name} を読めません: {e}"))?;
    if !meta.is_file() {
        return Err(format!("{name} はファイルではありません"));
    }
    if meta.len() > MAX_BYTES {
        return Err(format!("{name} は大きすぎて開けません（512 MB まで）"));
    }
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    if let Some(dir) = real.parent() {
        let mut roots = state.roots.lock().map_err(|e| e.to_string())?;
        if !roots.iter().any(|r| r == dir) {
            roots.push(dir.to_path_buf());
            if roots.len() > MAX_ROOTS {
                roots.remove(0);
            }
        }
    }
    Ok(ModelInfo {
        name: real.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(name),
        url: url_for(&real, modified),
        path: real.to_string_lossy().to_string(),
        ext,
        size: meta.len(),
        modified,
    })
}

fn content_type(ext: &str) -> &'static str {
    match ext {
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        "stl" => "model/stl",
        "obj" => "model/obj",
        "mtl" => "model/mtl",
        "3mf" => "model/3mf",
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "ktx2" => "image/ktx2",
        _ => "application/octet-stream",
    }
}

fn reply(status: StatusCode, body: Vec<u8>, kind: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, kind)
        .header(header::CONTENT_LENGTH, body.len())
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "no-store")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

fn refuse(status: StatusCode, why: &str) -> Response<Vec<u8>> {
    reply(status, why.as_bytes().to_vec(), "text/plain; charset=utf-8")
}

/// agent-preview://localhost/... の中身を返す。決まった種類のファイルを、開いたモデルのフォルダからだけ
fn serve(roots: Vec<PathBuf>, uri_path: &str) -> Response<Vec<u8>> {
    let mut path = PathBuf::from("/");
    for part in uri_path.split('/').filter(|s| !s.is_empty()) {
        let Ok(name) = percent_decode_str(part).decode_utf8() else {
            return refuse(StatusCode::BAD_REQUEST, "bad path");
        };
        if name == "." || name == ".." || name.contains('/') {
            return refuse(StatusCode::BAD_REQUEST, "bad path");
        }
        path.push(name.as_ref());
    }
    let Ok(real) = fs::canonicalize(&path) else {
        return refuse(StatusCode::NOT_FOUND, "not found");
    };
    let ext = ext_of(&real);
    if !MODEL_EXTS.contains(&ext.as_str()) && !COMPANION_EXTS.contains(&ext.as_str()) {
        return refuse(StatusCode::FORBIDDEN, "this kind of file is not served");
    }
    if !roots.iter().any(|r| real.starts_with(r)) {
        return refuse(StatusCode::FORBIDDEN, "outside of opened model folders");
    }
    match fs::metadata(&real) {
        Ok(m) if m.is_file() && m.len() <= MAX_BYTES => {}
        Ok(_) => return refuse(StatusCode::FORBIDDEN, "not a file or too large"),
        Err(_) => return refuse(StatusCode::NOT_FOUND, "not found"),
    }
    match fs::read(&real) {
        Ok(bytes) => reply(StatusCode::OK, bytes, content_type(&ext)),
        Err(_) => refuse(StatusCode::NOT_FOUND, "not found"),
    }
}

/// 画面からの読み込みに答える。ファイルを読む間、画面が固まらないよう別のスレッドで読む
pub fn handle<R: Runtime>(ctx: UriSchemeContext<'_, R>, request: Request<Vec<u8>>, responder: UriSchemeResponder) {
    let roots = ctx
        .app_handle()
        .state::<Preview>()
        .roots
        .lock()
        .map(|r| r.clone())
        .unwrap_or_default();
    let uri_path = request.uri().path().to_string();
    tauri::async_runtime::spawn_blocking(move || responder.respond(serve(roots, &uri_path)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_keeps_slashes_and_encodes_names() {
        let u = url_for(Path::new("/Users/a/3D モデル/家 #1.glb"), 5);
        assert_eq!(u, "agent-preview://localhost/Users/a/3D%20%E3%83%A2%E3%83%87%E3%83%AB/%E5%AE%B6%20%231.glb?v=5");
    }

    #[test]
    fn serves_only_allowed_files_inside_roots() {
        let dir = std::env::temp_dir().join(format!("agent-preview-test-{}", std::process::id()));
        let sub = dir.join("tex");
        fs::create_dir_all(&sub).unwrap();
        fs::write(dir.join("a.stl"), b"solid a\nendsolid a\n").unwrap();
        fs::write(sub.join("t.png"), b"png").unwrap();
        fs::write(dir.join("secret.txt"), b"nope").unwrap();
        let root = fs::canonicalize(&dir).unwrap();
        let enc = |p: &Path| url_for(p, 0).trim_start_matches("agent-preview://localhost").split('?').next().unwrap().to_string();

        let ok = serve(vec![root.clone()], &enc(&root.join("a.stl")));
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.body(), b"solid a\nendsolid a\n");
        assert_eq!(serve(vec![root.clone()], &enc(&root.join("tex/t.png"))).status(), StatusCode::OK);
        // 種類が違うものは出さない
        assert_eq!(serve(vec![root.clone()], &enc(&root.join("secret.txt"))).status(), StatusCode::FORBIDDEN);
        // 開いていないフォルダのものは出さない
        assert_eq!(serve(vec![root.join("tex")], &enc(&root.join("a.stl"))).status(), StatusCode::FORBIDDEN);
        assert_eq!(serve(vec![], &enc(&root.join("a.stl"))).status(), StatusCode::FORBIDDEN);
        // .. で外へ出ることはできない
        let up = format!("{}/tex/%2E%2E/a.stl", enc(&root));
        assert_eq!(serve(vec![root.join("tex")], &up).status(), StatusCode::BAD_REQUEST);
        assert_eq!(serve(vec![root.clone()], &format!("{}/nothing.glb", enc(&root))).status(), StatusCode::NOT_FOUND);
        fs::remove_dir_all(&dir).unwrap();
    }
}
