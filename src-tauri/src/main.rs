// リリース版で Windows のコンソール窓を出さないための設定（Mac では関係なし）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    mac_agent_app_lib::run()
}
