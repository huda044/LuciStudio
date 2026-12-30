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
fn voice_install() -> Result<Value, String> {
    Err("Install voice input is not part of the native build.".to_string())
}

#[tauri::command]
fn voice_remove() -> Result<Value, String> {
    Err("Removing voice input is not part of the native build.".to_string())
}

#[tauri::command]
fn voice_start() -> Result<Value, String> {
    Err("Voice input is not part of the native build.".to_string())
}

#[tauri::command]
fn voice_stop() -> Result<Value, String> {
    Err("Voice input is not part of the native build.".to_string())
}

#[tauri::command]
fn voice_cancel() -> Result<Value, String> {
    Err("Voice input is not part of the native build.".to_string())
}

#[tauri::command]
fn voice_devices() -> Result<Value, String> {
    Err("Voice input is not part of the native build.".to_string())
}

#[tauri::command]
fn mcp_remote_connect() -> Result<Value, String> {
    Err("Connecting remote MCP servers is not part of the native build.".to_string())
}

#[tauri::command]
fn mcp_remote_disconnect() -> Result<Value, String> {
    Err("Connecting remote MCP servers is not part of the native build.".to_string())
}

#[tauri::command]
fn setup_sign_in() -> Result<Value, String> {
    Err("Signing in to an account is not part of the offline native build.".to_string())
}

#[tauri::command]
fn setup_install() -> Result<Value, String> {
    Err("Installing CLIs from the app is not part of the native build. Install them yourself and press Refresh.".to_string())
}

#[tauri::command]
fn account_add_studio() -> Result<Value, String> {
    Err("Roblox account upload is not part of the offline native build.".to_string())
}

#[tauri::command]
fn asset_upload() -> Result<Value, String> {
    Err("Uploading to Roblox is not part of the offline native build.".to_string())
}

#[tauri::command]
fn upload_set_target() -> Result<Value, String> {
    Err("Upload targets need Roblox accounts, which are not part of the offline native build.".to_string())
}

#[tauri::command]
fn asset_render() -> Result<Value, String> {
    Err("Rendering needs Studio, which the native build does not drive yet.".to_string())
}

#[tauri::command]
fn asset_textures() -> Result<Value, String> {
    Err("Texture extraction is not part of the native build.".to_string())
}

#[tauri::command]
fn blend_preview() -> Result<Value, String> {
    Err("Blender previews are not part of the native build.".to_string())
}

#[tauri::command]
fn anim_scan() -> Result<Value, String> {
    Err("Animation tools need Studio and are not in the native build yet.".to_string())
}

#[tauri::command]
fn anim_transfer() -> Result<Value, String> {
    Err("Animation tools need Studio and are not in the native build yet.".to_string())
}

#[tauri::command]
fn anim_apply() -> Result<Value, String> {
    Err("Animation tools need Studio and are not in the native build yet.".to_string())
}

#[tauri::command]
fn eyes_capture() -> Result<Value, String> {
    Err("Screen capture needs Studio and is not in the native build yet.".to_string())
}

#[tauri::command]
fn rig_capture() -> Result<Value, String> {
    Err("Capturing rigs needs Studio and is not in the native build yet.".to_string())
}

#[tauri::command]
fn rig_delete() -> Result<Value, String> {
    Err("Deleting rigs is not part of the native build.".to_string())
}

#[tauri::command]
fn iconset_write_svgs() -> Result<Value, String> {
    Err("Writing icon SVGs needs the design pipeline, which is not in the native build.".to_string())
}

#[tauri::command]
fn ui_style_scan() -> Result<Value, String> {
    Err("Scanning UI style needs Studio and is not in the native build yet.".to_string())
}

#[tauri::command]
fn avatar_attach_obj() -> Result<Value, String> {
    Err("Avatar import is not part of the native build.".to_string())
}

#[tauri::command]
fn avatar_candidates() -> Result<Value, String> {
    Err("Avatar import is not part of the native build.".to_string())
}

#[tauri::command]
fn avatar_export() -> Result<Value, String> {
    Err("Avatar export is not part of the native build.".to_string())
}

#[tauri::command]
fn cd_import() -> Result<Value, String> {
    Err("Claude Design import is not part of the native build.".to_string())
}

#[tauri::command]
fn cd_build_page() -> Result<Value, String> {
    Err("Claude Design conversion is not part of the native build.".to_string())
}

#[tauri::command]
fn asset_download() -> Result<Value, String> {
    Err("Asset download is not part of the native build.".to_string())
}

#[tauri::command]
fn obsidian_create_vault() -> Result<Value, String> {
    Err("Obsidian vault creation is not part of the native build.".to_string())
}

#[tauri::command]
fn obsidian_open() -> Result<Value, String> {
    Err("Opening Obsidian is not part of the native build.".to_string())
}

#[tauri::command]
fn memory_open() -> Result<Value, String> {
    Err("Opening the memory folder is not part of the native build.".to_string())
}

#[tauri::command]
fn providers_save() -> Result<Value, String> {
    Err("Provider API keys are session-only in the native build.".to_string())
}

#[tauri::command]
fn providers_delete() -> Result<Value, String> {
    Err("Provider API keys are session-only in the native build.".to_string())
}

#[tauri::command]
fn providers_fetch_models() -> Result<Value, String> {
    Err("Fetching provider models needs the agent bridge.".to_string())
}

#[tauri::command]
fn agent_new_session() -> Result<Value, String> {
    Err("Sessions start with the first turn; there is no separate session command.".to_string())
}

#[tauri::command]
fn agent_load_session() -> Result<Value, String> {
    Err("Sessions resume automatically per thread.".to_string())
}

#[tauri::command]
fn agent_set_mode() -> Result<Value, String> {
    Err("Mode switching is not part of the native build.".to_string())
}

#[tauri::command]
fn agent_set_model() -> Result<Value, String> {
    Err("Model switching runs through the provider settings.".to_string())
}

#[tauri::command]
fn agent_set_config() -> Result<Value, String> {
    Err("Config switching is not part of the native build.".to_string())
}

#[tauri::command]
fn agent_refresh_models() -> Result<Value, String> {
    Err("Refreshing models needs the provider list, which is not in the native build.".to_string())
}

#[tauri::command]
fn agent_compact() -> Result<Value, String> {
    Err("Compacting is not part of the native build.".to_string())
}

#[tauri::command]
fn setup_check() -> Value {
    bridge::setup_check_value()
}

#[tauri::command]
fn asset_services() -> Value {
    bridge::asset_services_value()
}

#[tauri::command]
fn asset_service_connect(id: String, key: String) -> Result<String, String> {
    bridge::asset_service_connect_value(&id, &key)
}

#[tauri::command]
fn asset_service_disconnect(id: String) -> Result<Value, String> {
    bridge::asset_service_disconnect_value(&id)
}

#[tauri::command]
fn voice_status() -> Value {
    bridge::voice_status_value()
}

#[tauri::command]
fn memory_info() -> Value {
    bridge::memory_info_value()
}

#[tauri::command]
fn obsidian_status() -> Value {
    bridge::obsidian_status_value()
}

#[tauri::command]
fn remote_info() -> Value {
    bridge::remote_info_value()
}

#[tauri::command]
fn providers_list() -> Value {
    bridge::providers_list_value()
}

#[tauri::command]
async fn attach_paths(paths: Vec<String>) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::attach_paths_value(&paths)).await.map_err(|err| format!("Attach failed: {err}"))?
}

#[tauri::command]
async fn attach_bytes(name: String,
    data: String) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::attach_bytes_value(&name, &data)).await.map_err(|err| format!("Attach failed: {err}"))?
}

#[tauri::command]
async fn assets_list(workspace: Option<String>) -> Result<Value, String> {
    tokio::task::spawn_blocking(move || bridge::assets_list_value(workspace.as_deref())).await.map_err(|err| format!("Asset list failed: {err}"))?
}

#[tauri::command]
fn uploads_history() -> Value {
    bridge::uploads_history_value()
}

#[tauri::command]
fn asset_text(path: String) -> Result<String, String> {
    bridge::asset_text_value(&path)
}

#[tauri::command]
fn asset_base64(path: String) -> Result<String, String> {
    bridge::asset_base64_value(&path)
}

#[tauri::command]
fn asset_data_url(path: String) -> Result<String, String> {
    bridge::asset_data_url_value(&path)
}

#[tauri::command]
fn rigs_list() -> Value {
    bridge::rigs_list_value()
}

#[tauri::command]
fn iconsets_list() -> Result<Value, String> {
    bridge::iconsets_list_value()
}

#[tauri::command]
fn iconset_save(slug: String,
    text: String) -> Result<Value, String> {
    bridge::iconset_save_value(&slug, &text)
}

#[tauri::command]
fn iconset_delete(slug: String) -> Result<Value, String> {
    bridge::iconset_delete_value(&slug)
}

#[tauri::command]
fn cd_list() -> Result<Value, String> {
    bridge::cd_list_value()
}

#[tauri::command]
fn cd_save(slug: String,
    name: String,
    data: String,
    base64: Option<bool>) -> Result<Value, String> {
    bridge::cd_save_value(&slug, &name, &data, base64.unwrap_or(false))
}

#[tauri::command]
fn cd_scripts() -> Value {
    bridge::cd_scripts_value()
}

#[tauri::command]
fn ui_style_get() -> Value {
    bridge::ui_style_get_value()
}

#[tauri::command]
fn ui_style_pin(guis: Value) -> Result<Value, String> {
    bridge::ui_style_pin_value(guis)
}

#[tauri::command]
async fn improve_prompt(text: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || bridge::improve_prompt_value(&text))
        .await
        .map_err(|err| format!("Prompt rewrite failed: {err}"))?
}

#[tauri::command]
async fn agent_prompt(
    session_id: Option<String>,
    thread_id: Option<String>,
    text: String,
    verify: Option<bool>,
    skills: Option<Value>,
    images: Option<Value>,
    recap: Option<String>,
    files: Option<Value>,
    studio_id: Option<String>,
    studio_name: Option<String>,
    recall: Option<bool>,
) -> Result<Value, String> {
    let _ = (session_id, images, recall);
    let settings = storage::get_settings().unwrap_or_else(|_| json!({}));
    let provider = settings
        .get("agent")
        .and_then(Value::as_str)
        .unwrap_or("claude")
        .to_string();
    let workspace = settings
        .get("workspaceDir")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let path = std::path::Path::new(workspace.trim());
    if workspace.trim().is_empty() || !path.is_dir() {
        return Err("Set a workspace folder in Settings > Agent first.".to_string());
    }
    let _ = (studio_id, studio_name, verify);
    let payload = json!({
        "provider": provider,
        "model": settings.get("apiModel").cloned().unwrap_or_else(|| json!("")),
        "endpoint": "",
        "apiKey": "",
        "prompt": text,
        "workspace": workspace,
        "threadId": thread_id.unwrap_or_else(|| "default".to_string()),
        "permission": settings.get("permissionMode").cloned().unwrap_or_else(|| json!("ask")),
        "skills": skills.unwrap_or_else(|| json!([])),
        "files": files.unwrap_or_else(|| json!([])),
        "recap": recap.unwrap_or_default(),
        "mcp": settings.get("mcpEnabled").cloned().unwrap_or_else(|| json!(true))
    });
    tokio::task::spawn_blocking(move || bridge::agent_prompt_value(&payload))
        .await
        .map_err(|err| format!("Agent turn failed: {err}"))?
}

#[tauri::command]
fn agent_stop(state: tauri::State<'_, bridge::BridgeState>) -> Value {
    json!({"cancelled": state.cancel_active()})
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
fn qwen_model_select(  name: String,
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
            voice_install,
            voice_remove,
            voice_start,
            voice_stop,
            voice_cancel,
            voice_devices,
            mcp_remote_connect,
            mcp_remote_disconnect,
            setup_sign_in,
            setup_install,
            account_add_studio,
            asset_upload,
            upload_set_target,
            asset_render,
            asset_textures,
            blend_preview,
            anim_scan,
            anim_transfer,
            anim_apply,
            eyes_capture,
            rig_capture,
            rig_delete,
            iconset_write_svgs,
            ui_style_scan,
            avatar_attach_obj,
            avatar_candidates,
            avatar_export,
            cd_import,
            cd_build_page,
            asset_download,
            obsidian_create_vault,
            obsidian_open,
            memory_open,
            providers_save,
            providers_delete,
            providers_fetch_models,
            agent_new_session,
            agent_load_session,
            agent_set_mode,
            agent_set_model,
            agent_set_config,
            agent_refresh_models,
            agent_compact,
            setup_check,
            asset_services,
            asset_service_connect,
            asset_service_disconnect,
            voice_status,
            memory_info,
            obsidian_status,
            remote_info,
            providers_list,
            attach_paths,
            attach_bytes,
            assets_list,
            uploads_history,
            asset_text,
            asset_base64,
            asset_data_url,
            rigs_list,
            iconsets_list,
            iconset_save,
            iconset_delete,
            cd_list,
            cd_save,
            cd_scripts,
            ui_style_get,
            ui_style_pin,
            improve_prompt,
            agent_prompt,
            agent_stop,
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
