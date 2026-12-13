fn main() {
    println!("cargo:rerun-if-changed=../dist-tauri");
    println!("cargo:rerun-if-changed=../dist-tauri/tower-project.json");
    tauri_build::build()
}
