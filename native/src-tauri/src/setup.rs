use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const ENGINE_TAG: &str = "b13749";
const ENGINE_ZIP_FILE: &str = "llama-b13749-bin-win-cpu-x64.zip";
const ENGINE_URL: &str =
    "https://github.com/ggml-org/llama.cpp/releases/download/b13749/llama-b13749-bin-win-cpu-x64.zip";
const ENGINE_SIZE: u64 = 27_795_538;
const MODEL_URL: &str =
    "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf";
const MODEL_SIZE: u64 = 1_117_320_768;
const EXTRACT_BUFFER: u64 = 160 * 1024 * 1024;

struct SetupInner {
    phase: String,
    step: String,
    running: bool,
    message: String,
    error: Option<String>,
    downloaded: u64,
    total: u64,
    speed: u64,
    eta: Option<u64>,
    model_verified: bool,
}

pub struct QwenSetup {
    inner: Mutex<SetupInner>,
    cancel: AtomicBool,
    running: AtomicBool,
}

enum SetupError {
    Cancelled,
    Failed(String),
}

impl QwenSetup {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(SetupInner {
                phase: "idle".to_string(),
                step: String::new(),
                running: false,
                message: String::new(),
                error: None,
                downloaded: 0,
                total: 0,
                speed: 0,
                eta: None,
                model_verified: false,
            }),
            cancel: AtomicBool::new(false),
            running: AtomicBool::new(false),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, SetupInner> {
        self.inner.lock().unwrap_or_else(|err| err.into_inner())
    }

    fn is_cancelled(&self) -> bool {
        self.cancel.load(Ordering::SeqCst)
    }

    pub fn status_json(&self) -> Value {
        let (
            mut phase,
            mut step,
            running,
            mut message,
            error,
            downloaded,
            mut total,
            speed,
            eta,
            model_verified_state,
        ) = {
            let inner = self.lock();
            (
                inner.phase.clone(),
                inner.step.clone(),
                inner.running,
                inner.message.clone(),
                inner.error.clone(),
                inner.downloaded,
                inner.total,
                inner.speed,
                inner.eta,
                inner.model_verified,
            )
        };
        let engine_path = crate::qwen::engine_path();
        let model_path = crate::qwen::model_path();
        let model_file = model_file_name(&model_path);
        let model_default = crate::qwen::is_default_model_name(&model_file);
        let engine_exists = engine_path.is_file() && file_len(&engine_path) > 0;
        let model_bytes = file_len(&model_path);
        let model_exists = if model_default {
            model_path.is_file() && model_bytes == MODEL_SIZE
        } else {
            model_path.is_file() && model_bytes > 0
        };
        let model_verified = if model_default {
            model_verified_state && model_exists
        } else {
            model_exists
        };
        if step.is_empty() {
            step = if !engine_exists {
                "engine".to_string()
            } else {
                "model".to_string()
            };
        }
        if !running && (phase == "idle" || phase == "ready") {
            if !engine_exists {
                step = "engine".to_string();
                phase = "idle".to_string();
                message = "Download llama-server to get started.".to_string();
                total = ENGINE_SIZE;
            } else if model_default && !model_exists {
                step = "model".to_string();
                phase = "idle".to_string();
                message = "Download the Qwen model to continue.".to_string();
                total = MODEL_SIZE;
            } else if !model_exists {
                step = "model".to_string();
                phase = "idle".to_string();
                message = format!(
                    "Selected model file not found: {model_file}. Import it or choose another model in Settings."
                );
                total = 0;
            } else if model_default && !model_verified {
                step = "verify".to_string();
                phase = "idle".to_string();
                message = "Verify the Qwen model file.".to_string();
                total = MODEL_SIZE;
            } else {
                step = "ready".to_string();
                phase = "ready".to_string();
                message = "Local AI is ready.".to_string();
                total = if model_default { MODEL_SIZE } else { model_bytes };
            }
        }
        let percent = if phase == "ready" {
            100.0
        } else if total > 0 {
            ((downloaded as f64 / total as f64) * 100.0).min(100.0)
        } else {
            0.0
        };
        let inference_dir = crate::qwen::inference_dir();
        let free = disk_free_bytes(&inference_dir);
        let model_needed = model_default && !model_exists;
        let required = disk_required_bytes(engine_exists, model_needed);
        let engine_log = crate::storage::log_file("llama-server.log");
        let log_tail = read_tail(&engine_log, 5000);
        let model_url = if model_default { MODEL_URL } else { "" };
        let model_size_expected = if model_default { MODEL_SIZE } else { model_bytes };
        let model_sha256 = if model_default {
            crate::qwen::MODEL_SHA256
        } else {
            ""
        };
        json!({
            "phase": phase,
            "step": step,
            "running": running,
            "message": message,
            "error": error,
            "downloaded": downloaded,
            "total": total,
            "percent": percent,
            "speed": speed,
            "eta": eta,
            "engineExists": engine_exists,
            "modelExists": model_path.is_file(),
            "modelReady": model_exists,
            "modelBytes": model_bytes,
            "modelVerified": model_verified,
            "activeModel": model_file,
            "activeModelDefault": model_default,
            "diskFree": free.unwrap_or(0),
            "diskRequired": required,
            "engineUrl": ENGINE_URL,
            "engineSize": ENGINE_SIZE,
            "engineFile": format!("{ENGINE_ZIP_FILE} ({ENGINE_TAG})"),
            "modelUrl": model_url,
            "modelSizeExpected": model_size_expected,
            "modelSha256": model_sha256,
            "inferenceDir": inference_dir.to_string_lossy().into_owned(),
            "enginePath": engine_path.to_string_lossy().into_owned(),
            "modelPath": model_path.to_string_lossy().into_owned(),
            "logFile": engine_log.to_string_lossy().into_owned(),
            "logTail": log_tail
        })
    }

    pub fn start(self: &Arc<Self>) -> Value {
        if self.running.swap(true, Ordering::SeqCst) {
            return self.status_json();
        }
        self.cancel.store(false, Ordering::SeqCst);
        {
            let mut inner = self.lock();
            inner.phase = "downloading".to_string();
            inner.running = true;
            inner.error = None;
            inner.message = "Preparing Local AI setup…".to_string();
            inner.downloaded = 0;
            inner.total = 0;
            inner.speed = 0;
            inner.eta = None;
        }
        let worker = Arc::clone(self);
        let spawned = thread::Builder::new()
            .name("qwen-setup".to_string())
            .spawn(move || {
                let outcome = worker.run_setup();
                {
                    let mut inner = worker.lock();
                    inner.running = false;
                    inner.speed = 0;
                    inner.eta = None;
                    match outcome {
                        Ok(()) => {
                            inner.phase = "ready".to_string();
                            inner.step = "ready".to_string();
                            inner.message = "Local AI is ready.".to_string();
                            inner.error = None;
                            inner.model_verified = true;
                        }
                        Err(SetupError::Cancelled) => {
                            inner.phase = "cancelled".to_string();
                            inner.message =
                                "Setup cancelled. Partial downloads are kept for resume.".to_string();
                            inner.error = None;
                        }
                        Err(SetupError::Failed(message)) => {
                            inner.phase = "error".to_string();
                            inner.error = Some(message.clone());
                            inner.message = message;
                        }
                    }
                }
                worker.running.store(false, Ordering::SeqCst);
            });
        if spawned.is_err() {
            let mut inner = self.lock();
            inner.running = false;
            inner.phase = "error".to_string();
            inner.message = "Could not start the setup worker.".to_string();
            inner.error = Some(inner.message.clone());
            self.running.store(false, Ordering::SeqCst);
        }
        self.status_json()
    }

    pub fn cancel(&self) -> Value {
        if self.running.load(Ordering::SeqCst) {
            self.cancel.store(true, Ordering::SeqCst);
            let mut inner = self.lock();
            if inner.running {
                inner.message = "Cancelling…".to_string();
            }
        }
        self.status_json()
    }

    pub fn on_model_changed(&self) {
        let mut inner = self.lock();
        inner.model_verified = false;
        if inner.running {
            self.cancel.store(true, Ordering::SeqCst);
        } else {
            inner.phase = "idle".to_string();
            inner.step = String::new();
            inner.message = String::new();
            inner.error = None;
            inner.downloaded = 0;
            inner.total = 0;
            inner.speed = 0;
            inner.eta = None;
        }
    }

    fn update_progress(
        &self,
        step: &str,
        phase: &str,
        downloaded: u64,
        total: u64,
        speed: u64,
        eta: Option<u64>,
        message: &str,
    ) {
        let mut inner = self.lock();
        inner.step = step.to_string();
        inner.phase = phase.to_string();
        inner.downloaded = downloaded;
        inner.total = total;
        inner.speed = speed;
        inner.eta = eta;
        inner.message = message.to_string();
    }

    fn run_setup(&self) -> Result<(), SetupError> {
        let inference = crate::qwen::inference_dir();
        fs::create_dir_all(&inference)
            .map_err(|err| failed(format!("Could not create the inference folder: {err}")))?;
        let engine_path = crate::qwen::engine_path();
        let engine_dir = engine_path
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| inference.clone());
        fs::create_dir_all(&engine_dir)
            .map_err(|err| failed(format!("Could not create the engine folder: {err}")))?;
        let model_path = crate::qwen::model_path();
        let model_file = model_file_name(&model_path);
        let model_default = crate::qwen::is_default_model_name(&model_file);
        if let Some(parent) = model_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|err| failed(format!("Could not create the model folder: {err}")))?;
        }
        if self.is_cancelled() {
            return Err(SetupError::Cancelled);
        }
        if model_default && model_path.is_file() && file_len(&model_path) != MODEL_SIZE {
            let _ = fs::remove_file(&model_path);
        }
        let engine_exists = engine_path.is_file() && file_len(&engine_path) > 0;
        let model_exists = if model_default {
            model_path.is_file() && file_len(&model_path) == MODEL_SIZE
        } else {
            model_path.is_file() && file_len(&model_path) > 0
        };
        let model_needed = model_default && !model_exists;
        self.check_disk_space(engine_exists, model_needed)?;
        if !engine_exists {
            self.update_progress(
                "engine",
                "downloading",
                0,
                ENGINE_SIZE,
                0,
                None,
                "Downloading llama-server…",
            );
            self.download_engine(&engine_path, &engine_dir)?;
            if self.is_cancelled() {
                return Err(SetupError::Cancelled);
            }
        }
        if self.is_cancelled() {
            return Err(SetupError::Cancelled);
        }
        if model_default {
            if !model_exists {
                if model_path.is_file() {
                    let _ = fs::remove_file(&model_path);
                }
                self.check_disk_space(true, true)?;
                self.update_progress(
                    "model",
                    "downloading",
                    0,
                    MODEL_SIZE,
                    0,
                    None,
                    "Downloading Qwen model…",
                );
                self.download_model(&model_path)?;
                let mut inner = self.lock();
                inner.model_verified = false;
            }
            if file_len(&model_path) != MODEL_SIZE {
                return Err(failed(
                    "Downloaded Qwen model size does not match the expected size.",
                ));
            }
            let verified_already = {
                let inner = self.lock();
                inner.model_verified
            };
            if !verified_already {
                self.verify_model(&model_path)?;
            }
        } else if !model_path.is_file() || file_len(&model_path) == 0 {
            return Err(failed(format!(
                "Selected model file not found: {model_file}. Import it or choose another model in Settings."
            )));
        } else {
            let mut inner = self.lock();
            inner.model_verified = true;
        }
        Ok(())
    }

    fn check_disk_space(&self, engine_exists: bool, model_needed: bool) -> Result<(), SetupError> {
        let inference = crate::qwen::inference_dir();
        let Some(free) = disk_free_bytes(&inference) else {
            return Ok(());
        };
        let required = disk_required_bytes(engine_exists, model_needed);
        if free < required {
            return Err(failed(format!(
                "Not enough free disk space: need {}, available {}.",
                format_bytes(required),
                format_bytes(free)
            )));
        }
        Ok(())
    }

    fn download_engine(&self, engine_path: &Path, engine_dir: &Path) -> Result<(), SetupError> {
        let zip_final = engine_dir.join(ENGINE_ZIP_FILE);
        let zip_part = engine_dir.join(format!("{ENGINE_ZIP_FILE}.part"));
        let zip_ok = zip_final.is_file() && file_len(&zip_final) == ENGINE_SIZE;
        if !zip_ok {
            self.download_file(
                ENGINE_URL,
                &zip_part,
                ENGINE_SIZE,
                "engine",
                "llama-server engine",
            )?;
            if self.is_cancelled() {
                return Err(SetupError::Cancelled);
            }
            if zip_final.exists() {
                let _ = fs::remove_file(&zip_final);
            }
            fs::rename(&zip_part, &zip_final)
                .map_err(|err| failed(format!("Could not finish the engine download: {err}")))?;
        }
        if self.is_cancelled() {
            return Err(SetupError::Cancelled);
        }
        self.update_progress(
            "engine",
            "extracting",
            ENGINE_SIZE,
            ENGINE_SIZE,
            0,
            None,
            "Extracting llama-server…",
        );
        crate::storage::append_log("qwen.log", "Extracting llama-server engine archive.");
        extract_engine_archive(&zip_final, engine_dir, engine_path)?;
        let _ = fs::remove_file(&zip_final);
        if !engine_path.is_file() || file_len(engine_path) == 0 {
            return Err(failed(
                "llama-server.exe was not found after extracting the engine archive.",
            ));
        }
        crate::storage::append_log("qwen.log", "llama-server engine installed.");
        if self.is_cancelled() {
            return Err(SetupError::Cancelled);
        }
        Ok(())
    }

    fn download_model(&self, model_path: &Path) -> Result<(), SetupError> {
        let part = part_path(model_path);
        self.download_file(
            MODEL_URL,
            &part,
            MODEL_SIZE,
            "model",
            "Qwen model",
        )?;
        if self.is_cancelled() {
            return Err(SetupError::Cancelled);
        }
        if model_path.exists() {
            let _ = fs::remove_file(model_path);
        }
        fs::rename(&part, model_path)
            .map_err(|err| failed(format!("Could not finish the Qwen model download: {err}")))?;
        crate::storage::append_log("qwen.log", "Qwen model download complete.");
        Ok(())
    }

    fn download_file(
        &self,
        url: &str,
        part: &Path,
        expected_size: u64,
        step: &str,
        label: &str,
    ) -> Result<(), SetupError> {
        if let Some(parent) = part.parent() {
            fs::create_dir_all(parent)
                .map_err(|err| failed(format!("Could not create the download folder: {err}")))?;
        }
        let mut existing = file_len(part);
        if existing > expected_size {
            let _ = fs::remove_file(part);
            existing = 0;
        }
        if expected_size > 0 && existing == expected_size {
            self.update_progress(
                step,
                "downloading",
                existing,
                expected_size,
                0,
                Some(0),
                &format!("{label} is downloaded."),
            );
            return Ok(());
        }
        let agent = ureq::AgentBuilder::new()
            .user_agent("LuciStudio")
            .timeout_connect(Duration::from_secs(15))
            .timeout_read(Duration::from_secs(30))
            .timeout_write(Duration::from_secs(15))
            .redirects(10)
            .build();
        let range_value = format!("bytes={existing}-");
        let mut request = agent.get(url).set("Accept", "*/*");
        if existing > 0 {
            request = request.set("Range", range_value.as_str());
        }
        let response = match request.call() {
            Ok(response) => response,
            Err(ureq::Error::Status(code, _)) if code == 416 && existing > 0 => {
                if expected_size > 0 && existing == expected_size {
                    return Ok(());
                }
                let _ = fs::remove_file(part);
                return Err(failed(format!(
                    "The download server rejected the resume request (HTTP {code}). Retry."
                )));
            }
            Err(ureq::Error::Status(code, _)) => {
                return Err(failed(format!("Download failed (HTTP {code}).")));
            }
            Err(_) => return Err(failed("Could not reach the download server.")),
        };
        let status = response.status();
        if !(200..300).contains(&status) {
            return Err(failed(format!("Download failed (HTTP {status}).")));
        }
        let append = status == 206 && existing > 0;
        let total = expected_size;
        let mut downloaded = if append { existing } else { 0 };
        let mut file = if append {
            OpenOptions::new()
                .create(true)
                .append(true)
                .open(part)
                .map_err(|err| failed(format!("Could not open the partial download: {err}")))?
        } else {
            OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(part)
                .map_err(|err| failed(format!("Could not open the download file: {err}")))?
        };
        let start_message = if downloaded > 0 {
            format!("Resuming {label}…")
        } else {
            format!("Downloading {label}…")
        };
        self.update_progress(
            step,
            "downloading",
            downloaded,
            total,
            0,
            None,
            &start_message,
        );
        let mut reader = response.into_reader();
        let mut buffer = vec![0u8; 256 * 1024];
        let mut last_emit = Instant::now();
        let mut last_bytes = downloaded;
        let mut speed = 0u64;
        let mut eta: Option<u64> = None;
        loop {
            if self.is_cancelled() {
                let _ = file.flush();
                return Err(SetupError::Cancelled);
            }
            let read = match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(read) => read,
                Err(err) => {
                    let _ = file.flush();
                    return Err(failed(format!(
                        "Download interrupted: {err}. Retry to resume."
                    )));
                }
            };
            file.write_all(&buffer[..read])
                .map_err(|err| failed(format!("Could not write the downloaded file: {err}")))?;
            downloaded = downloaded.saturating_add(read as u64);
            if last_emit.elapsed() >= Duration::from_millis(150)
                || (total > 0 && downloaded >= total)
            {
                let elapsed = last_emit.elapsed().as_secs_f64().max(0.001);
                let delta = downloaded.saturating_sub(last_bytes);
                speed = (delta as f64 / elapsed) as u64;
                eta = if speed > 0 && total > 0 {
                    Some(((total.saturating_sub(downloaded)) as f64 / speed as f64) as u64)
                } else {
                    None
                };
                self.update_progress(
                    step,
                    "downloading",
                    downloaded,
                    total,
                    speed,
                    eta,
                    &format!("Downloading {label}…"),
                );
                last_emit = Instant::now();
                last_bytes = downloaded;
            }
        }
        let _ = file.flush();
        if total > 0 && downloaded < total {
            self.update_progress(
                step,
                "downloading",
                downloaded,
                total,
                speed,
                eta,
                "Download interrupted. Retry to resume.",
            );
            return Err(failed(format!(
                "Download unfinished. Retry to resume the {label} download."
            )));
        }
        if total > 0 && downloaded > total {
            return Err(failed(format!(
                "Downloaded {label} is larger than the expected size."
            )));
        }
        self.update_progress(
            step,
            "downloading",
            downloaded,
            total,
            0,
            Some(0),
            &format!("{label} downloaded."),
        );
        Ok(())
    }

    fn verify_model(&self, model_path: &Path) -> Result<(), SetupError> {
        self.update_progress(
            "verify",
            "verifying",
            0,
            MODEL_SIZE,
            0,
            None,
            "Verifying Qwen model SHA-256…",
        );
        let mut last_emit = Instant::now();
        let mut last_bytes = 0u64;
        let mut speed = 0u64;
        let mut eta: Option<u64> = None;
        let result = crate::qwen::sha256_file_with_progress(model_path, |done, _total| {
            if self.is_cancelled() {
                return false;
            }
            if last_emit.elapsed() >= Duration::from_millis(150) || done >= MODEL_SIZE {
                let elapsed = last_emit.elapsed().as_secs_f64().max(0.001);
                let delta = done.saturating_sub(last_bytes);
                speed = (delta as f64 / elapsed) as u64;
                eta = if speed > 0 {
                    Some(((MODEL_SIZE.saturating_sub(done)) as f64 / speed as f64) as u64)
                } else {
                    None
                };
                self.update_progress(
                    "verify",
                    "verifying",
                    done,
                    MODEL_SIZE,
                    speed,
                    eta,
                    "Verifying Qwen model SHA-256…",
                );
                last_emit = Instant::now();
                last_bytes = done;
            }
            true
        });
        match result {
            Ok(Some(hash)) if hash.eq_ignore_ascii_case(crate::qwen::MODEL_SHA256) => {
                let mut inner = self.lock();
                inner.model_verified = true;
                inner.phase = "ready".to_string();
                inner.step = "ready".to_string();
                inner.downloaded = MODEL_SIZE;
                inner.total = MODEL_SIZE;
                inner.speed = 0;
                inner.eta = Some(0);
                inner.message = "Local AI is ready.".to_string();
                inner.error = None;
                crate::storage::append_log("qwen.log", "Qwen model SHA-256 verified.");
                Ok(())
            }
            Ok(Some(_)) => {
                let _ = fs::remove_file(model_path);
                let mut inner = self.lock();
                inner.model_verified = false;
                inner.phase = "error".to_string();
                inner.step = "verify".to_string();
                inner.error =
                    Some("Model checksum mismatch. Retry to download the model again.".to_string());
                Err(failed(
                    "Model checksum mismatch. Retry to download the model again.",
                ))
            }
            Ok(None) => Err(SetupError::Cancelled),
            Err(err) => Err(failed(format!(
                "Could not read the Qwen model for verification: {err}"
            ))),
        }
    }
}

fn failed(message: impl Into<String>) -> SetupError {
    SetupError::Failed(message.into())
}

fn file_len(path: &Path) -> u64 {
    fs::metadata(path).map(|meta| meta.len()).unwrap_or(0)
}

fn part_path(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(crate::qwen::MODEL_FILE);
    path.with_file_name(format!("{name}.part"))
}

fn model_file_name(path: &Path) -> String {
    path.file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(crate::qwen::MODEL_FILE)
        .to_string()
}

fn find_model_entry(name: &str) -> Option<(String, PathBuf)> {
    let trimmed = name.trim();
    if !crate::qwen::valid_model_file_name(trimmed) {
        return None;
    }
    let dir = crate::qwen::inference_dir();
    let entries = fs::read_dir(&dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(file_name) = entry.file_name().into_string() else {
            continue;
        };
        if crate::qwen::valid_model_file_name(&file_name)
            && file_name.eq_ignore_ascii_case(trimmed)
        {
            return Some((file_name, path));
        }
    }
    None
}

fn models_snapshot() -> Vec<(String, PathBuf, u64)> {
    let dir = crate::qwen::inference_dir();
    let mut rows = Vec::new();
    let Ok(entries) = fs::read_dir(&dir) else {
        return rows;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if !crate::qwen::valid_model_file_name(&name) {
            continue;
        }
        let size = file_len(&path);
        rows.push((name, path, size));
    }
    rows.sort_by(|left, right| {
        left.0
            .to_ascii_lowercase()
            .cmp(&right.0.to_ascii_lowercase())
    });
    rows
}

pub fn models_list_value() -> Value {
    let active = crate::qwen::selected_model_name();
    let dir = crate::qwen::inference_dir();
    let models: Vec<Value> = models_snapshot()
        .into_iter()
        .map(|(name, path, size)| {
            let active_flag = name.eq_ignore_ascii_case(&active);
            let default_flag = crate::qwen::is_default_model_name(&name);
            json!({
                "name": name,
                "path": path.to_string_lossy().into_owned(),
                "size": size,
                "active": active_flag,
                "default": default_flag
            })
        })
        .collect();
    json!({
        "models": models,
        "active": active,
        "activeDefault": crate::qwen::is_default_model_name(&active),
        "inferenceDir": dir.to_string_lossy().into_owned(),
        "diskFree": disk_free_bytes(&dir).unwrap_or(0),
        "modelPath": crate::qwen::model_path().to_string_lossy().into_owned()
    })
}

pub fn model_select_value(name: &str) -> Result<Value, String> {
    let Some((file_name, _path)) = find_model_entry(name) else {
        let trimmed = name.trim();
        if !crate::qwen::valid_model_file_name(trimmed) {
            return Err("Invalid model file name.".to_string());
        }
        return Err(format!("Model file not found: {trimmed}"));
    };
    crate::storage::set_local_model(&file_name)?;
    crate::storage::append_log(
        "qwen.log",
        &format!("Active local model set to {file_name}."),
    );
    Ok(models_list_value())
}

pub fn model_remove_value(name: &str) -> Result<Value, String> {
    let Some((file_name, path)) = find_model_entry(name) else {
        let trimmed = name.trim();
        if !crate::qwen::valid_model_file_name(trimmed) {
            return Err("Invalid model file name.".to_string());
        }
        return Err(format!("Model file not found: {trimmed}"));
    };
    let active = crate::qwen::selected_model_name();
    if file_name.eq_ignore_ascii_case(&active) {
        return Err("The active model cannot be removed. Choose another model first.".to_string());
    }
    fs::remove_file(&path).map_err(|err| format!("Could not remove the model file: {err}"))?;
    crate::storage::append_log(
        "qwen.log",
        &format!("Removed local model {file_name}."),
    );
    Ok(models_list_value())
}

pub fn model_import_value(source: &str) -> Result<Value, String> {
    let source = source.trim();
    if source.is_empty() {
        return Err("Choose a .gguf model file to import.".to_string());
    }
    let source_path = PathBuf::from(source);
    if !source_path.is_file() {
        return Err("The selected model file does not exist.".to_string());
    }
    let name = source_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_string();
    if !crate::qwen::valid_model_file_name(&name) {
        return Err("The selected file must be a .gguf model.".to_string());
    }
    let dir = crate::qwen::inference_dir();
    fs::create_dir_all(&dir)
        .map_err(|err| format!("Could not create the inference folder: {err}"))?;
    let dest = dir.join(&name);
    if dest.exists() {
        let same = match (
            fs::canonicalize(&source_path),
            fs::canonicalize(&dest),
        ) {
            (Ok(left), Ok(right)) => left == right,
            _ => source_path == dest,
        };
        if same {
            return Err("This model is already in the inference folder.".to_string());
        }
        return Err(format!(
            "A model named {name} is already installed. Remove it first."
        ));
    }
    let size = fs::metadata(&source_path)
        .map(|meta| meta.len())
        .map_err(|err| format!("Could not read the model file: {err}"))?;
    if size == 0 {
        return Err("The selected model file is empty.".to_string());
    }
    if let Some(free) = disk_free_bytes(&dir) {
        if free < size {
            return Err(format!(
                "Not enough free disk space: need {}, available {}.",
                format_bytes(size),
                format_bytes(free)
            ));
        }
    }
    let temp = dir.join(format!(".part-{}", random_suffix()));
    let copied = match fs::copy(&source_path, &temp) {
        Ok(copied) => copied,
        Err(err) => {
            let _ = fs::remove_file(&temp);
            return Err(format!("Could not copy the model file: {err}"));
        }
    };
    if copied != size {
        let _ = fs::remove_file(&temp);
        return Err("The model file could not be copied completely.".to_string());
    }
    if let Err(err) = fs::rename(&temp, &dest) {
        let _ = fs::remove_file(&temp);
        return Err(format!("Could not finish importing the model: {err}"));
    }
    crate::storage::append_log(
        "qwen.log",
        &format!("Imported local model {name} ({size} bytes)."),
    );
    Ok(models_list_value())
}

fn disk_required_bytes(engine_exists: bool, model_needed: bool) -> u64 {
    let mut required = 0u64;
    if !engine_exists {
        let engine_dir = crate::qwen::engine_path()
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(crate::qwen::inference_dir);
        let final_zip = engine_dir.join(ENGINE_ZIP_FILE);
        let final_zip_ok = final_zip.is_file() && file_len(&final_zip) == ENGINE_SIZE;
        if !final_zip_ok {
            let partial = file_len(&engine_dir.join(format!("{ENGINE_ZIP_FILE}.part")));
            required = required.saturating_add(
                ENGINE_SIZE.saturating_sub(partial.min(ENGINE_SIZE)),
            );
        }
        required = required.saturating_add(EXTRACT_BUFFER);
    }
    if model_needed {
        let model_path = crate::qwen::model_path();
        let partial = file_len(&part_path(&model_path));
        required = required.saturating_add(
            MODEL_SIZE.saturating_sub(partial.min(MODEL_SIZE)),
        );
    }
    required
}

fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut value = bytes as f64;
    let mut index = 0usize;
    while value >= 1024.0 && index < UNITS.len() - 1 {
        value /= 1024.0;
        index += 1;
    }
    if index == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.2} {}", UNITS[index])
    }
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetDiskFreeSpaceExW(
        lpDirectoryName: *const u16,
        lpFreeBytesAvailableToCaller: *mut u64,
        lpTotalNumberOfBytes: *mut u64,
        lpTotalNumberOfFreeBytes: *mut u64,
    ) -> i32;
}

#[cfg(windows)]
fn disk_free_bytes(path: &Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    let mut dir = path.to_path_buf();
    while !dir.exists() {
        match dir.parent() {
            Some(parent) if parent != dir.as_path() => dir = parent.to_path_buf(),
            _ => break,
        }
    }
    let wide: Vec<u16> = dir
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut available = 0u64;
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut available,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if ok != 0 {
        Some(available)
    } else {
        None
    }
}

#[cfg(not(windows))]
fn disk_free_bytes(path: &Path) -> Option<u64> {
    let output = Command::new("df")
        .arg("-Pk")
        .arg(path)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().last()?;
    let fields: Vec<&str> = line.split_whitespace().collect();
    if fields.len() >= 4 {
        fields[3]
            .parse::<u64>()
            .ok()
            .map(|kb| kb.saturating_mul(1024))
    } else {
        None
    }
}

fn read_tail(path: &Path, max_chars: usize) -> String {
    let Ok(mut file) = fs::File::open(path) else {
        return String::new();
    };
    let len = file.metadata().map(|meta| meta.len()).unwrap_or(0);
    let tail_bytes = (max_chars as u64).saturating_mul(4);
    if len > tail_bytes {
        if file.seek(SeekFrom::Start(len - tail_bytes)).is_err() {
            return String::new();
        }
    }
    let mut bytes = Vec::new();
    if file.read_to_end(&mut bytes).is_err() {
        return String::new();
    }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    let count = text.chars().count();
    if count > max_chars {
        text.chars().skip(count - max_chars).collect()
    } else {
        text
    }
}

fn random_suffix() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or(0);
    format!("{}-{nanos}", std::process::id())
}

fn find_named_file(root: &Path, names: &[&str], depth: usize) -> Option<PathBuf> {
    if depth > 8 {
        return None;
    }
    let entries = fs::read_dir(root).ok()?;
    let mut dirs: Vec<PathBuf> = Vec::new();
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_file() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if names.iter().any(|candidate| candidate.eq_ignore_ascii_case(&name)) {
                return Some(entry.path());
            }
        } else if file_type.is_dir() {
            dirs.push(entry.path());
        }
    }
    for dir in dirs {
        if let Some(found) = find_named_file(&dir, names, depth + 1) {
            return Some(found);
        }
    }
    None
}

fn run_extract_command(program: &str, args: &[&std::ffi::OsStr]) -> bool {
    let mut command = Command::new(program);
    command.args(args);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command.status().map(|status| status.success()).unwrap_or(false)
}

fn extract_engine_archive(
    zip_path: &Path,
    engine_dir: &Path,
    engine_path: &Path,
) -> Result<(), SetupError> {
    let temp_dir = engine_dir.join(format!(".extract-{}", random_suffix()));
    if temp_dir.exists() {
        let _ = fs::remove_dir_all(&temp_dir);
    }
    fs::create_dir_all(&temp_dir)
        .map_err(|err| failed(format!("Could not create the extraction folder: {err}")))?;
    let tar_ok = run_extract_command(
        "tar",
        &[
            std::ffi::OsStr::new("-xf"),
            zip_path.as_os_str(),
            std::ffi::OsStr::new("-C"),
            temp_dir.as_os_str(),
        ],
    );
    let extracted = if tar_ok {
        true
    } else {
        let _ = fs::remove_dir_all(&temp_dir);
        let _ = fs::create_dir_all(&temp_dir);
        run_extract_command(
            "unzip",
            &[
                std::ffi::OsStr::new("-q"),
                std::ffi::OsStr::new("-o"),
                zip_path.as_os_str(),
                std::ffi::OsStr::new("-d"),
                temp_dir.as_os_str(),
            ],
        )
    };
    if !extracted {
        let _ = fs::remove_dir_all(&temp_dir);
        return Err(failed("Could not extract the llama-server archive."));
    }
    let found = find_named_file(
        &temp_dir,
        &["llama-server.exe", "llama-server"],
        0,
    )
    .ok_or_else(|| {
        let _ = fs::remove_dir_all(&temp_dir);
        failed("The engine archive did not contain llama-server.exe.")
    })?;
    let source_dir = found
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| temp_dir.clone());
    fs::create_dir_all(engine_dir)
        .map_err(|err| failed(format!("Could not create the engine folder: {err}")))?;
    if engine_path.exists() {
        let _ = fs::remove_file(engine_path);
    }
    fs::copy(&found, engine_path)
        .map_err(|err| failed(format!("Could not install llama-server.exe: {err}")))?;
    if let Ok(entries) = fs::read_dir(&source_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if !(name.ends_with(".dll") || name.ends_with(".so") || name.ends_with(".dylib")) {
                continue;
            }
            let dest = engine_dir.join(entry.file_name());
            if path == dest {
                continue;
            }
            if dest.exists() {
                let _ = fs::remove_file(&dest);
            }
            fs::copy(&path, &dest)
                .map_err(|err| failed(format!("Could not install engine library: {err}")))?;
        }
    }
    let _ = fs::remove_dir_all(&temp_dir);
    Ok(())
}

pub fn open_inference_folder() -> Result<(), String> {
    let dir = crate::qwen::inference_dir();
    fs::create_dir_all(&dir)
        .map_err(|err| format!("Could not create the inference folder: {err}"))?;
    #[cfg(windows)]
    let spawned = Command::new("explorer")
        .arg(&dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
    #[cfg(target_os = "macos")]
    let spawned = Command::new("open")
        .arg(&dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let spawned = Command::new("xdg-open")
        .arg(&dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
    spawned
        .map(|_| ())
        .map_err(|err| format!("Could not open the inference folder: {err}"))
}
