//! Long reads made by a few threads at once.
use std::{num::NonZero, ops::Range, panic, thread};

/// The rest of the computer stays with the window, the mail sync and the person's own work.
const MOST: usize = 4;

/// How many threads this computer gives to one read.
pub(super) fn available() -> usize {
    thread::available_parallelism().map_or(1, NonZero::get).min(MOST)
}

/// Cuts the places of `length` things into a part for each of `threads`, one when they are not worth two: at
/// least `least` things each. Gives what `read` answers for each part, in their order; `read` has the number
/// of its part, from 0, which is always less than `threads`.
pub(super) fn read<T: Send>(length: usize, least: usize, threads: usize, read: impl Fn(usize, Range<usize>) -> T + Sync) -> Vec<T> {
    let threads = threads.min(length / least.max(1)).max(1);
    let size = length.div_ceil(threads);
    let part = |number: usize| (number * size).min(length)..((number + 1) * size).min(length);
    thread::scope(|scope| {
        let read = &read;
        let others: Vec<_> = (1..threads).map(|number| scope.spawn(move || read(number, part(number)))).collect();
        let first = read(0, part(0));
        let others = others.into_iter().map(|other| other.join().unwrap_or_else(|cause| panic::resume_unwind(cause)));
        std::iter::once(first).chain(others).collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_parts_cover_everything_once_and_answer_in_order() {
        for (length, threads) in [(0, 1), (1, 1), (7, 1), (8, 2), (9, 2), (16, 4), (1_000, 4), (1_001, 4)] {
            let answers = read(length, 4, 4, |number, part| (number, part.collect::<Vec<_>>()));
            assert_eq!(answers.iter().map(|(number, _)| *number).collect::<Vec<_>>(), (0..threads).collect::<Vec<_>>(), "{length}");
            assert_eq!(answers.into_iter().flat_map(|(_, part)| part).collect::<Vec<_>>(), (0..length).collect::<Vec<_>>());
        }
    }
}
