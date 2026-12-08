# RizChat – Backup and Recovery Architecture

Date: 2026-12-05

## 1. Current State (Honest Scope)
- **Automated / Encrypted Cloud Chat Backups (`Client-Encrypted Backup Vault`)**: **`NOT_IMPLEMENTED`** in this release.
- Standard MongoDB database collections (`users`, `sessions`, `conversations`, `messages`, `attachments`, `reports`) and disk attachment files (`UPLOAD_DIR`) store server-persisted application state.

## 2. Operational Backup Procedures (Infrastructure Level)
For self-hosted or production demonstrations, operators should back up **both** MongoDB and the local attachment storage directory on a synchronized schedule:
1. **MongoDB Snapshot**:
   ```bash
   mongodump --uri="$MONGODB_URI" --archive=rizchat-db-$(date +%F).gz --gzip
   ```
2. **Attachment Storage Archive (`UPLOAD_DIR`)**:
   Archive the `server/uploads` (or configured `UPLOAD_DIR`) directory alongside the matching database dump so `AttachmentModel.storageName` references remain consistent.
3. **Ghost Data Behavior During Backups**:
   - Consumed or revoked Ghost messages immediately `$unset` `ghost.ciphertext` / `ghost.attachment` and unlink the physical file from `UPLOAD_DIR`. Any point-in-time DB snapshot taken *after* consumption/revocation contains zero secret text or Ghost attachment bytes.

## 3. Disaster Recovery Verification
1. Restore MongoDB archive (`mongorestore --gzip --archive=...`).
2. Restore matching `UPLOAD_DIR` files.
3. Restart `server` and verify `/api/health`, login, existing conversation history, and file attachment downloads.

## 4. Future Client-Encrypted Backup Roadmap
- Allow users to export/restore key-wrapped encrypted JSON chat archives using WebCrypto (`PBKDF2` / `Argon2id` + `AES-GCM`) once device key management / E2EE is introduced.
