# Setting up OBS (once)

1. On the control page: **Settings** → **Screen links** → **Copy** next to **OBS**.
2. In OBS, in every scene that needs graphics: **Sources** → **+** → **Browser**. Name it "TOG graphics".
3. Paste the link into **URL**. Width **1920**, height **1080**. FPS: **30** (or 60 if your stream is 60 fps).
4. Leave **Custom CSS** as it is. Untick **Shutdown source when not visible**. Untick **Refresh browser when scene becomes active**.
5. Put "TOG graphics" at the **top** of the source list, above cameras and slides.
6. To use the same graphics in several scenes, add the source once, then in the other scenes use **Add Existing**.

That's all. Don't change anything in OBS during a service: everything is done from the control page.

Hardware acceleration: OBS → **Settings** → **Advanced** → **Sources** → "Enable Browser Source Hardware Acceleration" should be ticked (it is by default).

If a link stops working, someone made a new link in Settings. Copy the new one and paste it into the source's URL.
To check performance, add `&debug=1` to the end of the link: an FPS counter and the safe-area guide appear.

## YouTube video overlays (#255–256)

A YouTube link shown from the control page plays inside the "TOG graphics" source, so its sound is that source's audio.
In OBS's **Audio Mixer**, find "TOG graphics" and set its level (or tick **Control audio via OBS** in the source's
properties to route it like any other source). Videos whose owner turned off embedding will not play.

## Camera frames (#76–93, #239–241)

Camera frames are graphics with see-through windows. The cameras stay in OBS, **under** the "TOG graphics" Browser Source.

1. Add each camera to the scene as usual (Video Capture Device, NDI, etc.). Give them clear names, e.g. `Camera 1`, `Camera 2`, `Slides`, `Guest`.
2. Keep "TOG graphics" at the top of the source list.
3. **Automatic (recommended):** control page › **Settings** › **Camera frames in OBS**: type each source name exactly as in OBS, then switch **Automatic placement** on. The FreeShow link (see `FREESHOW-LINK.md`) needs the OBS WebSocket address and password. When a frame is shown, the link moves and sizes the cameras under the windows in the scene that is on air (it uses OBS's canvas size, so 1080p, 720p and 4K canvases all work) and hides the cameras the frame doesn't use. When no frame is on the OBS screen, Camera 1 goes back to full screen.
4. **By hand:** pick the frame in the Editor; **OBS position** lists X, Y, width and height for each window. In OBS: right-click the camera › **Transform** › **Edit Transform** › Position X/Y; Bounding Box Type **Scale to outer bounds**; Bounding Box Size = width × height; tick **Crop to Bounding Box** (OBS 31+). Numbers are for a 1920×1080 canvas.
5. **Fill or fit:** Settings › Camera frames › "Fill the window" crops the camera's edges to fill each window; "Fit the whole picture" shows all of it (with bars).
