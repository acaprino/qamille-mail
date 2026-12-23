//! The messages of the store, shared between its copies.
//!
//! Every write works on a copy of the store, a sync keeps the messages it started from, and the
//! readers hold the store they read. With a large mailbox each copy of the messages costs hundreds
//! of megabytes, so a copy of `Emails` shares them: a message is copied only when one of the two
//! changes it (`Arc::make_mut`), and two copies of the same message compare equal at once.
//!
//! Reading an element of `iter_mut` copies nothing; writing one of its fields does.
use super::model::Email;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::{
    borrow::Borrow,
    fmt,
    ops::{Deref, DerefMut, Index, IndexMut},
    sync::Arc,
};

/// One message, shared until it is changed.
#[derive(Clone, Default, PartialEq, Eq)]
pub struct SharedEmail(Arc<Email>);

impl Deref for SharedEmail {
    type Target = Email;
    fn deref(&self) -> &Email {
        &self.0
    }
}
impl DerefMut for SharedEmail {
    fn deref_mut(&mut self) -> &mut Email {
        Arc::make_mut(&mut self.0)
    }
}
impl Borrow<Email> for SharedEmail {
    fn borrow(&self) -> &Email {
        &self.0
    }
}
impl From<Email> for SharedEmail {
    fn from(email: Email) -> Self {
        Self(Arc::new(email))
    }
}
impl From<SharedEmail> for Email {
    fn from(email: SharedEmail) -> Self {
        Arc::unwrap_or_clone(email.0)
    }
}
impl fmt::Debug for SharedEmail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}
impl Serialize for SharedEmail {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.0.as_ref().serialize(serializer)
    }
}
impl<'de> Deserialize<'de> for SharedEmail {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Email::deserialize(deserializer).map(Self::from)
    }
}

/// The messages in store order. Also a slice of `SharedEmail`; `iter` and an index give the messages.
#[derive(Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Emails(Vec<SharedEmail>);

/// The messages of `Emails`, by reference.
pub type Iter<'a> = std::iter::Map<std::slice::Iter<'a, SharedEmail>, fn(&'a SharedEmail) -> &'a Email>;

impl Emails {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn iter(&self) -> Iter<'_> {
        self.0.iter().map(|email| &**email)
    }
    /// The shared messages, to keep some of them without copying their content.
    pub fn shared(&self) -> std::slice::Iter<'_, SharedEmail> {
        self.0.iter()
    }
    pub fn push(&mut self, email: impl Into<SharedEmail>) {
        self.0.push(email.into());
    }
    pub fn insert(&mut self, at: usize, email: impl Into<SharedEmail>) {
        self.0.insert(at, email.into());
    }
    pub fn remove(&mut self, at: usize) -> Email {
        self.0.remove(at).into()
    }
    pub fn pop(&mut self) -> Option<Email> {
        self.0.pop().map(Email::from)
    }
    pub fn last(&self) -> Option<&Email> {
        self.0.last().map(|email| &**email)
    }
    pub fn first(&self) -> Option<&Email> {
        self.0.first().map(|email| &**email)
    }
    pub fn retain(&mut self, mut keep: impl FnMut(&Email) -> bool) {
        self.0.retain(|email| keep(email));
    }
    pub fn truncate(&mut self, len: usize) {
        self.0.truncate(len);
    }
    pub fn clear(&mut self) {
        self.0.clear();
    }
}
impl Deref for Emails {
    type Target = [SharedEmail];
    fn deref(&self) -> &[SharedEmail] {
        &self.0
    }
}
impl DerefMut for Emails {
    fn deref_mut(&mut self) -> &mut [SharedEmail] {
        &mut self.0
    }
}
impl Index<usize> for Emails {
    type Output = Email;
    fn index(&self, at: usize) -> &Email {
        &self.0[at]
    }
}
impl IndexMut<usize> for Emails {
    fn index_mut(&mut self, at: usize) -> &mut Email {
        &mut self.0[at]
    }
}
impl fmt::Debug for Emails {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_list().entries(&self.0).finish()
    }
}
impl From<Vec<Email>> for Emails {
    fn from(emails: Vec<Email>) -> Self {
        emails.into_iter().collect()
    }
}
impl<E: Into<SharedEmail>> FromIterator<E> for Emails {
    fn from_iter<I: IntoIterator<Item = E>>(emails: I) -> Self {
        Self(emails.into_iter().map(Into::into).collect())
    }
}
impl<E: Into<SharedEmail>> Extend<E> for Emails {
    fn extend<I: IntoIterator<Item = E>>(&mut self, emails: I) {
        self.0.extend(emails.into_iter().map(Into::into));
    }
}
impl<'a> IntoIterator for &'a Emails {
    type Item = &'a Email;
    type IntoIter = Iter<'a>;
    fn into_iter(self) -> Iter<'a> {
        self.iter()
    }
}
impl<'a> IntoIterator for &'a mut Emails {
    type Item = &'a mut SharedEmail;
    type IntoIter = std::slice::IterMut<'a, SharedEmail>;
    fn into_iter(self) -> Self::IntoIter {
        self.0.iter_mut()
    }
}
impl IntoIterator for Emails {
    type Item = Email;
    type IntoIter = std::iter::Map<std::vec::IntoIter<SharedEmail>, fn(SharedEmail) -> Email>;
    fn into_iter(self) -> Self::IntoIter {
        self.0.into_iter().map(Email::from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn three() -> Emails {
        (1..=3).map(|id| Email { id, subject: format!("Message {id}"), ..Default::default() }).collect()
    }
    /// The positions where `a` and `b` hold one and the same message in memory.
    fn same(a: &Emails, b: &Emails) -> Vec<bool> {
        a.shared().zip(b.shared()).map(|(a, b)| Arc::ptr_eq(&a.0, &b.0)).collect()
    }

    #[test]
    fn a_copy_shares_every_message_and_a_change_copies_only_its_own() {
        let before = three();
        let mut after = before.clone();
        assert_eq!(same(&before, &after), [true; 3]);
        for email in &mut after {
            if email.id == 2 {
                email.read = true;
            }
        }
        assert_eq!(same(&before, &after), [true, false, true], "looking at a message copies nothing");
        assert!(!before[1].read && after[1].read);
        assert_ne!(before, after);
    }

    #[test]
    fn the_stored_form_is_the_list_of_messages() {
        let emails = three();
        let list: Vec<Email> = emails.iter().cloned().collect();
        let document = serde_json::to_string(&emails).unwrap();
        assert_eq!(document, serde_json::to_string(&list).unwrap());
        assert_eq!(serde_json::from_str::<Emails>(&document).unwrap(), emails);
    }
}
