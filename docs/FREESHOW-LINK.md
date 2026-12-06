# FreeShow link: Scripture from FreeShow on the stream

When FreeShow shows a Bible passage, the **FreeShow link** program reads it and puts it in the Throne of Grace
**Scripture lower third** on OBS. The control page can also switch **FreeShow's own NDI picture** in OBS on or off.

```
FreeShow (API, port 5506) --> FreeShow link program --> broadcast room --> OBS lower third
                                      |
                                      +--> OBS WebSocket (port 4455): "FreeShow NDI" source on/off
```

## Camera frames: moving OBS cameras (optional)

With **Settings › Camera frames in OBS › Automatic placement** on, the link also moves the OBS camera sources under the windows of the camera frame on air (in the current program scene), hides the cameras that frame doesn't use, and puts Camera 1 back to full screen when no frame is on the stream. It re-applies the layout when another scene goes on air. With Automatic placement off (the default) it never touches the cameras. See `SETUP-OBS.md` › Camera frames.

## Safety (fail safe)
- If FreeShow can't be reached, the API password is wrong, or FreeShow's answer isn't fully understood
  (for example after a FreeShow update), **nothing is put on air**. The control page says why.
- With **Follow FreeShow** on, the lower third is taken off when FreeShow moves away from Scripture,
  when the link program stops (within a second), or when it freezes (within about 20 seconds).
- New text must be read twice in a row (about 0.7 s) before it is sent, so FreeShow's transitions never flash on air.
- Only the first translation is used when FreeShow shows several side by side.

## One-time setup

### 1. FreeShow
1. **Settings → Connections → API**: switch it on. Set a **password** (any long phrase).
2. For the NDI picture (optional): turn on **NDI** for the FreeShow output you want in OBS.

### 2. OBS (on whichever computer runs OBS)
1. **Tools → WebSocket Server Settings**: tick **Enable WebSocket server**, keep port **4455**, tick **Enable Authentication**, note the password.
2. For the NDI picture (optional): install the NDI plugin for OBS (DistroAV), add an **NDI Source** for FreeShow's output and
   name it exactly **FreeShow NDI** (or type its name in the control page's FreeShow panel). Put it in the scenes that need it.

### 3. Control page
**Settings → FreeShow link → Make a token.** Copy it. It is shown only once.

### 4. The link program, on the FreeShow computer
Download the file for that computer from the repository's **Releases** page.
(First time only: on GitHub open **Actions → FreeShow link release → Run workflow**, type `link-v1.0.0`, and run it.
After about two minutes the files appear under **Releases**.)

| Computer | File |
|---|---|
| Windows | `tog-link-windows-x64.exe` |
| Mac with Apple chip (M1–M4) | `tog-link-darwin-arm64` |
| Mac with Intel chip | `tog-link-darwin-x64` |
| Linux | `tog-link-linux-x64` |
| Anything with Node.js 22+ | `tog-link.mjs` (run `node tog-link.mjs`) |

Run it. The first time, it asks for:
- **Broadcast address**: press Enter for `https://broadcast.rccgthroneofgracehessleuk.org`
- **Link token**: paste the token from step 3
- **FreeShow API address**: press Enter for `http://127.0.0.1:5506` (FreeShow on the same computer)
- **FreeShow API password**: from step 1
- **OBS WebSocket address**: `ws://127.0.0.1:4455` if OBS is on this computer; otherwise OBS's address, e.g. `ws://192.168.1.20:4455`.
  Leave it empty to skip the NDI switch.
- **OBS WebSocket password**: from step 2

Settings are saved privately for this user (Windows `%APPDATA%\tog-link\config.json`, Mac/Linux `~/.tog-link/config.json`).
To change them: run it with `--setup`.

The window shows what it is doing ("Scripture: John 3:16", "Connected to OBS"). Leave it open during the service.

**Unsigned program warnings:** the files are not code-signed yet.
- Windows: "Windows protected your PC" → **More info** → **Run anyway**.
- Mac: right-click the file → **Open** → **Open**. In Terminal you may first need `chmod +x tog-link-darwin-arm64`.

**Start with the computer (optional):**
- Windows: press Win+R, type `shell:startup`, and put a shortcut to the .exe in that folder.
- Mac: System Settings → General → **Login Items** → **+** → choose the file.

## During the service (control page, FreeShow Scripture panel)
- **Follow FreeShow** on: Scripture appears on OBS by itself and goes off when FreeShow moves on.
  Off: the panel updates, and you press **Show** when you want it.
- **Show / Hide**: always works, Follow on or off.
- **◀ Prev / Next ▶**: pages through a long passage.
- **Edit / screens**: choose which screens it goes to (OBS by default; FreeShow and Stage can be switched on).
- **FreeShow NDI picture in OBS: Shown / Hidden**: switches the "FreeShow NDI" source in every OBS scene that has it.
- **OBS scene transition** (Screens window, the Transition drop-down under the OBS preview): lists OBS's scene transitions and shows the one in use. Pick one to make OBS use it (link 1.2.0 or later). Each pick is applied once, so a change made in OBS itself stays until the next pick. When OBS restarts, the link sets the last pick again. Gold Iris, Brand Bars and Light Sweep come with the latest OBS kit scene collection.

## If something is wrong
| Control page says | Do this |
|---|---|
| Link not connected | Start the link program on the FreeShow computer. Check its internet. |
| FreeShow not answering | Open FreeShow; check Settings → Connections → API is on. |
| wrong API password | Run the program with `--setup` and type FreeShow's API password again. |
| answer not understood | FreeShow's format may have changed after an update. Nothing goes on air. Tell the developer the FreeShow version. |
| OBS not answering / wrong password | Check OBS → Tools → WebSocket Server Settings, then `--setup`. |
| OBS source not found | Name the NDI source "FreeShow NDI" in OBS, or type its name in the panel. |

To stop the link at once (for example a lost laptop): control page → **Settings → FreeShow link → Disconnect the link**.
