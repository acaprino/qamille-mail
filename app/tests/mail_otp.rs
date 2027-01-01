use qamille::domain::mail_otp::find;

#[test]
fn mailbox_examples_offer_only_the_expected_copy_action() {
    let corpus = include_str!("messages/mail-otp.jsonl");
    let mut ids = std::collections::HashSet::new();
    let mut failures = Vec::new();
    for line in corpus.lines() {
        let example: serde_json::Value = serde_json::from_str(line).expect("valid example JSON");
        let id = example["id"].as_str().expect("example id");
        assert!(ids.insert(id.to_owned()), "duplicate example: {id}");
        let subject = example["subject"].as_str().expect("email subject");
        let body = example["body"].as_str().expect("decoded email text");
        let expected = example.get("expected").expect("expected action");
        assert!(expected.is_null() || expected.is_string(), "{id}: invalid expectation");
        let actual = find(subject, body);
        if actual.as_deref() != expected.as_str() {
            failures.push(format!("{id}: expected {expected}, got {actual:?}"));
        }
    }
    assert!(ids.len() >= 100, "expected at least 100 email examples");
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

#[test]
fn reads_codes_in_subjects_and_decoded_bodies() {
    for (subject, body, expected) in [
        ("Your verification code is: 012345", "", "012345"),
        ("OTP:012345", "", "012345"),
        ("Conferma l'accesso", "Il tuo codice di verifica è\n123 456", "123456"),
        ("Sign in", "123-456 is your one-time password.", "123456"),
        ("002315 is your Facebook confirmation code", "", "002315"),
        ("Google verification code", "G-002315 is your Google verification code.", "002315"),
        ("Sign in", "012345 è il tuo codice per l’accesso.", "012345"),
        ("Your one-time code", "Hello\n\n0023\n\nThanks", "0023"),
        ("Accesso", "Codice OTP: AH39D6. Scade fra 10 minuti.", "AH39D6"),
        ("OTP: 910273", "Your verification code is 910273.", "910273"),
    ] {
        assert_eq!(find(subject, body).as_deref(), Some(expected), "{subject:?}, {body:?}");
    }
}

#[test]
fn rejects_unrelated_ambiguous_and_quoted_numbers() {
    for (subject, body) in [
        ("Order #123456", "Invoice number 234567."),
        ("Your verification code", "The code expires in 10 minutes. Order 123456."),
        ("Security code", "The security code expires at 12:45."),
        ("OTP: 123456789", ""),
        ("OTP: 123456-3210", ""),
        ("OTP: 2026-12-09", ""),
        ("Case #ABC-123456 is your verification code", ""),
        ("OTP: 123456@example.test", ""),
        ("OTP: ABCDEF", ""),
        ("OTP: 123456", "Your verification code is 654321."),
        ("Sign in", "OTP: 123456\nOTP: 654321"),
        ("Re: OTP: 123456", ""),
        ("I: Codice OTP 123456", ""),
        ("Hello", "Nothing new\n> OTP: 123456"),
        ("Hello", "Nothing new\n--- Forwarded message ---\nOTP: 123456"),
    ] {
        assert_eq!(find(subject, body), None, "{subject:?}, {body:?}");
    }
}
