<p align="center">
  <img src="desktop/src-tauri/icons/icon.png" width="88" height="88" alt="Qamille logo" />
</p>

<h1 align="center">Qamille</h1>

<h3 align="center">Your inbox. Your meetings. Your context.</h3>

<p align="center">
  Email, meetings and AI. Finally in one place.<br />
  Organize your inbox, record conversations and find what matters.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/desktop-Windows-4770DF?style=flat-square" alt="Windows desktop" />
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/backend-Rust-252A34?style=flat-square&amp;logo=rust" alt="Rust backend" /></a>
  <a href="https://tauri.app/"><img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&amp;logo=tauri&amp;logoColor=white" alt="Tauri 2" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&amp;logo=react&amp;logoColor=black" alt="React 19" /></a>
  <img src="https://img.shields.io/badge/search-local_AI-4770DF?style=flat-square" alt="Local AI search" />
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#guides">Guides</a>
</p>

<p align="center">
  <img src="docs/assets/qamille-inbox.png" alt="Qamille desktop with a unified inbox, multiple accounts and AI email summaries" width="1440" />
  <br />
  <sub>Actual desktop app in demo mode. All accounts and messages are sample data.</sub>
</p>

<a id="features"></a>
## Less switching. More doing.

| | What you get |
| :--- | :--- |
| 📬 **One inbox. Every account.** | Gmail accounts together, and Italian certified mailboxes (PEC) beside them. Paged conversations, snooze, tasks, autosaved drafts, attachment previews, mail export and offline storage controls. |
| 🎙️ **Record it. Keep the context.** | Capture microphone and system audio during **Meet, Zoom or Teams**. Import audio, transcribe with **Whisper on your Qamille server**, even on your own PC with Docker, or with your own provider key, generate summaries and source-linked action items, and export your notes. No meeting bot. |
| 🔔 **Never miss the next call.** | Floating reminders for local events and your primary Google calendar. **Join** or **Join and record**, with one click. |
| 🔎 **Search by keyword or meaning.** | Qamille combines BM25 with embeddings from the service configured on your server. Search email and attachments, including images when supported. Check coverage, pause indexing and resume where you left off. |
| ✨ **Ask your workspace.** | Compare an offer with the final agreement. Reopen the original email, attachment or meeting segment behind each answer. Use **your Qamille server** (no key to paste: Qamille tells you before you agree whether it forwards requests to an outside service), or bring **local Ollama, Anthropic or an OpenAI-compatible endpoint** with your own key. |
| 🗓️ **Keep people and plans together.** | **Google Calendar**, unified local and Google contacts, vCard import and duplicate management. |
| 🔌 **Bring your own agents.** | Connect **Codex, Claude and other MCP clients**. You choose which accounts they can access and what they can do. |

<sub>Transcription runs after recording. Meeting reminders require Qamille to stay open, even minimized.</sub>

## Your data stays with you

Qamille keeps your mail, recordings, conversation history and search indexes in
`data/` beside the app. SQLite loads conversations a page at a time. Keyword
search and conversations work offline with the data on your device.

For semantic search, your [Qamille server](docs/server-sul-pc.md) turns supported
content and queries into vectors. Qamille ranks the results on your device.
The server can run on your PC in Docker. The AI service you choose receives the
passages needed to answer your question. Automatic conversation summaries are optional.

Keep that folder private: it also contains the key to your encrypted credentials. Only record meetings with the required permission.

<a id="quick-start"></a>
## Quick start

On Windows, install **Node.js 22.12+**, **Rust stable** with edition 2024 support, **Visual Studio C++ Build Tools** and **WebView2**. From the repository root:

```powershell
.\build-release.bat --no-install
.\Start-Qamille.cmd
```

The app is built to `release/Qamille.exe` (without `--no-install` it is also installed into `D:\Software\Qamille`). Add an account in **Settings → Accounts**. See the [OAuth guide](docs/oauth-google.md) if Google sign-in needs configuration.

Just looking around? Run `Preview-Qamille.cmd` after building to open a separate demo workspace with sample data.

<details>
<summary><strong>Local development</strong></summary>

```powershell
cd desktop
npm ci
npm run desktop
```

The Windows app in `desktop/` uses Tauri 2, React 19, TypeScript and Sigrid. The [shared Rust crate](app/ARCHITECTURE.md) in `app/` provides the mail engine and the standalone `qamille-mcp` server.

See the [desktop guide](desktop/README.md) for manual builds and tests. Standalone builds must include `--features custom-protocol`.

The optional server with user accounts and password sign-in lives in `server/` (standalone crate `qamille-server`); see the [server guide](server/README.md).

</details>

## Guides

[Test playbook · Flussi, comandi e prove end-to-end](docs/playbook/README.md)

[Gmail and local storage](docs/gmail.md) · [Gmail API design](docs/specs/2026-12-27-gmail-api-design.md) · [Migration plan and dependencies](docs/superpowers/plans/2026-12-27-gmail-api.md) · [Migration checks](docs/playbook/gmail-api.md)

[Everyday mail](docs/posta-uso-quotidiano.md) · [Known limits](docs/known-limits.md) · [Feature specification](docs/specs/2026-12-27-posta-uso-quotidiano-design.md) · [Implementation plan](docs/superpowers/plans/2026-12-27-posta-uso-quotidiano.md) · [Acceptance cases](docs/playbook/posta-uso-quotidiano.md)

[Conversations and search](docs/conversazioni-e-ricerca.md) · [Indexing](docs/indicizzazione-completa.md) · [Meetings](docs/meetings-implementazione.md) · [AI agents and MCP](docs/assistenti-installazione.md) · [Portable storage](docs/portable.md)

[Conversation design](docs/specs/2026-12-27-conversazioni-e-ricerca-design.md) · [Embedding contract](docs/specs/2026-12-27-embedding-design.md) · [Implementation plan and verification status](docs/superpowers/plans/2026-12-27-conversazioni-e-ricerca.md)

**In active development for Windows and Gmail.** Certified mailboxes (PEC) are new and not yet verified on every provider. Some real-device and provider checks remain open. See the [provider checks](docs/provider/pec.md#prova-comune) and the limitations in the guides. The desktop composer sends immediately. Deliveries scheduled through MCP, older scheduled drafts and background work require Qamille to be running on an awake computer. Detailed guides are currently mostly in Italian.

## Contributing

Ideas, bug reports and pull requests are welcome. Describe the problem, include relevant tests and keep personal data and credentials out of your contributions.

## License

Qamille is released under the [MIT license](LICENSE). The name and the logo are not part of it: see [TRADEMARKS.md](TRADEMARKS.md). Third-party components retain their [own licenses](app/src/infrastructure/meeting_processing/THIRD_PARTY.md).

---

<p align="center">
  <strong>Less time piecing things together. More time moving forward.</strong>
</p>
