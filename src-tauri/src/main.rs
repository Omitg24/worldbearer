// Evita la consola extra en Windows en las versiones de producción
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    worldbearer_lib::run()
}
