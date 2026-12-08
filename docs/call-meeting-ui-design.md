# Call Meeting UI Design

## Design goals

- Give direct and group calls one consistent, meeting-style interface.
- Reuse the host app's glass surfaces, accent, text, and danger tokens so calls follow the selected app theme.
- Keep core call actions reachable on touch screens and desktop without keypad controls.
- Make the participant limit and device limitations clear rather than showing controls that cannot work.

## Meeting layout

- **Header:** call name/type, connection state, duration, participant count, layout selector, meeting details, and fullscreen.
- **Stage:** shared participant tiles backed by local and remote media streams. Tiled, spotlight, and sidebar layouts change the actual presentation; Auto selects the standard grid.
- **Side panel:** participants, call-scoped chat, or meeting details/private notes.
- **Toolbar:** participant/chat/add-person actions, microphone/camera/screen-share/hand/reaction controls, device settings, notes, more options, and leave/end.
- **Incoming invite:** a compact, two-action invitation card consistent with the call theme.

Direct and group calls use the same participant grid and visual language. Existing signaling, call history, and the four-person mesh-call limit remain in place.

## Theme and responsive behavior

The call overlay consumes the app's semantic theme variables (including `--gc-bg-mesh`, `--glass-card`, `--glass-border`, `--gc-accent`, and `--gc-danger`) instead of defining a separate call palette. This keeps contrast and surfaces aligned with the host's current mode.

The meeting uses responsive CSS at 760px, 480px, and 370px, plus portrait/landscape adjustments. Small screens stack toolbar clusters, compact the header, and keep panels within the call stage. Safe-area insets are applied to the overlay and toolbar for devices with display cutouts or gesture areas.

## Interaction principles

- Controls expose their current state through accessible labels and pressed/disabled states.
- The layout selector changes local presentation only; it does not affect other participants.
- Screen sharing is disabled with an explanation when the browser/device does not support it.
- Invite and chat errors are surfaced in the meeting UI; participant invitations stop at four total people.
