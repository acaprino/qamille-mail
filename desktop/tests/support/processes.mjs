// The processes of Qamille and WebView2 on this computer, as Windows counts them.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** Every one of them: `{ pid, parent, name, mb, resident }`, private memory committed and in RAM. */
export async function running() {
  const script = "$used = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $used[[int]$_.IDProcess] = $_.WorkingSetPrivate }; "
    + "Get-CimInstance Win32_Process -Filter \"Name='Qamille.exe' or Name='msedgewebview2.exe'\" | ForEach-Object { [pscustomobject]@{ pid = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name; private = $_.PrivatePageCount; resident = $used[[int]$_.ProcessId] } } | ConvertTo-Json -Compress";
  const { stdout } = await promisify(execFile)('pwsh', ['-NoProfile', '-Command', script], { maxBuffer: 1e8 });
  const mb = (bytes) => Math.round((bytes ?? 0) / 1048576);
  return [stdout.trim() ? JSON.parse(stdout) : []].flat().map((one) => ({ ...one, mb: mb(one.private), resident: mb(one.resident) }));
}
/** The process `pid` and what it started, WebView2 included. */
export async function processes(pid) {
  const all = await running();
  const mine = new Set([pid]);
  for (let found = -1; found !== mine.size;) { found = mine.size; for (const one of all) if (mine.has(one.parent)) mine.add(one.pid); }
  return all.filter((one) => mine.has(one.pid));
}
