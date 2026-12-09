use super::{
    AppError, AppResult, AudioCapture, AudioChunk, PLAYBACK_BYTES_PER_MS, PLAYBACK_RANGE_BYTES,
    WAV_HEADER_BYTES,
};
use std::{path::PathBuf, sync::Arc};

/// A bounded, seekable mono WAV assembled from the recording when the player reads it.
pub struct MeetingPlayback {
    pub token: String,
    capture: Arc<dyn AudioCapture>,
    folder: PathBuf,
    chunks: Vec<AudioChunk>,
    data_bytes: u32,
}

impl MeetingPlayback {
    pub(super) fn new(
        capture: Arc<dyn AudioCapture>,
        folder: PathBuf,
        chunks: Vec<AudioChunk>,
        duration_ms: u64,
    ) -> AppResult<Self> {
        let mut token = [0u8; 24];
        getrandom::fill(&mut token).map_err(|_| AppError::storage("Cannot open a playback session"))?;
        Ok(Self {
            token: token.iter().map(|byte| format!("{byte:02x}")).collect(),
            capture,
            folder,
            chunks,
            data_bytes: (duration_ms * PLAYBACK_BYTES_PER_MS) as u32,
        })
    }

    pub fn total_bytes(&self) -> u64 {
        WAV_HEADER_BYTES + u64::from(self.data_bytes)
    }

    /// Read a half-open range. The millisecond boundaries may enclose a few extra samples,
    /// which are trimmed before the response reaches the player.
    pub fn read_bytes(&self, start: u64, end: u64) -> AppResult<Vec<u8>> {
        if start >= end || end > self.total_bytes() || end - start > PLAYBACK_RANGE_BYTES {
            return Err(AppError::validation("Invalid audio playback range"));
        }
        let mut bytes = Vec::with_capacity((end - start) as usize);
        if start < WAV_HEADER_BYTES {
            let header = [
                b"RIFF".as_slice(),
                &(self.data_bytes + 36).to_le_bytes(),
                b"WAVEfmt ",
                &16u32.to_le_bytes(),
                &1u16.to_le_bytes(),
                &1u16.to_le_bytes(),
                &16_000u32.to_le_bytes(),
                &32_000u32.to_le_bytes(),
                &2u16.to_le_bytes(),
                &16u16.to_le_bytes(),
                b"data",
                &self.data_bytes.to_le_bytes(),
            ].concat();
            bytes.extend_from_slice(&header[start as usize..end.min(WAV_HEADER_BYTES) as usize]);
        }
        if end > WAV_HEADER_BYTES {
            let left = start.saturating_sub(WAV_HEADER_BYTES);
            let right = end - WAV_HEADER_BYTES;
            let start_ms = left / PLAYBACK_BYTES_PER_MS;
            let end_ms = right.div_ceil(PLAYBACK_BYTES_PER_MS);
            let pcm = self.capture.playback_pcm(&self.folder, &self.chunks, start_ms, end_ms)?;
            let start_at = (left % PLAYBACK_BYTES_PER_MS) as usize;
            let end_at = start_at + (right - left) as usize;
            let range = pcm.get(start_at..end_at)
                .ok_or_else(|| AppError::storage("Audio playback returned an incomplete range"))?;
            bytes.extend_from_slice(range);
        }
        Ok(bytes)
    }
}
