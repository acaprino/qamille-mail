use std::path::Path;

fn sources(dir: &Path) -> Vec<String> {
    std::fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .flat_map(|path| {
            if path.is_dir() {
                sources(&path)
            } else if path.extension().is_some_and(|ext| ext == "rs") {
                vec![std::fs::read_to_string(path).unwrap()]
            } else {
                vec![]
            }
        })
        .collect()
}

#[test]
fn domain_does_not_depend_on_io_or_desktop_frameworks() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/domain");
    for source in sources(&dir) {
        for forbidden in [
            "std::fs",
            "std::net",
            "crate::infrastructure",
            "crate::application",
            "use eframe",
            "use tauri",
            "use crate::attach",
            "use crate::mail",
            "use crate::secret",
        ] {
            assert!(
                !source.contains(forbidden),
                "Domain dependency points outward: {forbidden}"
            );
        }
    }
}

#[test]
fn services_use_ports_instead_of_concrete_adapters() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/application");
    for source in sources(&dir) {
        for forbidden in [
            "crate::infrastructure",
            "crate::adapters",
            "std::fs",
            "use tauri",
            "use eframe",
            "use crate::mail",
            "use crate::secret",
        ] {
            assert!(
                !source.contains(forbidden),
                "Service bypasses its port: {forbidden}"
            );
        }
    }
}

fn mime_code_only_in_message_module(forbidden: &[&str]) {
    fn check(dir: &Path, allowed: &Path, forbidden: &[&str]) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path == allowed {
                continue;
            }
            if path.is_dir() {
                check(&path, allowed, forbidden);
            } else if path.extension().is_some_and(|ext| ext == "rs") {
                let source = std::fs::read_to_string(&path).unwrap();
                // Top-level inline test modules end with an unindented brace.
                let mut test_attribute = false;
                let mut test_module = false;
                for (line_no, line) in source.lines().enumerate() {
                    let code = line.split("//").next().unwrap().trim_end();
                    if test_module {
                        if code == "}" { test_module = false; }
                        continue;
                    }
                    if code.is_empty() { continue; }
                    if code == "#[cfg(test)]" {
                        test_attribute = true;
                        continue;
                    }
                    if test_attribute && code.starts_with("mod ") && code.ends_with('{') {
                        test_module = true;
                    }
                    test_attribute = false;
                    for &marker in forbidden {
                        assert!(!code.contains(marker), "{}:{} contains {marker}", path.display(), line_no + 1);
                    }
                }
            }
        }
    }
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    check(&src, &src.join("domain/message"), forbidden);
}

#[test]
fn the_mime_parser_belongs_to_the_message_module() {
    mime_code_only_in_message_module(&["mail_parser"]);
}

#[test]
fn the_mime_writer_belongs_to_the_message_module() {
    // SMTP may still use the lettre transport, and recipient validation uses Mailbox.
    mime_code_only_in_message_module(&[
        "Message::builder(", "MultiPart::", "SinglePart::", ".keep_bcc(",
        "X-Qamille-Draft-Id:", "Bcc: {",
    ]);
}

/// ADR-0016. Inspect production code in the service and adapter trees, and
/// imports even in integration tests. A comment may document the protocol.
#[test]
fn mail_provider_boundaries() {
    fn check(path: &Path) {
        if path.is_dir() {
            for item in std::fs::read_dir(path).unwrap() {
                check(&item.unwrap().path());
            }
            return;
        }
        if !path.extension().is_some_and(|ext| ext == "rs") { return; }
        let name = path.to_string_lossy().replace('\\', "/");
        let text = std::fs::read_to_string(path).unwrap();
        let base = name.contains("/providers/imap/");
        let gmail = name.contains("/providers/gmail/");
        let pec = name.contains("/providers/pec/") || name.ends_with("/infrastructure/pec.rs");
        let mut test_attribute = false;
        let mut tests = false;
        for (number, line) in text.lines().enumerate() {
            let code = line.split("//").next().unwrap_or("").replace([' ', '\t'], "");
            if code.is_empty() { continue; }
            let at = format!("{name}:{}", number + 1);
            if !base && !name.ends_with("/tests/layers.rs") {
                let imports = code.replace("providers::imap::", "");
                assert!(!imports.contains("imap_proto") && !imports.contains("imap::"), "{at}");
            }
            // The import restriction also covers test modules. The service
            // and provider rules below apply only to production code.
            if name.contains("/tests/") { continue; }
            if tests {
                if line.trim_end() == "}" { tests = false; }
                continue;
            }
            if code == "#[cfg(test)]" {
                test_attribute = true;
                continue;
            }
            if test_attribute && line.starts_with("mod ") && code.ends_with('{') {
                tests = true;
            }
            test_attribute = false;
            if (name.contains("/application/") || name.contains("/adapters/"))
                && !name.ends_with("/calendar.rs") && !name.ends_with("/contacts.rs") {
                for op in ["==", "!="] {
                    for provider in ["gmail", "pec", "sample"] {
                        for field in ["provider_id", "resolved_provider_id()"] {
                            assert!(!code.contains(&format!("{field}{op}\"{provider}\"")), "{at}");
                        }
                    }
                    assert!(!code.contains(&format!("{op}AccountKind::")), "{at}");
                }
            }
            if !gmail { assert!(!code.contains("X-GM-"), "{at}"); }
            if base {
                let lower = code.to_lowercase();
                for provider in ["gmail", "pec::", "aruba", "legalmail", "namirial", "postecert", "register.it"] {
                    assert!(!lower.contains(provider), "{at}");
                }
            }
            if gmail { assert!(!code.contains("::pec::"), "{at}"); }
            if pec { assert!(!code.contains("::gmail::"), "{at}"); }
        }
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    check(&root.join("src"));
    check(&root.join("tests"));
}
