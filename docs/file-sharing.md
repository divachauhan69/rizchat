# File & Media Sharing Architecture

## 1. Upload & Download Flow

- **Upload Endpoint**: `POST /api/conversations/:id/attachments`
  - Accepts `multipart/form-data` (up to `5` files per request; configurable `MAX_UPLOAD_MB`, default `15` MB per file).
  - Streams request body through a hard byte-count limiter (`MAX_FILE_BYTES * 5 + 512 KB`) using Node 22 built-in `FormData` parsing (`server/src/storage.ts`).
  - Validates file extension AND inspects actual binary magic bytes / UTF-8 validity before writing to `server/uploads/` (`UPLOAD_DIR`) under a generated UUID filename (`crypto.randomUUID() + ext`).
  - Persists attachment metadata in MongoDB (`AttachmentModel`) and returns `{ attachments: AttachmentMeta[] }`.
- **Download / Preview Endpoint**: `GET /api/attachments/:id`
  - Requires `requireAuth` and verifies `isMember(conversation, req.userId)` before streaming from disk.
  - Sends strict security headers:
    - `X-Content-Type-Options: nosniff`
    - `Content-Security-Policy: sandbox`
    - `Cross-Origin-Resource-Policy: cross-origin` (required so authenticated `<img>`, `<video>`, and `<audio>` tags load when client and API run on separate origins/ports)
    - `Content-Type` from validated magic-byte MIME mapping
    - `Content-Disposition: inline` for safe images, video, audio, and PDFs (with `sandbox` CSP); `attachment` for Office/ZIP/TXT or `?download=1`.

## 2. Permitted File Formats

- **Images**: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`
- **Videos**: `.mp4`, `.webm`
- **Audio**: `.mp3`, `.wav`, `.ogg`, `.m4a`
- **Documents & Archives**: `.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.ppt`, `.pptx`, `.zip`, `.txt`
- **Blocked**: Executables (`.exe`, `.bat`, `.sh`, `.ps1`, `.dll`), scripts (`.js`, `.mjs`), and active markup (`.html`, `.svg`) are rejected with `400`.

## 3. Configuration & Modularity

- Environment variables: `MAX_UPLOAD_MB` (1–50, default `15`), `UPLOAD_DIR` (default `uploads`).
- `server/src/storage.ts` isolates disk I/O (`saveValidatedFile`, `openUploadStream`, `copyStoredFile`, `deleteStoredFile`) so an S3/object-storage adapter can replace local storage without changing controllers or database metadata.
- Note: Malware scanning (e.g., ClamAV) is not bundled in this local build and should be added at the edge/worker layer for public deployments.
