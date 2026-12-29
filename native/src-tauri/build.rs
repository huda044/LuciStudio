use std::fs;
use std::path::PathBuf;

fn main() {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let source = manifest.join("../../src/assets/lucistudio-mark-CU3AFxKx.png");
    println!("cargo:rerun-if-changed={}", source.display());
    let icons = manifest.join("icons");
    let _ = fs::create_dir_all(&icons);
    match image::open(&source) {
        Ok(source_image) => {
            let png_path = icons.join("icon.png");
            if let Err(err) = fs::copy(&source, &png_path) {
                println!("cargo:warning=Could not write icon.png: {err}");
            }
            let icon = source_image.resize_exact(256, 256, image::imageops::FilterType::Lanczos3);
            if let Err(err) = icon.save_with_format(icons.join("icon.ico"), image::ImageFormat::Ico)
            {
                println!("cargo:warning=Could not write icon.ico: {err}");
            }
        }
        Err(err) => {
            println!("cargo:warning=LuciStudio icon source missing: {err}");
        }
    }
    tauri_build::build()
}
