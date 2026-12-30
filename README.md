# LAN Player for LG webOS

A lightweight, remote-friendly, read-only network video player. Browse the video library exposed by VLC for iPhone/iPad directly, or connect to Windows and NAS SMB2/3 shares through the included bridge. Video transfer is streamed; the app has no fixed file-size limit and does not create complete local copies.

## Install from Homebrew Channel

1. On your LG TV, open **Homebrew Channel > Settings > Add repository**.
2. Enter this exact URL:

   `https://raw.githubusercontent.com/mickyd124/webos-lan-player/main/repo.json`

3. Return to the app list, select **LAN Player**, and install it.

Alternatively, download the IPK in [dist](dist/) and install it with LG's webOS development tools or a compatible device manager. Root access is not required by this app's own code, although Homebrew Channel availability depends on your TV setup.

## iPhone / iPad: direct VLC sharing

1. Connect the TV and iPhone to the same Wi-Fi or home network; do not use a guest network that isolates clients.
2. In VLC, open **Browse** (called **Network** in some versions), then enable **Sharing via Wi-Fi**.
3. Leave VLC open, and note the numeric HTTP address and port VLC displays, e.g. `http://192.168.1.180:8080`. Use the actual address shown.
4. Open LAN Player on the TV, choose **+ Add**, select **VLC for iPhone / iPad**, enter its address, give it a name, and select **Save & connect**.
5. If VLC asks for a passcode, edit the connection and enter your correct VLC PIN, then reconnect. The app does not persist the PIN and only authenticates in response to a challenge.
6. Select a video. Use the remote's arrows/OK, back, play/pause and seeking controls.

This is direct HTTP from VLC to the TV: no PC, companion, internet storage or SMB server required. The app uses VLC's published `/libMediaVLC.xml` media catalog and advertised download links only. Videos outside VLC's shared local media library (including unimported Photos or cloud-only media) are not available until added to VLC. If a video appears twice in grouped playlists, it is de-duplicated by the stream URL. VLC's own Wi-Fi sharing feature can be disabled by device or app settings.

## Windows / NAS / Linux SMB share

VLC's iPhone feature is HTTP, not SMB. For actual SMB shares the app includes a Python bridge that reads SMB2/3 on your behalf, provides a read-only folder listing, and streams bytes with HTTP Range support. It needs a computer or compatible NAS to run. Use a dedicated read-only SMB account and keep it on your trusted home network. No credentials are included in the app or repository.

Linux/macOS:

```sh
cd bridge
sh start-linux.sh --smb smb://192.168.1.20/Videos --user your-user --bind 0.0.0.0
```

Windows (PowerShell, Python 3 installed):

```powershell
cd bridge
.\start-windows.ps1 --smb smb://192.168.1.20/Videos --user your-user --bind 0.0.0.0
```

Enter the SMB password at the prompt. Copy the printed random access token, then add a connection on the TV with type **SMB / NAS via bridge**, the **bridge computer's** LAN address (for example `http://192.168.1.30:8765`), and token. Multiple shares can be served by separate bridge instances on different ports.

For a local-folder share, no SMB dependency is necessary:

```sh
python3 bridge/server.py --local /path/to/videos --bind 0.0.0.0
```

The bridge token is saved on the TV along with the connection. HTTP traffic (including the bridge token and any VLC authentication) is not encrypted on an HTTP-only LAN. Never expose the bridge, VLC sharing port, or SMB port to the public internet; restrict incoming port 8765 on the host firewall to your trusted LAN or TV IP. The bridge defaults to loopback unless you explicitly specify a LAN bind address. To persist the bridge token across restarts, set the private environment variable `LANPLAYER_TOKEN` (at least 16 characters) on your bridge host; do not commit it. For a password prompt, provide `--user`; alternatively set `SMB_PASSWORD` privately on your bridge host.

## Playback compatibility

Video listing includes common video file extensions, but actual decoding is performed by the LG TV media stack. MP4 with H.264 video and AAC audio is the best initial test. MKV, HEVC, DTS, AVI, subtitles, codecs, maximum bitrate, and seeking depend on the TV model, media container, and source's Range support. No conversion or transcoding is included. In the direct VLC mode, some firmware may not accept VLC's generic download MIME type; use an MP4 and, if needed, report the TV model and firmware for a compatibility update. The bridge only streams real video files; the app has no artificial file-size cap.

## Develop / build

Requires Node.js and Python 3 on the build computer.

```sh
npm install -g @webos-tools/cli@3.2.6
node tests/test-adapter.js
python3 tests/test_bridge.py
sh tools/build.sh mickyd124/webos-lan-player
```

The build script uses the official `ares-package` command and writes the IPK, catalog and manifest to the repository. When publishing a new version, update both app and service versions, rebuild, and commit the changed dist and catalog files together. The GitHub Actions CI workflow tests and builds an artifact, but does not push an updated catalog automatically.

## Validation and limitations

- Automated localhost tests cover XML media listing, VLC authentication challenge, duplicate filtering, SMB-style list normalization, bridge access token, folder list filtering, HTTP byte ranges and invalid paths.
- The IPK is produced by the official webOS TV CLI and contains both the frontend and JavaScript service.
- Physical testing on an LG TV, the user's iPhone and a real remote SMB server is still required. The SMB bridge's local-folder mode was integration-tested; the SMB backend requires access to an actual SMB server.
- Connections persist in local storage; clearing TV app data removes them.
- Read-only software, with no upload/delete capabilities or app-side transcoding.

Sources: [VLC iOS sharing documentation](https://docs.videolan.me/vlc-ios-user/gettingstarted/media_synchronization.html), [VLC iOS source](https://github.com/videolan/vlc-ios/blob/master/Sources/WiFi%20Sharing/VLCHTTPConnection.m), [webOS JS service guide](https://webostv.developer.lge.com/develop/guides/js-service-usage), [Homebrew repository example](https://github.com/webosbrew/docs/blob/main/test/repo.json).
