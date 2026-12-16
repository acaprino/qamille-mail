//! Provider credentials and the endpoint they belong to share one authenticated envelope.
use std::io;
use std::path::PathBuf;

use chacha20poly1305::aead::{Aead, AeadCore, KeyInit, OsRng, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

const PREFIX: &[u8] = b"qamille-settings-v1:";

pub(crate) struct File {
    pub path: PathBuf,
    name: &'static str,
    key: Option<Zeroizing<[u8; 32]>>,
}

impl File {
    pub fn new(config: &crate::Config, name: &'static str) -> Self {
        let key = config
            .settings_key
            .as_ref()
            .or(config.admin_key.as_ref())
            .map(|secret| {
                let hash = Sha256::new()
                    .chain_update(b"qamille/provider-settings/v1\0")
                    .chain_update(secret.expose().as_bytes())
                    .finalize();
                Zeroizing::new(hash.into())
            });
        Self {
            path: config.data_dir.join(name),
            name,
            key,
        }
    }

    fn cipher(&self) -> io::Result<XChaCha20Poly1305> {
        let key = self
            .key
            .as_ref()
            .ok_or_else(|| io::Error::other("chiave mancante"))?;
        Ok(XChaCha20Poly1305::new((&**key).into()))
    }

    pub fn read(&self) -> io::Result<Zeroizing<Vec<u8>>> {
        let bytes = Zeroizing::new(std::fs::read(&self.path)?);
        let Some(encoded) = bytes.strip_prefix(PREFIX) else {
            return Ok(bytes);
        };
        let invalid = || io::Error::other("impostazioni cifrate non valide");
        let body = hex::decode(encoded).map_err(|_| invalid())?;
        let (nonce, msg) = body.split_at_checked(24).ok_or_else(invalid)?;
        self.cipher()?
            .decrypt(
                XNonce::from_slice(nonce),
                Payload {
                    msg,
                    aad: self.name.as_bytes(),
                },
            )
            .map(Zeroizing::new)
            .map_err(|_| invalid())
    }

    pub fn save(&self, body: &[u8], has_key: bool) -> io::Result<()> {
        if !has_key {
            return crate::llm::save_private(&self.path, body);
        }
        let nonce = XChaCha20Poly1305::generate_nonce(&mut OsRng);
        let encrypted = self
            .cipher()?
            .encrypt(
                &nonce,
                Payload {
                    msg: body,
                    aad: self.name.as_bytes(),
                },
            )
            .map_err(|_| io::Error::other("cifratura non riuscita"))?;
        let mut bytes = PREFIX.to_vec();
        bytes.extend_from_slice(hex::encode(nonce).as_bytes());
        bytes.extend_from_slice(hex::encode(encrypted).as_bytes());
        crate::llm::save_private(&self.path, &bytes)
    }

    /// Check the key before applying fallbacks. Replace legacy plaintext only after encryption.
    pub fn prepare(&self) -> Result<(), crate::StartError> {
        let fail = |_| {
            crate::StartError::Serve(format!(
                "impossibile proteggere o aprire {}. Verifica QAMILLE_SETTINGS_KEY o la chiave amministratore originale",
                self.name
            ))
        };
        let bytes = match std::fs::read(&self.path) {
            Ok(raw) => Zeroizing::new(raw),
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(fail(e)),
        };
        if bytes.starts_with(PREFIX) {
            self.read().map_err(fail)?;
        } else if serde_json::from_slice::<serde_json::Value>(&bytes)
            .is_ok_and(|v| v["api_key"].is_string())
        {
            self.save(&bytes, true).map_err(fail)?;
        }
        Ok(())
    }
}
