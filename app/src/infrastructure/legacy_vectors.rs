//! The files of vectors that older versions wrote, only read to move them into
//! [`super::vector_index`] (specification of the embeddings, «File precedenti»): one file per
//! message (`search-index/<account>/<email>.bin`) and, before it, one for every message
//! (`rag_index.bin`). Integers and floats are little-endian.
//!
//! | Header | Bytes |
//! | --- | --- |
//! | `SLRAG03`, `SLRAG04`, `SLRAG05` | 7 |
//! | Length of the vectors, `u32` | 4 |
//! | Number of records, `u64` | 8 |
//! | Only `SLRAG05`: model (48, padded with zeros), quantization (16) | 64 |
//!
//! A record of `SLRAG04` and `SLRAG05` is account `u32`, message `u64`, attachment `u64`,
//! fingerprint `u64`, start and end `u32`, SHA-256 of the source, vector. In `SLRAG03` it is
//! message, attachment, fingerprint, length of the text `u32`, text, vector.
use super::vector_index::Passage;
use crate::domain::embedding::{MAX_DIMENSIONS, VectorSpace};

/// The files that name no model come from the versions that had only this one: it was a constant of
/// the program, with vectors of this length, from the first public commit (2026-11-19) until the
/// files began to name their model.
const UNNAMED: (&str, usize) = ("embeddinggemma-2", 256);

pub struct Legacy {
    pub space: VectorSpace,
    /// Account (0: not recorded), message, passage.
    pub records: Vec<(u32, u64, Passage)>,
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, count: usize) -> Result<&'a [u8], &'static str> {
        let (taken, rest) = self.0.split_at_checked(count).ok_or("truncated file")?;
        self.0 = rest;
        Ok(taken)
    }
    fn array<const N: usize>(&mut self) -> Result<[u8; N], &'static str> {
        self.take(N)?.try_into().map_err(|_| "truncated file")
    }
    fn u32(&mut self) -> Result<u32, &'static str> {
        Ok(u32::from_le_bytes(self.array()?))
    }
    fn u64(&mut self) -> Result<u64, &'static str> {
        Ok(u64::from_le_bytes(self.array()?))
    }
}

/// The whole file, or why it cannot be used. Nothing of a file that is not sound is kept.
pub fn decode(bytes: &[u8]) -> Result<Legacy, &'static str> {
    let mut file = Reader(bytes);
    let magic = file.take(7)?;
    let (texts, named) = match magic {
        b"SLRAG03" => (true, false),
        b"SLRAG04" => (false, false),
        b"SLRAG05" => (false, true),
        _ => return Err("unknown format"),
    };
    let dimensions = file.u32()? as usize;
    let count = usize::try_from(file.u64()?).map_err(|_| "too many records")?;
    if !(1..=MAX_DIMENSIONS).contains(&dimensions) {
        return Err("unknown vector length");
    }
    let space = if named {
        let model = file.take(48)?;
        file.take(16)?;
        let end = model.iter().position(|byte| *byte == 0).unwrap_or(model.len());
        let model = std::str::from_utf8(&model[..end]).map_err(|_| "unknown model")?;
        if model.is_empty() {
            return Err("unknown model");
        }
        VectorSpace::named(model, dimensions)
    } else if dimensions == UNNAMED.1 {
        VectorSpace::named(UNNAMED.0, dimensions)
    } else {
        return Err("unknown model");
    };
    let vector_bytes = dimensions * 4;
    let smallest = if texts { 28 } else { 68 } + vector_bytes;
    if count > file.0.len() / smallest {
        return Err("truncated file");
    }
    let mut records = Vec::with_capacity(count);
    for _ in 0..count {
        let account = if texts { 0 } else { file.u32()? };
        let (email, attachment_id) = (file.u64()?, file.u64()?);
        file.u64()?;
        let (start, end, source_hash) = if texts {
            // The text of the passage is not a source that can be checked: it is not kept.
            let length = file.u32()? as usize;
            file.take(length)?;
            (0, 0, [0; 32])
        } else {
            (file.u32()?, file.u32()?, file.array()?)
        };
        let vector: Vec<f32> = file.take(vector_bytes)?.chunks_exact(4).map(|value| f32::from_le_bytes([value[0], value[1], value[2], value[3]])).collect();
        let norm = vector.iter().map(|value| value * value).sum::<f32>().sqrt();
        if !norm.is_finite() || (norm - 1.0).abs() > 0.01 {
            return Err("invalid vector");
        }
        records.push((account, email, Passage { attachment_id, start, end, source_hash, input_hash: [0; 32], vector }));
    }
    if !file.0.is_empty() {
        return Err("bytes after the last record");
    }
    Ok(Legacy { space, records })
}
