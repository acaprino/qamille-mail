/** Files from Explorer or the clipboard, given to a composer that attaches them. */

// The same limit as ATTACHMENT_CAP_BYTES (app/src/domain/rules.rs): a larger file is refused before it is read.
const LIMIT = 25 * 1024 * 1024;

/** Only files: cells copied in Excel and an image moved inside the editor also carry text, and stay the editor's. */
export function carriesFiles(data: Pick<DataTransfer, 'types'> | null): boolean {
  return !!data && data.types.includes('Files') && !data.types.some((type) => type.startsWith('text/'));
}

/** `[u32 LE metadata length][JSON {existing, files: [{name, size}]}][bytes]`, read by `attach_files_to_draft`. */
export async function fileFrame(files: File[], existing: string[]): Promise<Uint8Array> {
  if (files.reduce((total, file) => total + file.size, 0) > LIMIT) throw new Error('Attachments exceed the 25 MB limit');
  const contents = await Promise.all(files.map(async (file) => {
    try {
      return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
    } catch {
      throw new Error('This item could not be read. Attach files, not folders.');
    }
  }));
  const metadata = new TextEncoder().encode(JSON.stringify({
    existing,
    files: contents.map(({ name, bytes }) => ({ name, size: bytes.length })),
  }));
  let offset = 4 + metadata.length;
  const frame = new Uint8Array(contents.reduce((total, { bytes }) => total + bytes.length, offset));
  new DataView(frame.buffer).setUint32(0, metadata.length, true);
  frame.set(metadata, 4);
  for (const { bytes } of contents) {
    frame.set(bytes, offset);
    offset += bytes.length;
  }
  return frame;
}
