# Call Meeting Known Limitations

- **Four participants maximum:** calls use mesh WebRTC, with a total limit of four participants. Device and network load increases as participants are added.
- **No active-speaker detection:** tiles do not automatically switch based on who is speaking. Users can select a participant for spotlight/sidebar layouts.
- **No per-participant network quality:** the UI does not claim individual connection scores or automatically react to a specific participant's network conditions.
- **Screen sharing:** unavailable in mobile browsers and browsers without `getDisplayMedia`. Browsers require a secure context (HTTPS or localhost) and user permission. The UI disables the action when the current environment is unsupported.
- **Speaker selection:** only available when the browser supports `HTMLMediaElement.setSinkId`; otherwise audio uses the system-selected output.
- **Layout preference:** layout selection is local to the current meeting and resets when a later meeting starts.
- **Physical-device validation:** automated tests and the responsive CSS smoke check do not replace testing with the target devices, operating systems, browsers, and real media hardware.
