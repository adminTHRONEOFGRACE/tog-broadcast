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
