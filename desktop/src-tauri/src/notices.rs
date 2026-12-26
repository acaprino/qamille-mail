//! The notices that the background work leaves in the page (docs/aspetto-nativo.md, rule 28).

/// What waits for the page: every notice, in order, until the page has asked; after that nothing waits, until a new page
/// starts loading.
#[derive(Debug, Default)]
struct Inbox {
    asked: bool,
    waiting: Vec<String>,
}

impl Inbox {
    fn arrive(&mut self, text: String) -> Option<String> {
        todo!()
    }
    fn take(&mut self) -> Vec<String> {
        todo!()
    }
    fn page_started(&mut self) {
        todo!()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_notice_waits_for_the_page_and_then_goes_straight() {
        let mut inbox = Inbox::default();
        for text in ["one", "two", "one"] {
            assert_eq!(inbox.arrive(text.into()), None);
        }
        assert_eq!(inbox.take(), ["one", "two"], "in order, the same words once");
        assert_eq!(inbox.arrive("three".into()), Some("three".into()));
        inbox.page_started();
        assert_eq!(inbox.arrive("four".into()), None, "a page that loads again asks again");
        assert_eq!(inbox.take(), ["four"]);
    }
}
