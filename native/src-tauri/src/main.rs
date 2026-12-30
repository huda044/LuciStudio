#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
mod qwen;
mod setup;
mod storage;

use serde_json::{json, Value};
use std::sync::Arc;

#[tauri::command]
fn get_settings() -> Result<Value, String> {
    storage::get_settings()
}

#[tauri::command]
fn save_settings(settings: Value) -> Result<Value, String> {
    storage::save_settings(settings)
}

#[tauri::command]
fn reset_settings() -> Result<Value, String> {
    storage::reset_settings()
}

#[tauri::command]
fn settings_path() -> String {
    storage::settings_path_string()
}

#[tauri::command]
fn threads_list() -> Result<Value, String> {
    storage::threads_list()
}

#[tauri::command]
fn thread_get(id: String) -> Result<Value, String> {
    storage::thread_get(id)
}

#[tauri::command]
fn thread_save(thread: Value) -> Result<Value, String> {
    storage::thread_save(thread)
}

#[tauri::command]
fn thread_delete(id: String) -> Result<Value, String> {
    storage::thread_delete(id)
}

#[tauri::command]
async fn threads_search(query: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || storage::threads_search(&query))
        .await
        .map_err(|err| format!("Thread search failed: {err}"))?
}

#[tauri::command]
fn skills_list() -> Value {
    bridge::skills_list_value()
}

#[tauri::command]
fn skill_save(skill: Value) -> Result<Value, String> {
    bridge::skill_save_value(skill)
}

#[tauri::command]
fn skill_delete(id: String) -> Result<Value, String> {
    bridge::skill_delete_value(id)
}

#[tauri::command]
async fn skills_scan_folder(path: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::skills_scan_folder_value(&path))
        .await
        .map_err(|err| format!("Skill scan failed: {err}"))?
}

#[tauri::command]
async fn skills_fetch_url(url: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::skills_fetch_url_value(&url))
        .await
        .map_err(|err| format!("Skill scan failed: {err}"))?
}

#[tauri::command]
fn skills_import(skills: Value) -> Result<Value, String> {
    bridge::skills_import_value(skills)
}

#[tauri::command]
fn skill_set_enabled(id: String, enabled: bool) -> Result<Value, String> {
    bridge::skill_set_enabled_value(&id, enabled)
}

#[tauri::command]
fn subagent_models() -> Value {
    json!([])
}

#[tauri::command]
async fn studio_call_json(name: Option<String>, args: Option<Value>) -> Result<Value, String> {
    let tool = name.unwrap_or_default();
    tokio::task::spawn_blocking(move || bridge::studio_call_value(&tool, args))
        .await
        .map_err(|err| format!("Studio call failed: {err}"))?
}

#[tauri::command]
async fn studio_call(name: Option<String>, args: Option<Value>) -> Result<Value, String> {
    let tool = name.unwrap_or_default();
    tokio::task::spawn_blocking(move || bridge::studio_call_raw_value(&tool, args))
        .await
        .map_err(|err| format!("Studio call failed: {err}"))?
}

#[tauri::command]
async fn studio_connect() -> Result<Value, String> {
    tokio::task::spawn_blocking(|| bridge::studio_call_value("list_roblox_studios", None))
        .await
        .map_err(|err| format!("Studio connect failed: {err}"))??;
    let mcp = bridge::studio_mcp_info(true);
    Ok(json!({"tools": mcp.get("tools").cloned().unwrap_or_else(|| json!([]))}))
}

#[tauri::command]
fn studio_disconnect() -> Value {
    bridge::studio_disconnect_value()
}
#[tauri::command]
fn agent_start(
    state: tauri::State<'_, bridge::BridgeState>,
    provider: Option<String>,
    workspace: Option<String>,
) -> Value {
    let label = match provider.as_deref() {
        Some("codex") => "Codex",
        Some("antigravity") => "Antigravity",
        _ => "Claude Code",
    };
    let cwd = workspace.unwrap_or_default();
    json!({
        "name": label,
        "native": true,
        "loadSession": false,
        "busy": state.is_active(),
        "cwd": cwd,
        "configOptions": [],
        "models": Value::Null,
        "modes": Value::Null
    })
}

#[tauri::command]
fn agent_cancel(state: tauri::State<'_, bridge::BridgeState>, session_id: Option<String>) -> Value {
    let _ = session_id;
    json!({"cancelled": state.cancel_active()})
}

#[tauri::command]
fn agent_permission(key: String, option_id: Option<String>) -> Value {
    let _ = (key, option_id);
    json!({"ok": true})
}

#[tauri::command]
async fn checkpoint_list(thread_id: Option<String>, workspace: Option<String>) -> Result<Value, String> {
    let thread = thread_id.unwrap_or_else(|| "default".to_string());
    tokio::task::spawn_blocking(move || bridge::checkpoint_list_value(&thread, workspace.as_deref()))
        .await
        .map_err(|err| format!("Checkpoint list failed: {err}"))?
}

#[tauri::command]
async fn checkpoint_diff(id: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::checkpoint_diff_value(&id))
        .await
        .map_err(|err| format!("Checkpoint diff failed: {err}"))?
}

#[tauri::command]
async fn checkpoint_revert(id: String, key: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::checkpoint_revert_value(&id, &key))
        .await
        .map_err(|err| format!("Checkpoint revert failed: {err}"))?
}

#[tauri::command]
fn studio_set_target(id: Option<String>, name: Option<String>) -> Value {
    let _ = (id, name);
    Value::Null
}

#[tauri::command]
fn storage_save(data: Value) -> Result<Value, String> {
    storage::storage_save(data)
}

#[tauri::command]
fn app_paths() -> Value {
    storage::app_paths_value()
}

#[tauri::command]
fn qwen_status(state: tauri::State<'_, Arc<qwen::QwenRunner>>) -> Value {
    state.status_json()
}

#[tauri::command]
async fn qwen_start(state: tauri::State<'_, Arc<qwen::QwenRunner>>) -> Result<Value, String> {
    let runner: Arc<qwen::QwenRunner> = (*state).clone();
    tokio::task::spawn_blocking(move || runner.start())
        .await
        .map_err(|err| format!("Qwen runner failed: {err}"))
}

#[tauri::command]
async fn qwen_stop(state: tauri::State<'_, Arc<qwen::QwenRunner>>) -> Result<Value, String> {
    let runner: Arc<qwen::QwenRunner> = (*state).clone();
    tokio::task::spawn_blocking(move || runner.stop())
        .await
        .map_err(|err| format!("Qwen runner failed: {err}"))
}

#[tauri::command]
fn qwen_setup_status(state: tauri::State<'_, Arc<setup::QwenSetup>>) -> Value {
    state.status_json()
}

#[tauri::command]
fn qwen_setup_start(state: tauri::State<'_, Arc<setup::QwenSetup>>) -> Value {
    let setup_state: Arc<setup::QwenSetup> = (*state).clone();
    setup_state.start()
}

#[tauri::command]
fn qwen_setup_cancel(state: tauri::State<'_, Arc<setup::QwenSetup>>) -> Value {
    state.cancel()
}

#[tauri::command]
fn qwen_setup_open_folder() -> Result<(), String> {
    setup::open_inference_folder()
}

#[tauri::command]
fn qwen_models_list() -> Value {
    setup::models_list_value()
}

#[tauri::command]
async fn qwen_model_import(path: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || setup::model_import_value(&path))
        .await
        .map_err(|err| format!("Model import failed: {err}"))?
}

#[tauri::command]
fn qwen_model_select(
    name: String,
    setup_state: tauri::State<'_, Arc<setup::QwenSetup>>,
    runner_state: tauri::State<'_, Arc<qwen::QwenRunner>>,
) -> Result<Value, String> {
    let value = setup::model_select_value(&name)?;
    setup_state.on_model_changed();
    runner_state.on_model_changed();
    Ok(value)
}

#[tauri::command]
fn qwen_model_remove(name: String) -> Result<Value, String> {
    setup::model_remove_value(&name)
}

fn main() {
    if std::env::args().any(|arg| arg == "--permission-hook") {
        bridge::run_permission_hook();
        return;
    }
    let state = bridge::BridgeState::new();
    let server_state = state.clone();
    let boot_script = storage::boot_storage_script();
    let qwen = Arc::new(qwen::QwenRunner::new());
    let qwen_setup = Arc::clone(&qwen);
    let qwen_exit = Arc::clone(&qwen);
    let setup_state = Arc::new(setup::QwenSetup::new());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .manage(qwen)
        .manage(setup_state)
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            reset_settings,
            settings_path,
            threads_list,
            thread_get,
            thread_save,
            thread_delete,
            threads_search,
            skills_list,
            skill_save,
            skill_delete,
            skills_scan_folder,
            skills_fetch_url,
            skills_import,
            skill_set_enabled,
            subagent_models,
            studio_call_json,
            studio_call,
            studio_connect,
            studio_disconnect,
            agent_start,
            agent_cancel,
            agent_permission,
            checkpoint_list,
            checkpoint_diff,
            checkpoint_revert,
            studio_set_target,
            storage_save,
            app_paths,
            qwen_status,
            qwen_start,
            qwen_stop,
            qwen_setup_status,
            qwen_setup_start,
            qwen_setup_cancel,
            qwen_setup_open_folder,
            qwen_models_list,
            qwen_model_import,
            qwen_model_select,
            qwen_model_remove
        ])
        .setup(move |app| {
            if let Err(err) = storage::ensure_app_dirs() {
                storage::append_log("app.log", &format!("Could not prepare app folders: {err}"));
            }
            storage::append_log(
                "app.log",
                &format!(
                    "LuciStudio native started. data={} logs={}",
                    storage::native_dir().display(),
                    storage::log_dir().display()
                ),
            );
            tauri::async_runtime::spawn(bridge::serve(server_state));
            tauri::async_runtime::spawn(bridge::serve_snapshot());
            qwen_setup.spawn();
            let window = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("LuciStudio")
            .inner_size(1180.0, 780.0)
            .min_inner_size(820.0, 560.0)
            .initialization_script(boot_script.as_str())
            .build()?;
            let _ = window;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building LuciStudio")
        .run(move |_app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                storage::append_log("app.log", "LuciStudio native exiting.");
                qwen_exit.shutdown();
            }
        });
}
