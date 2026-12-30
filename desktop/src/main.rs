// The desktop starts the harness on this computer (or finds the running one) and shows its pages.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::Command;

mod brand;
#[cfg(target_os = "macos")]
mod launch;

use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Serialize, Deserialize)]
struct Server {
    url: String,
    token: String,
}

#[cfg(windows)]
#[tauri::command(async)]
fn server() -> Result<Server, String> {
    use std::os::windows::process::CommandExt;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let runtime = exe.parent().ok_or("Missing application folder")?.join("runtime");
    let done = Command::new(runtime.join("python.exe"))
        .current_dir(&runtime)
        .args(["-I", "-X", "utf8", "-m", "xnloom", "serve", "--background"])
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .output()
        .map_err(|e| format!("Cannot start the bundled harness: {e}"))?;
    if !done.status.success() {
        return Err("Could not start the local harness. Check server.log in your profile.".into());
    }
    serde_json::from_slice(&done.stdout).map_err(|_| "The harness gave no address.".to_string())
}

// A new macOS webview can remain blank before the first IPC request.
// Only retry that initial navigation. Never interrupt a slow Core or a live chat.
#[cfg(target_os = "macos")]
static WINDOW_CONNECTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(target_os = "macos")]
fn watch_initial_navigation(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        use std::sync::atomic::Ordering;
        std::thread::sleep(std::time::Duration::from_secs(8));
        if !WINDOW_CONNECTED.load(Ordering::Acquire) {
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if !WINDOW_CONNECTED.load(Ordering::Acquire) {
                    if let Some(window) = handle.get_webview_window("main") {
                        eprintln!("Retrying initial navigation before the first Core request.");
                        let _ = window.reload();
                    }
                }
            });
        }
    });
}

#[cfg(not(windows))]
/// Prefer the CLI packaged alongside the window over the one on PATH.
#[tauri::command(async)]
fn server() -> Result<Server, String> {
    #[cfg(target_os = "macos")]
    WINDOW_CONNECTED.store(true, std::sync::atomic::Ordering::Release);
    let command = brand::text("command");
    let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join(command))).filter(|p| p.is_file());
    let program = if cfg!(target_os = "macos") {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let helper = exe.parent().and_then(|p| p.parent()).ok_or("Missing app bundle")?.join("Helpers/runtime/goolux");
        if !helper.is_file() {
            return Err("The bundled server is missing. Reinstall the complete app.".into());
        }
        helper
    } else {
        beside.unwrap_or_else(|| command.into())
    };
    let done = Command::new(&program).args(["serve", "--background"]).output().map_err(|e| format!("{}: {e}", program.display()))?;
    if !done.status.success() {
        return Err(String::from_utf8_lossy(&done.stderr).trim().to_string());
    }
    serde_json::from_slice(&done.stdout).map_err(|_| "the harness gave no address".to_string())
}

#[tauri::command(async)]
fn pick_folder(app: tauri::AppHandle) -> Option<String> {
    app.dialog().file().set_title("Open a folder").blocking_pick_folder().map(|f| f.to_string())
}

/// Web pages and mail only: a link in a model's answer must not open a file or start a program.
#[tauri::command(async)]
fn open_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !["https://", "http://", "mailto:"].iter().any(|s| url.to_ascii_lowercase().starts_with(s)) {
        return Err("only web and mail links are opened".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

fn show(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// An icon in the panel with Open and Quit, drawn over D-Bus (StatusNotifierItem). A desktop without a tray, such as
/// GNOME without an extension, shows nothing, and the app works the same.
fn tray(app: &tauri::App) -> tauri::Result<()> {
    let name = brand::text("name");
    let open = MenuItem::with_id(app, "open", format!("Open {name}"), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", format!("Quit {name}"), true, None::<&str>)?;
    TrayIconBuilder::with_id(name)
        .icon(tauri::include_image!("icons/tray.png"))
        .title(name)
        .tooltip(brand::text("byline"))
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    #[cfg(target_os = "macos")]
    launch::watch();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![server, pick_folder, open_link])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            launch::ready();
            #[cfg(target_os = "macos")]
            watch_initial_navigation(app.handle().clone());
            if let Err(e) = tray(app) {
                eprintln!("{}: no tray icon: {e}", brand::part("desktop"));
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the window could not be opened");
}
