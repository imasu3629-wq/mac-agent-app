// 会話に添えたフォルダやファイルの中身を読む。
// ファイルを自分で開けない AI（DeepSeek）に、中身を文章として渡すために使う。
//
// - 読むのはホームフォルダか一時フォルダの中だけ
// - 文字のファイルだけ（画像やアプリなどは名前だけ一覧に出す）
// - 秘密が入りやすいもの（.env・鍵・隠しファイルなど）と、依存パッケージのフォルダは読まない
// - 1つのファイルは 64 KB、全部で 400 KB まで

use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

use serde::Serialize;

const PER_FILE: usize = 64 * 1024;
const TOTAL: usize = 400 * 1024;
const MAX_LISTED: usize = 400;
const MAX_DEPTH: usize = 8;
/** 中を見ないフォルダ（大きすぎるか、作り直せるもの） */
const SKIP_DIRS: &[&str] = &[
    "node_modules", "target", "dist", "build", "out", "coverage", "__pycache__", "venv", "Pods", "DerivedData",
];
/** 秘密が入りやすいファイル */
const SECRET_EXTS: &[&str] = &["pem", "key", "p12", "pfx", "keystore", "jks", "crt", "cer", "der", "kdbx"];
const SECRET_NAMES: &[&str] = &["id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", "credentials", "secrets"];

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Bundle {
    /// AI に渡す文章（一覧と中身）
    text: String,
    /// 中身を入れたファイルの数
    files: u32,
    /// 入れた中身の大きさ（バイト）
    bytes: u64,
    /// 読まなかったファイルの数（秘密・画像・大きすぎるなど）
    skipped: u32,
    /// 上限に達して、途中までしか入れていないか
    truncated: bool,
}

fn allowed_bases() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        out.push(home);
    }
    out.push(PathBuf::from("/tmp"));
    out.push(std::env::temp_dir());
    out.into_iter().filter_map(|p| fs::canonicalize(p).ok()).collect()
}

fn is_secret(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let ext = Path::new(&lower).extension().and_then(|e| e.to_str()).unwrap_or("");
    lower.starts_with('.')
        || SECRET_EXTS.contains(&ext)
        || SECRET_NAMES.iter().any(|s| lower == *s || lower.starts_with(&format!("{s}.")))
}

/// 文字のファイルなら中身を返す（先頭 PER_FILE まで）。画像などは None
fn read_text(path: &Path) -> Option<(String, bool)> {
    let mut f = fs::File::open(path).ok()?;
    let mut buf = Vec::with_capacity(8192);
    let limit = PER_FILE as u64 + 1;
    f.by_ref().take(limit).read_to_end(&mut buf).ok()?;
    let cut = buf.len() > PER_FILE;
    buf.truncate(PER_FILE);
    if buf.contains(&0) {
        return None;
    }
    // 途中で切ったときは、文字の途中で切れていることがあるので、正しく読めるところまで戻す
    let text = match String::from_utf8(buf) {
        Ok(t) => t,
        Err(e) if cut => {
            let valid = e.utf8_error().valid_up_to();
            String::from_utf8(e.into_bytes()[..valid].to_vec()).ok()?
        }
        Err(_) => return None,
    };
    Some((text, cut))
}

fn fence_for(text: &str) -> &'static str {
    if text.contains("```") { "~~~~" } else { "```" }
}

struct Walk {
    root: PathBuf,
    listed: Vec<String>,
    bodies: Vec<(String, String, bool)>,
    used: usize,
    skipped: u32,
    truncated: bool,
}

impl Walk {
    fn visit(&mut self, dir: &Path, depth: usize) {
        let Ok(read) = fs::read_dir(dir) else { return };
        let mut entries: Vec<_> = read.filter_map(|e| e.ok()).collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            let name = e.file_name().to_string_lossy().to_string();
            let path = e.path();
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_symlink() {
                continue;
            }
            let rel = path.strip_prefix(&self.root).unwrap_or(&path).to_string_lossy().to_string();
            if kind.is_dir() {
                if name.starts_with('.') || SKIP_DIRS.contains(&name.as_str()) || depth >= MAX_DEPTH {
                    continue;
                }
                self.visit(&path, depth + 1);
            } else if kind.is_file() {
                self.file(&path, &name, rel);
            }
        }
    }

    fn file(&mut self, path: &Path, name: &str, rel: String) {
        if self.listed.len() < MAX_LISTED {
            self.listed.push(rel.clone());
        } else {
            self.truncated = true;
        }
        if is_secret(name) {
            self.skipped += 1;
            return;
        }
        if self.used >= TOTAL {
            self.truncated = true;
            return;
        }
        match read_text(path) {
            Some((mut text, mut cut)) => {
                let room = TOTAL - self.used;
                if text.len() > room {
                    let mut end = room;
                    while !text.is_char_boundary(end) {
                        end -= 1;
                    }
                    text.truncate(end);
                    cut = true;
                    self.truncated = true;
                }
                self.used += text.len();
                self.bodies.push((rel, text, cut));
            }
            None => self.skipped += 1,
        }
    }
}

fn read_one(raw: &str, bases: &[PathBuf], out: &mut Bundle) -> Result<(), String> {
    let given = PathBuf::from(raw);
    if !given.is_absolute() {
        return Err(format!("場所がわかりません: {raw}"));
    }
    let real = fs::canonicalize(&given).map_err(|_| format!("{raw} が見つかりません"))?;
    if !bases.iter().any(|b| real.starts_with(b)) {
        return Err(format!("{raw} はホームフォルダの外にあるので読めません"));
    }
    let meta = fs::metadata(&real).map_err(|e| format!("{raw} を読めません: {e}"))?;
    let is_dir = meta.is_dir();
    let root = if is_dir { real.clone() } else { real.parent().map(Path::to_path_buf).unwrap_or_else(|| real.clone()) };
    let mut walk = Walk { root, listed: Vec::new(), bodies: Vec::new(), used: out.bytes as usize, skipped: 0, truncated: false };
    if is_dir {
        walk.visit(&real, 0);
    } else {
        let name = real.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        walk.file(&real, &name, name.clone());
    }
    let shown = real.to_string_lossy();
    if is_dir {
        out.text.push_str(&format!("## 添付したフォルダ: {shown}\n\nファイルの一覧（{} 個）:\n", walk.listed.len()));
        for f in &walk.listed {
            out.text.push_str(&format!("- {f}\n"));
        }
        out.text.push('\n');
    } else {
        out.text.push_str(&format!("## 添付したファイル: {shown}\n\n"));
    }
    for (rel, body, cut) in &walk.bodies {
        let fence = fence_for(body);
        let lang = Path::new(rel).extension().and_then(|e| e.to_str()).unwrap_or("");
        out.text.push_str(&format!("### {rel}\n{fence}{lang}\n{body}\n{fence}\n"));
        if *cut {
            out.text.push_str("（長いので途中までです）\n");
        }
        out.text.push('\n');
    }
    out.files += walk.bodies.len() as u32;
    out.bytes = walk.used as u64;
    out.skipped += walk.skipped;
    out.truncated |= walk.truncated;
    Ok(())
}

/// 添えたフォルダやファイルを、AI に渡す文章にまとめる
#[tauri::command]
pub async fn attach_read(paths: Vec<String>) -> Result<Bundle, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let bases = allowed_bases();
        let mut out = Bundle::default();
        for p in paths.iter().take(20) {
            read_one(p, &bases, &mut out)?;
        }
        if out.skipped > 0 || out.truncated {
            out.text.push_str(&format!(
                "（画像・秘密が入りやすいファイル（.env や鍵など）・隠しファイルなど {} 個は中身を入れていません{}）\n",
                out.skipped,
                if out.truncated { "。大きいので一部だけ入れています" } else { "" }
            ));
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_text_and_skips_secrets_and_deps() {
        let dir = std::env::temp_dir().join(format!("attach-test-{}", std::process::id()));
        fs::create_dir_all(dir.join("src")).unwrap();
        fs::create_dir_all(dir.join("node_modules/x")).unwrap();
        fs::create_dir_all(dir.join(".git")).unwrap();
        fs::write(dir.join("src/main.rs"), "fn main() {}\n").unwrap();
        fs::write(dir.join("README.md"), "# 日本語のタイトル\n```\ncode\n```\n").unwrap();
        fs::write(dir.join(".env"), "TOKEN=secret").unwrap();
        fs::write(dir.join("server.pem"), "-----BEGIN-----").unwrap();
        fs::write(dir.join("logo.png"), [0x89u8, 0x50, 0x4e, 0x47, 0, 0, 0]).unwrap();
        fs::write(dir.join("node_modules/x/index.js"), "nope").unwrap();
        fs::write(dir.join(".git/config"), "nope").unwrap();
        let bases = vec![fs::canonicalize(std::env::temp_dir()).unwrap()];
        let mut out = Bundle::default();
        read_one(dir.to_str().unwrap(), &bases, &mut out).unwrap();
        assert!(out.text.contains("fn main() {}"), "{}", out.text);
        assert!(out.text.contains("~~~~md\n# 日本語のタイトル"), "{}", out.text);
        assert!(!out.text.contains("TOKEN=secret"));
        assert!(!out.text.contains("BEGIN"));
        assert!(!out.text.contains("nope"));
        assert!(out.text.contains("- logo.png"));
        assert_eq!(out.files, 2);
        assert_eq!(out.skipped, 3, "{}", out.text); // .env・server.pem・logo.png
        // ホームフォルダや一時フォルダの外は読まない
        let mut none = Bundle::default();
        assert!(read_one("/etc", &bases, &mut none).is_err());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn cuts_long_files_at_a_character_boundary() {
        let dir = std::env::temp_dir().join(format!("attach-long-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let long = "あ".repeat(PER_FILE); // 3 バイト × 64K 文字
        fs::write(dir.join("long.txt"), &long).unwrap();
        let bases = vec![fs::canonicalize(std::env::temp_dir()).unwrap()];
        let mut out = Bundle::default();
        read_one(dir.join("long.txt").to_str().unwrap(), &bases, &mut out).unwrap();
        assert!(out.text.contains("（長いので途中までです）"));
        assert!(out.bytes as usize <= PER_FILE);
        fs::remove_dir_all(&dir).unwrap();
    }
}
