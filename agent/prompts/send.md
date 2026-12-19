---
description: Send text docs from the last turn to a device via Tailscale (Taildrop)
---
Execute a send-to-device workflow.

Simon's phone, asama, has no Taildrop. To send files to Simon, do not use Taildrop:
copy them over SSH into `/home/simon/Pictures/<topic>/` on `root@asama` and `chown` them to simon.

Defaults:
- Files: Markdown documents (`.md`, `.mdx`, `.markdown`) created **or modified** in the last turn.
- Target device: none. A target with a Taildrop receiver must be given in the arguments.

Argument handling (`$ARGUMENTS`):
- If explicit file path(s) are provided, send those instead of last-turn inference.
- If no target device is provided, or the target is asama, copy the files to asama over SSH as above instead.
- If arguments are ambiguous, ask one concise clarifying question.

Rules:
1. Determine target device from args. Without one, use the SSH copy above.
2. Determine files:
   - Prefer explicit paths from args.
   - Otherwise infer Markdown files (`.md`, `.mdx`, `.markdown`) created or modified in the immediately previous turn.
3. Only send Markdown files (`.md`, `.mdx`, `.markdown`).
4. Verify each file exists and is Markdown before sending.
5. Send each file with bash in PTY mode:
   - `sudo tailscale file cp <file> <target>:`
6. After sending, confirm target, filename, and byte size for each file.
7. Keep the final report concise.
