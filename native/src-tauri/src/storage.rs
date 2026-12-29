use serde_json::{json, Map, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const PORTABLE_FLAG: &str = "portable.flag";
const PORTABLE_DATA_DIR: &str = "data";

fn executable_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
}

fn portable_data_dir() -> Option<PathBuf> {
    let exe_dir = executable_dir()?;
    let has_flag = exe_dir.join(PORTABLE_FLAG).is_file();
    let has_arg = std::env::args_os().any(|arg| arg.to_str() == Some("--portable"));
    if has_flag || has_arg {
        Some(exe_dir.join(PORTABLE_DATA_DIR))
    } else {
        None
    }
}

pub fn is_portable() -> bool {
    portable_data_dir().is_some()
}

fn app_base_dir() -> PathBuf {
    if let Some(dir) = portable_data_dir() {
        return dir;
    }
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("XDG_DATA_HOME"))
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("LuciStudio")
}

pub fn base_dir() -> PathBuf {
    app_base_dir()
}

pub fn native_dir() -> PathBuf {
    app_base_dir().join("native")
}

pub fn log_dir() -> PathBuf {
    app_base_dir().join("logs")
}

pub fn inference_dir() -> PathBuf {
    app_base_dir().join("inference")
}

pub fn log_file(name: &str) -> PathBuf {
    log_dir().join(name)
}

pub fn ensure_app_dirs() -> Result<(), String> {
    for dir in [native_dir(), threads_dir(), log_dir(), inference_dir()] {
        fs::create_dir_all(&dir).map_err(|err| format!("Could not create app folder: {err}"))?;
    }
    Ok(())
}

pub fn append_log(file: &str, message: &str) {
    let dir = log_dir();
    let _ = fs::create_dir_all(&dir);
    let path = dir.join(file);
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > 5 * 1024 * 1024 {
            let backup = dir.join(format!("{file}.1"));
            let _ = fs::remove_file(&backup);
            let _ = fs::rename(&path, &backup);
        }
    }
    if let Ok(mut handle) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(handle, "[{}] {}", now_millis(), message);
    }
}

pub fn app_paths_value() -> Value {
    json!({
        "portable": is_portable(),
        "baseDir": base_dir().to_string_lossy().into_owned(),
        "dataDir": native_dir().to_string_lossy().into_owned(),
        "logsDir": log_dir().to_string_lossy().into_owned(),
        "inferenceDir": inference_dir().to_string_lossy().into_owned(),
        "settingsFile": settings_file().to_string_lossy().into_owned(),
        "appLog": log_file("app.log").to_string_lossy().into_owned(),
        "qwenLog": log_file("qwen.log").to_string_lossy().into_owned(),
        "engineLog": log_file("llama-server.log").to_string_lossy().into_owned()
    })
}

fn settings_file() -> PathBuf {
    native_dir().join("settings.json")
}

fn threads_dir() -> PathBuf {
    native_dir().join("threads")
}

fn webview_storage_file() -> PathBuf {
    native_dir().join("webview-storage.json")
}

pub fn settings_path_string() -> String {
    settings_file().to_string_lossy().into_owned()
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn write_json(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create data folder: {e}"))?;
    }
    let bytes = serde_json::to_vec_pretty(value).map_err(|e| format!("Could not encode data: {e}"))?;
    let tmp = path.with_extension(format!("tmp-{}", now_millis()));
    fs::write(&tmp, bytes).map_err(|e| format!("Could not write data: {e}"))?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Could not replace data file: {e}")
    })
}

fn read_json(path: &Path) -> Option<Value> {
    let bytes = fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn default_settings() -> Value {
    serde_json::from_str(DEFAULT_SETTINGS).expect("default settings JSON is valid")
}

const DEFAULT_SETTINGS: &str = r#"{
  "theme": "dark",
  "accent": "iris",
  "fontSize": 13,
  "density": "comfortable",
  "reduceMotion": false,
  "agent": "claude",
  "customAgentCommand": "",
  "customAgentArgs": "",
  "workspaceDir": "C:\\Users\\you\\Documents\\LuciStudio",
  "studioMcpPath": "C:\\Users\\you\\AppData\\Local\\Roblox\\mcp.bat",
  "permissionMode": "auto_read",
  "autoCheckpoint": true,
  "verifyByDefault": true,
  "injectContext": true,
  "sendOnEnter": true,
  "disabledSkills": [],
  "mcpServers": [],
  "accounts": [],
  "uploadTarget": null,
  "matchUiStyle": true,
  "discordPresence": false,
  "uiStylePins": {},
  "captureAfterTurn": true,
  "providers": [],
  "apiModel": "",
  "autoCompact": true,
  "threadMemory": true,
  "crossMemory": false,
  "crossMemoryScope": "place",
  "localModel": "",
  "obsidianEnabled": false,
  "obsidianVault": "",
  "obsidianReadOnly": false,
  "remoteEnabled": false,
  "remotePcId": "",
  "remoteDevices": [],
  "agentPrefs": {},
  "voiceEnabled": false,
  "voiceLanguage": "auto",
  "voiceDevice": "",
  "subagents": {
    "enabled": true,
    "when": "always",
    "max": 3,
    "brainsOff": [],
    "roles": []
  }
}"#;

fn merge_defaults(base: Value, saved: Value) -> Value {
    match (base, saved) {
        (Value::Object(mut base_map), Value::Object(saved_map)) => {
            for (key, saved_value) in saved_map {
                let merged = match base_map.remove(&key) {
                    Some(default_value) => merge_defaults(default_value, saved_value),
                    None => saved_value,
                };
                base_map.insert(key, merged);
            }
            Value::Object(base_map)
        }
        (_, saved_value) => saved_value,
    }
}

pub fn get_settings() -> Result<Value, String> {
    let base = default_settings();
    match read_json(&settings_file()) {
        Some(saved) if saved.is_object() => Ok(merge_defaults(base, saved)),
        _ => Ok(base),
    }
}

pub fn save_settings(mut settings: Value) -> Result<Value, String> {
    if !settings.is_object() {
        return Err("Invalid settings.".into());
    }
    if let Some(existing) = read_json(&settings_file()) {
        if let Some(existing_local) = existing.get("localModel").and_then(Value::as_str) {
            let trimmed = existing_local.trim();
            if !trimmed.is_empty() {
                if let Some(obj) = settings.as_object_mut() {
                    obj.insert("localModel".into(), Value::String(trimmed.to_string()));
                }
            }
        }
    }
    write_json(&settings_file(), &settings)?;
    Ok(settings)
}

pub fn set_local_model(name: &str) -> Result<(), String> {
    let mut settings = get_settings()?;
    let Some(obj) = settings.as_object_mut() else {
        return Err("Invalid settings.".into());
    };
    obj.insert("localModel".into(), Value::String(name.trim().to_string()));
    write_json(&settings_file(), &settings)
}

pub fn reset_settings() -> Result<Value, String> {
    let defaults = default_settings();
    let _ = fs::remove_file(settings_file());
    Ok(defaults)
}

fn valid_thread_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 200
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn thread_file(id: &str) -> Result<PathBuf, String> {
    if !valid_thread_id(id) {
        return Err("Invalid thread ID.".into());
    }
    Ok(threads_dir().join(format!("{id}.json")))
}

pub fn threads_list() -> Result<Value, String> {
    let dir = threads_dir();
    let mut rows: Vec<Value> = Vec::new();
    let entries = match fs::read_dir(&dir) {
        Ok(entries) => entries,
        Err(_) => return Ok(json!([])),
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        let Some(value) = read_json(&path) else { continue };
        let Some(obj) = value.as_object() else { continue };
        let mut meta = Map::new();
        let fallback_id = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        let id = obj
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or(fallback_id.as_str())
            .to_string();
        if !valid_thread_id(&id) {
            continue;
        }
        meta.insert("id".into(), Value::String(id));
        for key in ["title", "createdAt", "updatedAt", "sessionId", "studio"] {
            if let Some(field) = obj.get(key) {
                meta.insert(key.into(), field.clone());
            }
        }
        if !meta.contains_key("title") {
            meta.insert("title".into(), Value::String("Untitled thread".into()));
        }
        if !meta.contains_key("createdAt") {
            meta.insert("createdAt".into(), json!(now_millis()));
        }
        if !meta.contains_key("updatedAt") {
            meta.insert(
                "updatedAt".into(),
                meta.get("createdAt").cloned().unwrap_or(json!(now_millis())),
            );
        }
        if !meta.contains_key("sessionId") {
            meta.insert("sessionId".into(), Value::Null);
        }
        if !meta.contains_key("studio") {
            meta.insert("studio".into(), Value::Null);
        }
        rows.push(Value::Object(meta));
    }
    rows.sort_by(|a, b| {
        let au = a.get("updatedAt").and_then(|v| v.as_i64()).unwrap_or(0);
        let bu = b.get("updatedAt").and_then(|v| v.as_i64()).unwrap_or(0);
        bu.cmp(&au)
    });
    Ok(Value::Array(rows))
}

pub fn thread_get(id: String) -> Result<Value, String> {
    let path = thread_file(&id)?;
    read_json(&path).ok_or_else(|| "Thread not found.".to_string())
}

pub fn thread_save(thread: Value) -> Result<Value, String> {
    let Some(obj) = thread.as_object() else {
        return Err("Invalid thread.".into());
    };
    let id = obj
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Thread is missing an id.".to_string())?;
    let path = thread_file(id)?;
    write_json(&path, &thread)?;
    Ok(thread)
}

pub fn thread_delete(id: String) -> Result<Value, String> {
    let path = thread_file(&id)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(Value::Null),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(err) => Err(format!("Could not delete thread: {err}")),
    }
}

fn collapse_search_text(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn find_case_insensitive_char_index(text: &str, query: &str) -> Option<usize> {
    let needle: Vec<char> = query.chars().flat_map(|ch| ch.to_lowercase()).collect();
    if needle.is_empty() {
        return None;
    }
    let mut haystack: Vec<char> = Vec::new();
    let mut char_map: Vec<usize> = Vec::new();
    for (index, ch) in text.chars().enumerate() {
        for lower in ch.to_lowercase() {
            haystack.push(lower);
            char_map.push(index);
        }
    }
    if needle.len() > haystack.len() {
        return None;
    }
    for start in 0..=haystack.len() - needle.len() {
        let mut matched = true;
        for offset in 0..needle.len() {
            if haystack[start + offset] != needle[offset] {
                matched = false;
                break;
            }
        }
        if matched {
            return Some(char_map[start]);
        }
    }
    None
}

fn search_snippet(text: &str, query: &str) -> Option<String> {
    let clean = collapse_search_text(text);
    let match_index = find_case_insensitive_char_index(&clean, query)?;
    let query_chars = query.chars().count();
    let chars: Vec<char> = clean.chars().collect();
    let start = match_index.saturating_sub(60);
    let end = (match_index + query_chars + 100).min(chars.len());
    let mut snippet: String = chars[start..end].iter().collect();
    if start > 0 {
        snippet.insert(0, '…');
    }
    if end < chars.len() {
        snippet.push('…');
    }
    Some(snippet)
}

pub fn threads_search(query: &str) -> Result<Value, String> {
    let needle = collapse_search_text(query);
    if needle.is_empty() {
        return Ok(Value::Array(Vec::new()));
    }
    if needle.chars().count() > 200 {
        return Err("Search query is too long.".into());
    }
    let dir = threads_dir();
    let Ok(entries) = fs::read_dir(&dir) else {
        return Ok(Value::Array(Vec::new()));
    };
    let mut rows: Vec<(i64, String, usize, Value)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        let Some(value) = read_json(&path) else {
            continue;
        };
        let Some(obj) = value.as_object() else {
            continue;
        };
        let fallback_id = path
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_string();
        let id = obj
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or(fallback_id.as_str())
            .to_string();
        if !valid_thread_id(&id) {
            continue;
        }
        let title = obj
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("Untitled thread")
            .to_string();
        let timestamp = obj
            .get("updatedAt")
            .and_then(Value::as_i64)
            .or_else(|| obj.get("createdAt").and_then(Value::as_i64))
            .unwrap_or(0);
        if find_case_insensitive_char_index(&title, &needle).is_some() {
            rows.push((
                timestamp,
                id.clone(),
                0,
                json!({
                    "threadId": id.clone(),
                    "threadTitle": title.clone(),
                    "role": "title",
                    "timestamp": timestamp,
                    "snippet": collapse_search_text(&title),
                    "itemIndex": -1,
                    "itemId": Value::Null
                }),
            ));
        }
        let Some(items) = obj.get("items").and_then(Value::as_array) else {
            continue;
        };
        let mut per_thread = 0usize;
        for (index, item) in items.iter().enumerate() {
            if per_thread >= 10 {
                break;
            }
            let Some(item_obj) = item.as_object() else {
                continue;
            };
            let role = match item_obj.get("type").and_then(Value::as_str) {
                Some("user") => "user",
                Some("agent") => "assistant",
                _ => continue,
            };
            let Some(text) = item_obj.get("text").and_then(Value::as_str) else {
                continue;
            };
            let Some(snippet) = search_snippet(text, &needle) else {
                continue;
            };
            let item_id = item_obj
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            rows.push((
                timestamp,
                id.clone(),
                index + 1,
                json!({
                    "threadId": id.clone(),
                    "threadTitle": title.clone(),
                    "role": role,
                    "timestamp": timestamp,
                    "snippet": snippet,
                    "itemIndex": index,
                    "itemId": if item_id.is_empty() { Value::Null } else { Value::String(item_id) }
                }),
            ));
            per_thread += 1;
        }
    }
    rows.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| a.1.cmp(&b.1))
            .then_with(|| a.2.cmp(&b.2))
    });
    rows.truncate(120);
    Ok(Value::Array(rows.into_iter().map(|row| row.3).collect()))
}

pub fn boot_storage_script() -> String {
    let data = match read_json(&webview_storage_file()) {
        Some(Value::Object(map)) => Value::Object(map),
        _ => Value::Object(Map::new()),
    };
    let mut json = serde_json::to_string(&data).unwrap_or_else(|_| "{}".into());
    json = json.replace('\u{2028}', "\\u2028").replace('\u{2029}', "\\u2029");
    if is_portable() {
        format!(
            "window.__LUCI_PORTABLE__ = true; window.__LUCI_BOOT_CLEAR__ = true; window.__LUCI_BOOT_STORAGE__ = {json};"
        )
    } else {
        format!("window.__LUCI_BOOT_STORAGE__ = {json};")
    }
}

pub fn storage_save(data: Value) -> Result<Value, String> {
    let Some(map) = data.as_object() else {
        return Err("Invalid storage data.".into());
    };
    let mut clean = Map::new();
    for (key, value) in map {
        if let Some(text) = value.as_str() {
            if key.len() <= 512 && text.len() <= 4 * 1024 * 1024 {
                clean.insert(key.clone(), Value::String(text.to_string()));
            }
        }
    }
    write_json(&webview_storage_file(), &Value::Object(clean))?;
    Ok(Value::Null)
}
