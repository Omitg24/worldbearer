// Envoltorio de escritorio: la app es la misma web (dist/); Tauri solo la abre en una ventana nativa.
// Si algún día hace falta algo nativo (leer carpetas, procesar en Rust la cronología enorme…), van aquí
// como comandos #[tauri::command] y se llaman desde el front con invoke().
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error al arrancar Worldbearer");
}
