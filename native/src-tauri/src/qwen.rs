use serde_json::{json, Value};
use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const PORT: u16 = 49351;
const ALIAS: &str = "luci-qwen-coder";
pub(crate) const MODEL_FILE: &str = "Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf";
pub(crate) const MODEL_SHA256: &str = "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046";
const START_TIMEOUT: Duration = Duration::from_secs(60);

fn env_path(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

pub(crate) fn inference_dir() -> PathBuf {
    env_path("LUCI_INFERENCE_DIR").unwrap_or_else(crate::storage::inference_dir)
}

pub fn engine_path() -> PathBuf {
    env_path("LUCI_LLAMA_SERVER").unwrap_or_else(|| {
        let exe = if cfg!(windows) {
            "llama-server.exe"
        } else {
            "llama-server"
        };
        inference_dir().join("cpu").join(exe)
    })
}

pub(crate) fn valid_model_file_name(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && trimmed.len() <= 255
        && !trimmed.contains('/')
        && !trimmed.contains('\\')
        && !trimmed.contains('\0')
        && trimmed != "."
        && trimmed != ".."
        && trimmed.to_ascii_lowercase().ends_with(".gguf")
}

pub(crate) fn selected_model_name() -> String {
    if let Ok(settings) = crate::storage::get_settings() {
        if let Some(raw) = settings.get("localModel").and_then(Value::as_str) {
            let trimmed = raw.trim();
            if valid_model_file_name(trimmed) {
                return trimmed.to_string();
            }
        }
    }
    MODEL_FILE.to_string()
}

pub(crate) fn is_default_model_name(name: &str) -> bool {
    name.eq_ignore_ascii_case(MODEL_FILE)
}

pub fn model_path() -> PathBuf {
    env_path("LUCI_QWEN_MODEL").unwrap_or_else(|| inference_dir().join(selected_model_name()))
}

struct Inner {
    status: String,
    owned: bool,
    pid: Option<u32>,
    child: Option<Child>,
    error: Option<String>,
    model: String,
    engine: String,
    started_at: Option<String>,
    last_check: Option<String>,
    log_file: String,
    engine_log: String,
}

pub struct QwenRunner {
    inner: Mutex<Inner>,
    op: Mutex<()>,
    shutdown: AtomicBool,
}

impl QwenRunner {
    pub fn new() -> Self {
        let engine = engine_path();
        let model = model_path();
        let log_file = crate::storage::log_file("qwen.log");
        let engine_log = crate::storage::log_file("llama-server.log");
        Self {
            inner: Mutex::new(Inner {
                status: "stopped".to_string(),
                owned: false,
                pid: None,
                child: None,
                error: None,
                model: model.to_string_lossy().into_owned(),
                engine: engine.to_string_lossy().into_owned(),
                started_at: None,
                last_check: None,
                log_file: log_file.to_string_lossy().into_owned(),
                engine_log: engine_log.to_string_lossy().into_owned(),
            }),
            op: Mutex::new(()),
            shutdown: AtomicBool::new(false),
        }
    }

    pub fn status_json(&self) -> Value {
        let inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
        let ready = matches!(inner.status.as_str(), "ready" | "external");
        let active_model = model_path();
        let active_engine = engine_path();
        let model_file = active_model
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or(MODEL_FILE)
            .to_string();
        json!({
            "status": inner.status.clone(),
            "ready": ready,
            "owned": inner.owned,
            "pid": inner.pid,
            "port": PORT,
            "alias": ALIAS,
            "endpoint": format!("http://127.0.0.1:{PORT}/v1"),
            "model": active_model.to_string_lossy().into_owned(),
            "modelFile": model_file,
            "modelDefault": is_default_model_name(
                active_model
                    .file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("")
            ),
            "engine": active_engine.to_string_lossy().into_owned(),
            "startedAt": inner.started_at.clone(),
            "lastCheck": inner.last_check.clone(),
            "error": inner.error.clone(),
            "logFile": inner.log_file.clone(),
            "engineLog": inner.engine_log.clone(),
            "dataDir": crate::storage::native_dir().to_string_lossy().into_owned(),
            "logsDir": crate::storage::log_dir().to_string_lossy().into_owned(),
            "inferenceDir": inference_dir().to_string_lossy().into_owned(),
            "portable": crate::storage::is_portable()
        })
    }

    pub fn spawn(self: Arc<Self>) {
        let _ = thread::Builder::new()
            .name("qwen-runner".to_string())
            .spawn(move || {
                let _ = self.start();
                self.monitor_loop();
            });
    }

    pub fn start(&self) -> Value {
        let _op = self.op.lock().unwrap_or_else(|err| err.into_inner());
        if self.shutdown.load(Ordering::SeqCst) {
            return self.status_json();
        }
        let already_running = {
            let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            let engine = engine_path();
            let model = model_path();
            inner.engine = engine.to_string_lossy().into_owned();
            inner.model = model.to_string_lossy().into_owned();
            inner.child.is_some() && matches!(inner.status.as_str(), "ready" | "starting")
        };
        if already_running {
            return self.status_json();
        }
        if external_ready() {
            {
                let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
                inner.status = "external".to_string();
                inner.owned = false;
                inner.pid = None;
                inner.error = None;
                inner.started_at = Some(crate::bridge::now_iso8601());
                inner.last_check = Some(crate::bridge::now_iso8601());
            }
            crate::storage::append_log(
                "qwen.log",
                "Using existing local Qwen server on 127.0.0.1:49351.",
            );
            return self.status_json();
        }
        let engine = engine_path();
        let model = model_path();
        if !engine.is_file() {
            return self.fail(
                "unavailable",
                &format!("llama-server not found: {}", engine.display()),
            );
        }
        if !model.is_file() {
            return self.fail(
                "unavailable",
                &format!("Qwen model not found: {}", model.display()),
            );
        }
        self.set_state("checking", None);
        let is_default_model = model
            .file_name()
            .and_then(|name| name.to_str())
            .map(is_default_model_name)
            .unwrap_or(false);
        if is_default_model {
            crate::storage::append_log("qwen.log", "Verifying local Qwen model hash.");
            match sha256_file(&model) {
                Ok(hash) if hash.eq_ignore_ascii_case(MODEL_SHA256) => {}
                Ok(_) => return self.fail("error", "Unexpected model file."),
                Err(err) => {
                    return self.fail("error", &format!("Could not read Qwen model: {err}"));
                }
            }
        }
        if self.shutdown.load(Ordering::SeqCst) {
            self.set_state("stopped", None);
            return self.status_json();
        }
        if port_connectable(PORT) {
            return self.fail("error", "Local AI port is busy.");
        }
        let mut command = Command::new(&engine);
        for arg in engine_args(&model) {
            command.arg(arg);
        }
        if let Some(parent) = engine.parent() {
            command.current_dir(parent);
        }
        command.stdin(Stdio::null());
        match open_engine_log() {
            Some(file) => match file.try_clone() {
                Ok(error_file) => {
                    command.stdout(Stdio::from(file));
                    command.stderr(Stdio::from(error_file));
                }
                Err(_) => {
                    command.stdout(Stdio::null());
                    command.stderr(Stdio::null());
                }
            },
            None => {
                command.stdout(Stdio::null());
                command.stderr(Stdio::null());
            }
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(err) => {
                return self.fail("error", &format!("Could not start llama-server: {err}"));
            }
        };
        let pid = child.id();
        {
            let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            inner.status = "starting".to_string();
            inner.owned = true;
            inner.pid = Some(pid);
            inner.started_at = Some(crate::bridge::now_iso8601());
            inner.last_check = Some(crate::bridge::now_iso8601());
            inner.error = None;
            inner.child = Some(child);
        }
        crate::storage::append_log(
            "qwen.log",
            &format!("Started llama-server (PID {pid}) on 127.0.0.1:{PORT}."),
        );
        let deadline = Instant::now() + START_TIMEOUT;
        loop {
            if self.shutdown.load(Ordering::SeqCst) {
                self.kill_owned();
                self.set_state("stopped", None);
                crate::storage::append_log("qwen.log", "Qwen startup cancelled by shutdown.");
                return self.status_json();
            }
            let exit_code = {
                let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
                let outcome = match inner.child.as_mut() {
                    Some(probe) => match probe.try_wait() {
                        Ok(Some(status)) => Some(status.code()),
                        Ok(None) => None,
                        Err(_) => Some(None),
                    },
                    None => Some(None),
                };
                if outcome.is_some() {
                    inner.child = None;
                    inner.owned = false;
                    inner.pid = None;
                }
                outcome
            };
            if let Some(code) = exit_code {
                let detail = code
                    .map(|value| value.to_string())
                    .unwrap_or_else(|| "unknown".to_string());
                return self.fail(
                    "error",
                    &format!("Local inference stopped: {detail}"),
                );
            }
            if local_ready() {
                break;
            }
            if Instant::now() >= deadline {
                return self.fail("error", "Startup timed out.");
            }
            thread::sleep(Duration::from_millis(400));
        }
        #[cfg(windows)]
        {
            let owner = listener_pid(PORT);
            if owner != Some(pid) {
                return self.fail("error", "Unexpected process.");
            }
        }
        let child_missing = {
            let inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            inner.child.is_none()
        };
        if child_missing {
            return self.fail("error", "Local inference stopped: unknown");
        }
        {
            let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            inner.status = "ready".to_string();
            inner.owned = true;
            inner.pid = Some(pid);
            inner.error = None;
            inner.last_check = Some(crate::bridge::now_iso8601());
        }
        crate::storage::append_log(
            "qwen.log",
            &format!("Local Qwen ready as {ALIAS} (PID {pid})."),
        );
        self.status_json()
    }

    pub fn on_model_changed(&self) {
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        if matches!(
            inner.status.as_str(),
            "error" | "unavailable" | "stopped"
        ) {
            inner.status = "stopped".to_string();
            inner.owned = false;
            inner.pid = None;
            inner.error = None;
            inner.last_check = Some(crate::bridge::now_iso8601());
        }
        inner.model = model_path().to_string_lossy().into_owned();
        inner.engine = engine_path().to_string_lossy().into_owned();
    }

    pub fn stop(&self) -> Value {
        let _op = self.op.lock().unwrap_or_else(|err| err.into_inner());
        let stopped = self.kill_owned();
        let now = crate::bridge::now_iso8601();
        {
            let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            if inner.status == "external" {
                inner.last_check = Some(now);
            } else {
                inner.status = "stopped".to_string();
                inner.owned = false;
                inner.pid = None;
                inner.error = None;
                inner.last_check = Some(now);
            }
        }
        if let Some(pid) = stopped {
            crate::storage::append_log(
                "qwen.log",
                &format!("Stopped local Qwen (PID {pid})."),
            );
        }
        self.status_json()
    }

    pub fn shutdown(&self) {
        self.shutdown.store(true, Ordering::SeqCst);
        let stopped = self.kill_owned();
        let now = crate::bridge::now_iso8601();
        {
            let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            let was_external = inner.status == "external";
            inner.child = None;
            inner.owned = false;
            inner.pid = None;
            inner.status = "stopped".to_string();
            inner.last_check = Some(now);
            if was_external {
                crate::storage::append_log(
                    "qwen.log",
                    "LuciStudio closed; external local Qwen server left running.",
                );
            }
        }
        if let Some(pid) = stopped {
            crate::storage::append_log(
                "qwen.log",
                &format!("LuciStudio closed; stopped local Qwen (PID {pid})."),
            );
        }
    }

    fn monitor_loop(self: Arc<Self>) {
        let mut tick: u64 = 0;
        let mut health_failures: u32 = 0;
        while !self.shutdown.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_secs(2));
            if self.shutdown.load(Ordering::SeqCst) {
                break;
            }
            tick += 1;
            let mut exit_code: Option<Option<i32>> = None;
            let snapshot;
            {
                let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
                if let Some(child) = inner.child.as_mut() {
                    match child.try_wait() {
                        Ok(Some(status)) => exit_code = Some(status.code()),
                        Ok(None) => {}
                        Err(_) => exit_code = Some(None),
                    }
                    if exit_code.is_some() {
                        inner.child = None;
                        inner.owned = false;
                        inner.pid = None;
                    }
                }
                snapshot = (
                    inner.status.clone(),
                    inner.owned,
                    inner.child.is_some(),
                );
            }
            if let Some(code) = exit_code {
                let detail = code
                    .map(|value| value.to_string())
                    .unwrap_or_else(|| "unknown".to_string());
                let message = format!("Local inference stopped: {detail}");
                self.set_state("error", Some(message.as_str()));
                crate::storage::append_log("qwen.log", &message);
                continue;
            }
            if tick % 3 != 0 {
                continue;
            }
            let (status, owned, has_child) = snapshot;
            if has_child || owned {
                let ok = qwen_health_ok();
                let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
                if inner.child.is_some() && inner.owned {
                    inner.last_check = Some(crate::bridge::now_iso8601());
                    if ok {
                        health_failures = 0;
                        if inner.status == "unhealthy" {
                            inner.status = "ready".to_string();
                            inner.error = None;
                            crate::storage::append_log(
                                "qwen.log",
                                "Local Qwen is responding again.",
                            );
                        }
                    } else {
                        health_failures = health_failures.saturating_add(1);
                        if health_failures >= 2 && inner.status == "ready" {
                            inner.status = "unhealthy".to_string();
                            inner.error = Some("Local inference is not responding.".to_string());
                            crate::storage::append_log(
                                "qwen.log",
                                "Local Qwen health check failed.",
                            );
                        }
                    }
                }
            } else if status == "external" {
                let ok = local_ready();
                if !ok {
                    self.set_state("stopped", None);
                    crate::storage::append_log(
                        "qwen.log",
                        "Existing local Qwen server stopped.",
                    );
                } else {
                    let mut inner = self
                        .inner
                        .lock()
                        .unwrap_or_else(|err| err.into_inner());
                    if inner.status == "external" {
                        inner.last_check = Some(crate::bridge::now_iso8601());
                    }
                }
            }
        }
    }

    fn kill_owned(&self) -> Option<u32> {
        let child = {
            let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
            inner.child.take()
        };
        let mut child = child?;
        let pid = child.id();
        kill_process(&mut child);
        Some(pid)
    }

    fn set_state(&self, status: &str, error: Option<&str>) {
        let mut inner = self.inner.lock().unwrap_or_else(|err| err.into_inner());
        inner.status = status.to_string();
        inner.error = error.map(|value| value.to_string());
        inner.last_check = Some(crate::bridge::now_iso8601());
        if status != "ready" && status != "unhealthy" && status != "external" {
            inner.owned = false;
            inner.pid = None;
        }
    }

    fn fail(&self, status: &str, message: &str) -> Value {
        self.kill_owned();
        self.set_state(status, Some(message));
        crate::storage::append_log("qwen.log", message);
        self.status_json()
    }
}

impl Drop for QwenRunner {
    fn drop(&mut self) {
        if let Ok(mut inner) = self.inner.lock() {
            if let Some(mut child) = inner.child.take() {
                kill_process(&mut child);
            }
        }
    }
}

fn engine_args(model: &Path) -> Vec<OsString> {
    let mut args: Vec<OsString> = Vec::new();
    for arg in [
        "--offline",
        "--no-ui",
        "--no-agent",
        "--no-ui-mcp-proxy",
        "--no-slots",
        "--no-cache-prompt",
        "--log-disable",
        "--host",
        "127.0.0.1",
        "--port",
    ] {
        args.push(OsString::from(arg));
    }
    args.push(OsString::from(PORT.to_string()));
    for arg in [
        "--cors-origins",
        "http://tauri.localhost,https://tauri.localhost",
        "--no-cors-credentials",
        "--alias",
        ALIAS,
        "--ctx-size",
        "4096",
        "--parallel",
        "1",
        "--threads",
        "4",
        "--model",
    ] {
        args.push(OsString::from(arg));
    }
    args.push(model.as_os_str().to_os_string());
    args
}

fn open_engine_log() -> Option<File> {
    let path = crate::storage::log_file("llama-server.log");
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    OpenOptions::new().create(true).append(true).open(path).ok()
}

fn http_json(url: &str) -> Option<Value> {
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(2))
        .build();
    let response = agent.get(url).call().ok()?;
    let text = response.into_string().ok()?;
    serde_json::from_str(&text).ok()
}

fn qwen_health_ok() -> bool {
    http_json(&format!("http://127.0.0.1:{PORT}/health"))
        .and_then(|value| {
            value
                .get("status")
                .and_then(Value::as_str)
                .map(|status| status == "ok")
        })
        .unwrap_or(false)
}

fn qwen_alias_ok() -> bool {
    http_json(&format!("http://127.0.0.1:{PORT}/v1/models"))
        .and_then(|value| {
            value
                .get("data")
                .and_then(Value::as_array)
                .map(|items| {
                    items.iter().any(|item| {
                        item.get("id").and_then(Value::as_str) == Some(ALIAS)
                    })
                })
        })
        .unwrap_or(false)
}

fn local_ready() -> bool {
    qwen_health_ok() && qwen_alias_ok()
}

fn external_ready() -> bool {
    local_ready()
}

fn port_connectable(port: u16) -> bool {
    let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    TcpStream::connect_timeout(&address, Duration::from_millis(600)).is_ok()
}

#[cfg(windows)]
fn listener_pid(port: u16) -> Option<u32> {
    use std::os::windows::process::CommandExt;
    let output = Command::new("netstat")
        .arg("-ano")
        .arg("-p")
        .arg("tcp")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(0x08000000)
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let needle = format!("127.0.0.1:{port}");
    for line in text.lines() {
        let columns: Vec<&str> = line.split_whitespace().collect();
        if columns.len() < 5 {
            continue;
        }
        if !columns[0].eq_ignore_ascii_case("TCP") {
            continue;
        }
        if columns[1] != needle.as_str() {
            continue;
        }
        if let Ok(pid) = columns[4].parse::<u32>() {
            return Some(pid);
        }
    }
    None
}

#[cfg(not(windows))]
fn listener_pid(_port: u16) -> Option<u32> {
    None
}

fn kill_process(child: &mut Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let pid_text = child.id().to_string();
        let _ = Command::new("taskkill")
            .arg("/PID")
            .arg(pid_text)
            .arg("/T")
            .arg("/F")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x08000000)
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

const SHA256_K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
];

fn sha256_compress(state: &mut [u32; 8], block: &[u8]) {
    let mut words = [0u32; 64];
    for index in 0..16 {
        let offset = index * 4;
        words[index] = u32::from_be_bytes([
            block[offset],
            block[offset + 1],
            block[offset + 2],
            block[offset + 3],
        ]);
    }
    for index in 16..64 {
        let s0 = words[index - 15].rotate_right(7)
            ^ words[index - 15].rotate_right(18)
            ^ (words[index - 15] >> 3);
        let s1 = words[index - 2].rotate_right(17)
            ^ words[index - 2].rotate_right(19)
            ^ (words[index - 2] >> 10);
        words[index] = words[index - 16]
            .wrapping_add(s0)
            .wrapping_add(words[index - 7])
            .wrapping_add(s1);
    }
    let mut a = state[0];
    let mut b = state[1];
    let mut c = state[2];
    let mut d = state[3];
    let mut e = state[4];
    let mut f = state[5];
    let mut g = state[6];
    let mut h = state[7];
    for index in 0..64 {
        let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
        let ch = (e & f) ^ ((!e) & g);
        let temp1 = h
            .wrapping_add(s1)
            .wrapping_add(ch)
            .wrapping_add(SHA256_K[index])
            .wrapping_add(words[index]);
        let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
        let maj = (a & b) ^ (a & c) ^ (b & c);
        let temp2 = s0.wrapping_add(maj);
        h = g;
        g = f;
        f = e;
        e = d.wrapping_add(temp1);
        d = c;
        c = b;
        b = a;
        a = temp1.wrapping_add(temp2);
    }
    state[0] = state[0].wrapping_add(a);
    state[1] = state[1].wrapping_add(b);
    state[2] = state[2].wrapping_add(c);
    state[3] = state[3].wrapping_add(d);
    state[4] = state[4].wrapping_add(e);
    state[5] = state[5].wrapping_add(f);
    state[6] = state[6].wrapping_add(g);
    state[7] = state[7].wrapping_add(h);
}

fn sha256_file(path: &Path) -> io::Result<String> {
    sha256_file_with_progress(path, |_, _| true).map(|value| value.unwrap_or_default())
}

pub(crate) fn sha256_file_with_progress<F>(path: &Path, mut progress: F) -> io::Result<Option<String>>
where
    F: FnMut(u64, u64) -> bool,
{
    let total_bytes = fs::metadata(path).map(|meta| meta.len()).unwrap_or(0);
    let mut file = fs::File::open(path)?;
    let mut state: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let mut pending: Vec<u8> = Vec::with_capacity(128);
    let mut buffer = vec![0u8; 1024 * 1024];
    let mut total: u64 = 0;
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        total = total.wrapping_add(read as u64);
        let mut data = &buffer[..read];
        if !pending.is_empty() {
            let need = 64 - pending.len();
            let take = need.min(data.len());
            pending.extend_from_slice(&data[..take]);
            data = &data[take..];
            if pending.len() == 64 {
                sha256_compress(&mut state, &pending);
                pending.clear();
            }
        }
        while data.len() >= 64 {
            sha256_compress(&mut state, &data[..64]);
            data = &data[64..];
        }
        if !data.is_empty() {
            pending.extend_from_slice(data);
        }
        if !progress(total, total_bytes) {
            return Ok(None);
        }
    }
    let bit_len = total.wrapping_mul(8);
    pending.push(0x80);
    while pending.len() % 64 != 56 {
        pending.push(0);
    }
    pending.extend_from_slice(&bit_len.to_be_bytes());
    for block in pending.chunks_exact(64) {
        sha256_compress(&mut state, block);
    }
    let mut out = String::with_capacity(64);
    for word in state {
        out.push_str(&format!("{word:08x}"));
    }
    Ok(Some(out))
}
