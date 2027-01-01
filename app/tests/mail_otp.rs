use qamille::domain::{mail_otp::find, message::Message};

#[test]
fn copy_the_value_from_an_html_only_two_factor_message() {
    // Synthetic version of the Porkbun layout. The adjacent HTML elements
    // supply the only breaks between the label, value and validity period.
    let raw = include_bytes!("messages/two-factor.eml");
    let email = Message::parse(raw).unwrap().email(1, 1);
    assert_eq!(find(&email.subject, &email.body).as_deref(), Some("QWXJTRNBZY"));
}

#[test]
fn compare_decoded_values_and_ignore_codes_inside_an_attached_message() {
    // Both the MIME subject and the HTML body say "qA+b&Z". The second
    // message has its own code, unrelated to the notification.
    let raw = concat!(
        "Subject: =?UTF-8?Q?OTP=3A_qA=2Bb=26Z?=\r\n",
        "MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=part\r\n\r\n",
        "--part\r\nContent-Type: text/html; charset=utf-8\r\n",
        "Content-Transfer-Encoding: quoted-printable\r\n\r\n",
        "<p>Your 2FA code is:</p><div>qA=2B=\r\nb&amp;Z</div>\r\n",
        "--part\r\nContent-Type: message/rfc822\r\n",
        "Content-Disposition: attachment; filename=old.eml\r\n\r\n",
        "Subject: OTP: QWXJTRNBZY\r\nContent-Type: text/plain\r\n\r\n",
        "Your 2FA code is QWXJTRNBZY.\r\n--part--\r\n",
    );
    for (body, expected) in [("b&amp;Z", Some("qA+b&Z")), ("B&amp;Z", None)] {
        let bytes = raw.replace("b&amp;Z", body);
        let email = Message::parse(bytes.as_bytes()).unwrap().email(1, 1);
        assert_eq!(email.subject, "OTP: qA+b&Z");
        assert_eq!(email.attachments.len(), 1);
        assert_eq!(find(&email.subject, &email.body).as_deref(), expected);
    }
}

#[test]
fn an_explicit_label_identifies_the_value_independently_of_its_alphabet() {
    for code in [
        "QWXJTRNBZY", "qwxjtrnbzy", "QwXjtRnbZy", "oak-fern", "Ab_cD", "aB+z!k",
        "LungoCodiceDiProva", "A7*Wq&9", "x@B#4", "葡萄桔子", "0000456789", "007",
        "@!*+&%", "ABCD EFGH", "U8T 2NJ", "WT QV XB",
    ] {
        for body in [
            format!("Hello,\nYour 2FA code is:\n\n{code}\nSent at 14:10 UTC. Valid until 14:15 UTC."),
            format!("Il tuo codice di verifica è {code}. Scade fra 5 minuti."),
            format!("{code} is your verification code."),
            format!("Enter {code} to sign in."),
        ] {
            assert_eq!(find("Account", &body).as_deref(), Some(code), "{body:?}");
        }
    }
}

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
        ("OTP: ABCDEF", "", "ABCDEF"),
        ("OTP: 123456789", "", "123456789"),
        ("2FA Code", "Hello\n\nQWXJTRNBZY\n\nThanks", "QWXJTRNBZY"),
        ("2FA Code", "here is your verification code:\nqwxjtrnbzy", "qwxjtrnbzy"),
        ("Codice 2FA", "nuvola", "nuvola"),
        ("Two-factor authentication code", "QWXJTRNBZY", "QWXJTRNBZY"),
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
fn rejects_unrelated_ambiguous_and_quoted_values() {
    for (subject, body) in [
        ("Order #123456", "Invoice number 234567."),
        ("Your verification code", "The code expires in 10 minutes. Order 123456."),
        ("Security code", "The security code expires at 12:45."),
        ("OTP report", "Request number 123456789"),
        ("OTP: 123456-3210", ""),
        ("OTP: 2026-12-09", ""),
        ("Case #ABC-123456 is your verification code", ""),
        ("OTP: 123456@example.test", ""),
        ("Order", "QWXJTRNBZY"),
        ("Your 2FA code", "Your 2FA code is expired."),
        ("Your 2FA code", "Your 2FA code is in the app."),
        ("Your 2FA code", "Your 2FA code is 5 minutes old."),
        ("Your 2FA code", "Your 2FA code is:\n******"),
        ("Access", "Use SSO to sign in."),
        ("Your 2FA code", "Your 2FA code is unavailable"),
        ("Your 2FA code", "Here is your verification code:"),
        ("Your 2FA code", "Your 2FA code is https://example.test/secret"),
        ("Your 2FA code", "Your 2FA code is QWXJTRNBZY@example.test"),
        ("2FA Code", "Your 2FA code is:\nQWXJTRNBZY\nDFHGKLMNPQ"),
        ("2FA Code: QWXJTRNBZY", "Your 2FA code is qwxjtrnbzy"),
        ("2FA Code: QWXJTRNBZY", "Your 2FA code is 010274"),
        ("2FA Code", "> Your 2FA code is:\n> QWXJTRNBZY"),
        ("Re: 2FA Code", "Your 2FA code is QWXJTRNBZY"),
        ("Discount", "Your one-time code is FREEDELIVERY."),
        ("Training", "Example verification code: QWXJTRNBZY"),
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
