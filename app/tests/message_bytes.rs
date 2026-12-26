//! Transfer encodings on real MIME boundaries, including broken messages.
use qamille::domain::attached_message::{files, nested, parse};

/// A message with a line of text and one file: `part` is its headers and its bytes, `end` what closes the message.
fn with_file(part: &[u8], end: &str) -> Vec<u8> {
    let head = b"From: a@example.com\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nbody\r\n--b\r\n";
    [&head[..], part, end.as_bytes()].concat()
}

fn only_file(raw: &[u8]) -> Vec<u8> {
    let mut files = files(raw).unwrap();
    assert_eq!(files.len(), 1);
    assert_eq!(parse(raw).unwrap().attachments[0].size, files[0].1.len() as u64);
    files.remove(0).1
}

#[test]
fn a_text_file_keeps_its_bytes_whatever_way_it_travels() {
    let latin: &[u8] = b"citt\xE0";
    let cases: &[(&str, &str, &[u8], &[u8])] = &[
        ("lines of both kinds, the last one empty", "8bit", b"citt\xE0\nuno\r\n", b"citt\xE0\nuno\r\n"),
        ("not the 7bit it declares", "7bit", latin, latin),
        ("a zero", "binary", b"citt\xE0\0", b"citt\xE0\0"),
        ("blanks added on the way", "quoted-printable", b"citt=E0 \t", latin),
        ("blanks the parser drops too", "quoted-printable", b"citt=E0 \x0C\r", latin),
        ("a blank of its own", "quoted-printable", b"citt=E0=20", b"citt\xE0 "),
        ("a soft line break at the end", "quoted-printable", b"citt=E0=", latin),
        ("base64 in lines", "base64", b"Y2l0\r\ndOA=", latin),
        ("base64 without its last sign", "base64", b"Y2l0dOA", latin),
        ("not the base64 it declares", "base64", b"citt\xE0, 15", b"citt\xE0, 15"),
        // A malformed transfer keeps the wire bytes, including incomplete escapes.
        ("not the quoted-printable it declares", "quoted-printable", b"citt\xE0 =ZZ", b"citt\xE0 =ZZ"),
        ("an escape cut short", "quoted-printable", b"citt=E0=4", b"citt=E0=4"),
        ("one letter too many", "base64", b"Y2l0dOA7c=", b"Y2l0dOA7c="),
    ];
    for &(what, encoding, sent, file) in cases {
        let part = [format!("Content-Type: text/csv\r\nContent-Disposition: attachment; filename=conti.csv\r\nContent-Transfer-Encoding: {encoding}\r\n\r\n").as_bytes(), sent].concat();
        for end in ["\r\n--b--\r\n", "\r\n--b--"] {
            let raw = with_file(&part, end);
            assert_eq!(only_file(&raw), file, "{what}, {end:?}");
            let message = qamille::domain::message::Message::parse(&raw).unwrap();
            let part = message.files().next().unwrap();
            assert_eq!(part.name(), "conti.csv");
            assert_eq!(part.section(), [2]);
            assert_eq!(part.info().size.bytes(), file.len() as u64);
        }
    }
    // An alphabet that is wrong, or that nobody knows, says nothing about the file.
    for kind in ["text/csv; charset=utf-8", "text/csv; charset=x-invented", "text/xml; charset=utf-16", "text/html"] {
        let part = [format!("Content-Type: {kind}\r\nContent-Disposition: attachment; filename=conti.csv\r\n\r\n").as_bytes(), latin].concat();
        assert_eq!(only_file(&with_file(&part, "\r\n--b--\r\n")), latin, "{kind}");
    }
}

#[test]
fn a_text_file_keeps_its_bytes_wherever_its_message_ends() {
    let part = b"Content-Type: text/csv; name=conti.csv\r\nContent-Disposition: attachment; filename=conti.csv\r\n\r\ncitt\xE0";
    assert_eq!(only_file(&with_file(part, "")), b"citt\xE0", "the closing line never came");
    // Before a boundary on the same line, a last `=` breaks no line and stays, as the parser gives it.
    let glued = b"Content-Type: text/csv; name=conti.csv\r\nContent-Disposition: attachment\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nperch=C3=A9 =";
    assert_eq!(only_file(&with_file(glued, "--b--\r\n")), "perché =".as_bytes());
    // The file is the whole message.
    for end in ["", "\r\n"] {
        let raw = [&b"From: a@example.com\r\n"[..], part, end.as_bytes()].concat();
        assert_eq!(only_file(&raw), [&b"citt\xE0"[..], end.as_bytes()].concat(), "{end:?}");
    }
    // The same message inside another one, in base64: the places are counted on its own bytes.
    let inner = b"Content-Type: message/rfc822\r\nContent-Transfer-Encoding: base64\r\n\r\nRnJvbTogYUBleGFtcGxlLmNvbQ0KQ29udGVudC1UeXBlOiB0ZXh0L2NzdjsgbmFtZT1jb250aS5jc3YNCkNvbnRlbnQtRGlzcG9zaXRpb246IGF0dGFjaG1lbnQ7IGZpbGVuYW1lPWNvbnRpLmNzdg0KDQpjaXR04A==";
    assert_eq!(nested(&with_file(inner, "\r\n--b--\r\n"), &[0, 0]).unwrap().1, b"citt\xE0");
    // An empty message in the last place does not take the closing line of the one that holds it.
    let empty = b"Content-Type: message/rfc822\r\nContent-Disposition: attachment; filename=vuoto.eml\r\n\r\n";
    assert_eq!(only_file(&with_file(empty, "--b--\r\n")), b"");
}
