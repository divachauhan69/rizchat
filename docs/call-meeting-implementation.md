# Call Meeting UI Implementation

## Client

- `calling-module/client/src/components/MeetingParticipantGrid.tsx` renders stream-backed participant tiles, camera/microphone/hand state, and the four layout modes.
- `calling-module/client/src/components/ActiveCallView.tsx` presents the direct-call meeting, participant/chat/details panels, device controls, reactions, hand raise, screen sharing, and invitations.
- `calling-module/client/src/components/GroupCallView.tsx` uses the same meeting layout while retaining group-call chat and signaling.
- `calling-module/client/src/call-overlay.css` contains theme-token-based meeting surfaces, touch targets, safe-area spacing, and responsive/orientation rules.
- `calling-module/client/src/services/callManager.ts` and `groupCallManager.ts` own WebRTC media/device behavior and synchronize participant state through Socket.IO.
- `calling-module/client/src/services/callApiService.ts` normalizes both host-app (`username`/`avatar`) and standalone (`displayName`/`avatarUrl`) user-directory results for the invite picker.

## Signaling and persistence

Direct calls use authenticated `call:media-state`, `call:hand-raise`, `call:reaction`, and `call:message` events. Server handlers authorize these actions against active call participants. Direct-call messages are trimmed, limited to 1,000 characters, and the call record retains the latest 100. Reactions are transient.

Group calls use corresponding `group-call:*` events. Microphone, camera, screen-share, and hand-raise state is synchronized in the group-call record; group messages are also limited to 1,000 characters and the latest 100 are retained.

The participant limit remains four total users. Direct-call invitations and the existing group-call flow continue using the established mesh WebRTC signaling rather than introducing a new media server.

## Device handling

- Camera and microphone selection use available media devices and report permission/device failures.
- Screen sharing replaces the outgoing video track and restores the camera when sharing ends.
- Screen sharing is unavailable in mobile browsers, unsupported browsers, and insecure non-local contexts.
- Speaker selection is offered only where `HTMLMediaElement.setSinkId` exists; otherwise output remains on the system default.
