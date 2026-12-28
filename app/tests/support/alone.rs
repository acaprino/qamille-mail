//! A test in a process of its own, that trusts the certificate of the Google it talks to and has its own data. IMAP and SMTP
//! are the app's own, with TLS. On Windows the same connections would trust only certificates of the computer, so this is
//! for Linux, where a certificate made here can be trusted by one process.
#![allow(dead_code)]
use std::{
    io::Write,
    path::{Path, PathBuf},
    process::Command,
};

const ALONE: &str = "QAMILLE_GMAIL_ALONE";

/// Runs `test`, the one with this `name`, in its own process. What it writes about its measures is written on the console.
pub fn alone(name: &str, test: impl FnOnce()) {
    if std::env::var(ALONE).is_ok_and(|running| running == name) {
        return test();
    }
    let root = std::env::temp_dir().join(format!("qamille-{}-{}", name.replace("::", "-"), std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    certificates(&root);
    let output = Command::new(std::env::current_exe().unwrap())
        .args(["--exact", name, "--nocapture"])
        .env(ALONE, name)
        .env("QAMILLE_DATA", &root)
        .env("SSL_CERT_FILE", root.join("ca.pem"))
        .env_remove("SSL_CERT_DIR")
        .output()
        .unwrap();
    let _ = std::fs::remove_dir_all(&root);
    let (told, said) = (String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
    assert!(output.status.success() && told.contains("1 passed"), "{told}\n{said}");
    // Written straight to the console: the figures are the point of G01 and G24, and a test that passes hides its output.
    for line in said.lines().filter(|line| line.starts_with("G01 ") || line.starts_with("G24 ")) {
        let _ = writeln!(std::io::stderr(), "{line}");
    }
}

/// The key and the certificate this process trusts, when it runs alone.
pub fn certificate() -> Option<[PathBuf; 2]> {
    std::env::var_os(ALONE)?;
    let authority = PathBuf::from(std::env::var_os("SSL_CERT_FILE")?);
    Some(["leaf.key", "leaf.pem"].map(|name| authority.with_file_name(name)))
}

/// An authority nobody else trusts, and a certificate of this computer signed by it.
fn certificates(root: &Path) {
    std::fs::write(root.join("leaf.cnf"), "subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n").unwrap();
    let key = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];
    let run = |arguments: &[&str]| {
        let output = Command::new("openssl").args(arguments).current_dir(root).output().expect("openssl makes the certificate of the tests");
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    };
    run(&[&["req", "-x509"], &key[..], &["-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=Qamille tests", "-addext", "keyUsage=critical,keyCertSign"]].concat());
    run(&[&["req"], &key[..], &["-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=localhost"]].concat());
    run(&["x509", "-req", "-in", "leaf.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-days", "2", "-extfile", "leaf.cnf", "-out", "leaf.pem"]);
}
