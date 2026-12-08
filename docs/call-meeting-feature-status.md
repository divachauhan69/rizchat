# Call Meeting Feature Status

## Implemented

- Unified theme-aware meeting interface for direct and group calls.
- Responsive tiled, spotlight, sidebar, and Auto participant layouts.
- Participant status, participant list, raised hands, and call-scoped chat.
- Direct-call invitations with the existing four-person cap.
- Microphone, camera, device selection, screen-share lifecycle, reactions, fullscreen, and leave/end controls.
- Mobile-friendly toolbar and incoming-call invitation presentation.
- Authenticated server handling and persistence for direct-call media state, hand raise, and bounded call messages.
- Group-call participant media-state persistence and synchronization.

## Not implemented

- Automatic active-speaker detection or per-participant network-quality scoring.
- Persistent layout preference between separate meetings.
- More than four mesh-call participants.
- Mobile-browser screen sharing where the platform does not expose a compatible capture API.

See [call-meeting-known-limitations.md](./call-meeting-known-limitations.md) for user-visible constraints.
