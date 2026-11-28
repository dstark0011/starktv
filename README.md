# StarkTV

A home-made IPTV player for an Xtream Codes playlist. It runs on the **Fire TV Stick**, **Android phones** and
**Windows**, and looks and works the same on all three.

It includes:

- A Sky-style **TV guide** and an **info banner**.
- **Smart search**, with "Matches & events" cards for football, cricket, rugby and UFC.
- **Films** and **Series** pages with Continue watching and recommendations.
- **Alerts** when a show you watch gets a new season.
- A **live delay** of 15 seconds, building up quietly in the background, with up to 30 minutes of pause and rewind.
- A **connection light**, and an automatic switch to a lower-quality channel on slow internet.

## Downloads

| Device | Link |
|---|---|
| **Fire TV / Fire Stick** | https://github.com/dstark0011/starktv/releases/latest/download/StarkTV.apk |
| **Android phone** | https://github.com/dstark0011/starktv/releases/latest/download/StarkTV-Phone.apk |
| **Windows** | https://github.com/dstark0011/starktv/releases/latest/download/StarkTV-Windows.zip |

The links always give the newest version. The full list is on the
[Releases](https://github.com/dstark0011/starktv/releases) page, and what's new is in
[CHANGELOG.md](CHANGELOG.md).

## Install on a Fire TV Stick

1. On the Fire Stick, go to **Settings → My Fire TV → Developer options → Install unknown apps**, and turn it on for
   **Downloader**. If Developer options is missing, go to **Settings → My Fire TV → About** and click the device
   name 7 times.
2. Install **Downloader** (by AFTVnews) from the Amazon Appstore.
3. In Downloader, enter the Fire TV link above and press Go.
4. Press **Install**, open StarkTV and add your playlist (server, username and password). You only do this once.

**Updates:** the Fire Stick installs new versions itself. When one is ready, Android shows an **Update** screen
while you're on the menu, never in the middle of live TV. Press **Update** and you're done. You can turn this off
in Settings → *Install updates automatically*, and you'll get an "Update available" box instead.

## Install on an Android phone

1. Open the **Android phone** link above in Chrome and tap the download when it finishes.
2. If asked, let Chrome install apps, then tap **Install**.
3. Open StarkTV and add your playlist.

Use the phone version (`StarkTV-Phone.apk`), not the Fire TV one. The phone version can't install apps itself, so
Google Play Protect doesn't warn about it.

**Updates:** StarkTV tells you when a new version is out. Tap **Update now**, then tap the download to install it
over the top. Your login and settings stay.

## Install on Windows

1. Download the **Windows** link above.
2. Right-click the zip → **Extract All**, and pick somewhere permanent, for example `Documents\StarkTV`.
3. Open the **StarkTV** folder and double-click **StarkTV v4.xx.exe**.
4. If Windows says *"Windows protected your PC"*, click **More info → Run anyway**. You only see this the first
   time, because the app isn't signed.
5. For a desktop icon, right-click the exe → **Show more options → Send to → Desktop (create shortcut)**.

StarkTV uses VLC for channels the built-in player can't play, and offers to install VLC if the PC doesn't have it.
Saved playlists carry over from older versions.

**Updates:** StarkTV tells you when a new version is out. **Update now** downloads the zip; close StarkTV, unzip it
over the same folder and run the new exe.

## Using it

**Fire TV remote**

- **Arrows** move around, **OK** selects, **Back** goes back. Press Back twice on the guide to exit.
- On a channel, press **OK** once to play it in the small picture, and OK again for full screen.
- In full screen:
  - **OK** shows the info banner. OK again pauses or plays.
  - **◀ ▶** jump 10 seconds.
  - **⏪ ⏩** rewind and fast-forward (×2 / ×6 / ×12 / ×30).
  - **Hold ▶❚❚** to go back to live.
  - **▲ ▼** change channel.
- **Menu (☰)**, or holding OK on a channel or category, adds it to favourites.
- Films and series in full screen: **OK** shows play/pause, the seek bar and **CC** (subtitles).

**Phone**

- Tap the picture for full screen.
- In full screen, tap for the controls:
  - play/pause and 10-second skips;
  - the seek bar, with **LIVE** to jump back to live;
  - **CC** for subtitles and sound tracks;
  - the mini player (picture in picture);
  - brightness on the left and volume on the right.
- Slide up or down on the left edge for brightness, or the right edge for volume. Swipe up or down in the middle
  to change channel.
- Press **Home** while something's playing and it carries on in a small floating window.

**Handy settings**

| Setting | What it does |
|---|---|
| **Live delay** | How far behind live to sit (15 s by default). More delay means fewer drop-outs. |
| **Buffer for slow internet** | Automatic by default: goes to 45 s if the picture keeps stopping. |
| **Test my internet** | Shows what your connection can play: SD, HD, Full HD or 4K. |
| **Subtitles** | Off unless you pick them. |
| **Clock overlay** | Fire TV only: real time, time on screen, and seconds behind live. |
| **Playback log** | What the player did recently. Useful if something odd happens. |
| **Check for updates** | Checks GitHub for a new version straight away. |

## For developers

- **How builds work:** every push to `main` builds all three versions on GitHub Actions
  (`.github/workflows/build.yml`) and publishes them as the latest release. The release name and notes come from
  the top entry of `CHANGELOG.md`.
- **Where the code lives:**
  - `app/`: the Android app (Kotlin, with a WebView over Media3 ExoPlayer), in two builds:
    - `tv` for the Fire TV, which can install its own updates;
    - `phone` for phones, without the install-apps permission.
  - `app/src/main/assets/web/app.js`: the app itself, shared with Windows.
  - `windows/`: Electron with embedded VLC. Its `app/app.js` and `app/style.css` are copies; run
    `tools/sync-web.sh` after editing the Android ones.
  - `tests/`: Playwright tests that run the page with a fake provider and a fake Fire TV or phone.
- **Signing key:** `app/starktv.keystore` must never change, because installed copies only accept updates signed
  with the same key.
- **More detail:** [CLAUDE.md](CLAUDE.md) has the rules for making changes.

StarkTV doesn't come with any channels. It only plays the playlist you add, from your own provider.
