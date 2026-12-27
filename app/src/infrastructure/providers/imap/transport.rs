//! TLS and authentication primitives shared by the mail transports.
use super::protocol;
use crate::model::Account;
use lettre::transport::smtp::authentication::{Credentials, Mechanism};
use lettre::SmtpTransport;

fn connect_error(service: &str, error: impl std::fmt::Display) -> String {
    format!("{service} connect: {error}")
}

fn tls_error(service: &str, error: impl std::fmt::Display) -> String {
    format!("{service} TLS: {error}")
}

pub(crate) fn login_error(error: impl std::fmt::Display) -> String {
    format!("IMAP login: {error}")
}

pub(crate) fn connect_stream(a: &Account) -> Result<native_tls::TlsStream<std::net::TcpStream>, String> {
    let port = if a.imap_port == 0 { 993 } else { a.imap_port };
    connect_tls(&a.imap_host, port, "IMAP")
}

pub(super) fn connect_tls(host: &str, port: u16, service: &str)
    -> Result<native_tls::TlsStream<std::net::TcpStream>, String> {
    use std::net::{TcpStream, ToSocketAddrs};
    use std::time::Duration;
    let tls = native_tls::TlsConnector::builder().build().map_err(|e| e.to_string())?;
    let addresses = (host, port).to_socket_addrs().map_err(|e| connect_error(service, e))?;
    let mut last_error = format!("{service} server has no address");
    for address in addresses {
        match TcpStream::connect_timeout(&address, Duration::from_secs(15)) {
            Ok(stream) => {
                stream.set_read_timeout(Some(Duration::from_secs(30))).map_err(|e| e.to_string())?;
                stream.set_write_timeout(Some(Duration::from_secs(30))).map_err(|e| e.to_string())?;
                return tls.connect(host, stream).map_err(|e| tls_error(service, e));
            }
            Err(error) => last_error = connect_error(service, error),
        }
    }
    Err(last_error)
}

pub(crate) fn password<T: std::io::Read + std::io::Write>(
    client: protocol::Client<T>, a: &Account,
) -> Result<protocol::Session<T>, String> {
    let user = if a.username.is_empty() { &a.email } else { &a.username };
    client.login(user, &a.password).map_err(|e| login_error(e.0))
}

#[test]
fn imap_setup_errors_keep_the_prefixes_recognized_by_the_retry_queue() {
    let timeout = "os error 10060";
    for (message, prefix) in [
        (connect_error("IMAP", timeout), "IMAP connect: "),
        (tls_error("IMAP", timeout), "IMAP TLS: "),
        (login_error(timeout), "IMAP login: "),
    ] {
        assert_eq!(message, format!("{prefix}{timeout}"));
        assert!(crate::application::connectivity::is_retryable_connect_error(&message), "{message}");
    }
}

pub(crate) fn smtp_transport(a: &Account, token: Option<String>) -> Result<SmtpTransport, String> {
    let user = if a.username.is_empty() { a.email.clone() } else { a.username.clone() };
    let port = if a.smtp_port == 0 { 465 } else { a.smtp_port };
    let builder = if port == 465 { SmtpTransport::relay(&a.smtp_host) } else { SmtpTransport::starttls_relay(&a.smtp_host) };
    let builder = builder.map_err(|e| e.to_string())?.port(port).timeout(Some(std::time::Duration::from_secs(30)));
    Ok(if let Some(token) = token {
        builder.credentials(Credentials::new(user, token)).authentication(vec![Mechanism::Xoauth2]).build()
    } else {
        builder.credentials(Credentials::new(user, a.password.clone())).build()
    })
}
