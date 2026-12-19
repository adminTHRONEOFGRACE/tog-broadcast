// The Broadcast OS guide, for every member of the Media team. Each section is tagged with who it is for.
// Shown in the Guide app on /control, and turned into docs/BROADCAST-GUIDE.md and the PDF by scripts/guide.ts.

export type Tag = 'everyone' | 'operator' | 'worship' | 'timer' | 'freeshow' | 'head' | 'setup' | 'help';

export const TAGS: Record<Tag, { label: string; who: string }> = {
  everyone: { label: 'Everyone', who: 'Every member of the Media team' },
  operator: { label: 'Operator', who: 'Whoever runs the graphics during a service' },
  worship: { label: 'Worship & Scripture', who: 'Lyrics and Bible verses' },
  timer: { label: 'Speaker timer', who: 'Whoever keeps time for the preacher' },
  freeshow: { label: 'FreeShow link', who: 'Scripture from FreeShow, and FreeShow’s NDI picture' },
  head: { label: 'Head of Media', who: 'The head of Media and admins' },
  setup: { label: 'Setup (once)', who: 'Setting up OBS, FreeShow and the church computers' },
  help: { label: 'When something goes wrong', who: 'Quick fixes' },
};

export interface Section {
  id: string;
  title: string;
  tags: Tag[];
  /** paragraphs; a line starting with "- " is a bullet, "1. " a numbered step, "| " a table row ("|" between cells) */
  body: string[];
}

export const GUIDE: Section[] = [
  {
    id: 'what', title: 'What Broadcast OS is', tags: ['everyone'],
    body: [
      'Broadcast OS is where the Media team runs the graphics for our services: song lyrics, Bible verses, names of ministers, announcements, countdowns, the LIVE badge, the speaker timer and more.',
      'The same graphics go to three screens, and you choose which ones for each graphic:',
      '- OBS: the live stream (YouTube, Facebook).',
      '- FreeShow: the projector in the church.',
      '- Stage: the screen facing the pulpit (the preacher’s clock, notes).',
      'You never touch OBS or FreeShow during a service. Everything is done here, from a laptop or a tablet, and every screen updates in under half a second.',
    ],
  },
  {
    id: 'signin', title: 'Signing in, and who can use it', tags: ['everyone'],
    body: [
      'Open the Studio on the Workers Portal and tap Broadcast overlays (in the Media apps menu, or the Broadcast tab on the Media team page). Or go straight to broadcast.rccgthroneofgracehessleuk.org/control.',
      '1. Type your email address and press Send me a code.',
      '2. Copy the code from your email into the page.',
      'Every active member of the Media department on the Workers Portal can sign in, plus portal admins and Studio administrators. If it says “broadcast graphics are for the Media team”, ask the head of Media to add you to the Media department.',
      'Several people can be signed in at once: their initials show at the top right. Changes from anyone show for everyone straight away.',
    ],
  },
  {
    id: 'screen', title: 'Finding your way around', tags: ['everyone'],
    body: [
      'Broadcast OS looks like the inside of a computer:',
      '- The menu bar (top): ON AIR light, connection, number of screens connected, the UK time, who else is signed in, Search, Guide and Settings.',
      '- Windows: Screens (live previews), Rundown, Templates, Editor, Speaker timer and FreeShow Scripture. Each window has three dots: red closes it, yellow folds it, green makes it fill the screen (press again to go back).',
      '- On a laptop or desktop, drag a window by its title bar to move it, and drag its bottom-right corner to resize it. Each window remembers its place on this device. Double-click the title bar (or ↺) to put one back; Reset layout (top bar) puts them all back.',
      '- The dock (bottom): one button per window. Tap a button to bring its window back or jump to it. CLEAR ALL is the red button at the end.',
      '- Search (Ctrl K, or ⌘K on a Mac): type anything, such as a template name, an item, “clear”, “timer” or “guide”, and press Enter.',
      'On a phone or small tablet the windows sit one under another; scroll to move between them.',
      'Calm mode (the sparkle button in the menu bar) turns off the moving background and effects. Use it on an older laptop or tablet. Graphics on the screens are not affected.',
    ],
  },
  {
    id: 'status', title: 'Reading the status lights', tags: ['everyone', 'operator'],
    body: [
      '| Light | Means',
      '| ON AIR (red) | Something is showing on the OBS stream right now',
      '| Online (green) | Connected; your buttons work',
      '| Connecting / Offline (amber or red) | Trying to reconnect. Buttons wait until it is back. The screens keep their last picture: they never go blank because of the internet',
      '| N screens connected | How many OBS, FreeShow and Stage pages are open. Check it before the service',
      'Each screen in the Screens window shows its own count. A glowing moving border means that screen has a graphic on it now.',
    ],
  },
  {
    id: 'add', title: 'Adding a graphic', tags: ['operator'],
    body: [
      '1. In Templates, find the graphic: scroll the groups, or type its name or number in the search box (for example “pastor”, “lyrics” or “116”).',
      '2. Tap it. It is added to the Rundown and opens in the Editor.',
      '3. Fill in the boxes (name, title, verse, and so on).',
      '4. Check it in the Preview under the buttons: it shows your changes, saved or not, on a private copy of the screen (pick OBS, FreeShow or Stage; tick “With what is on screen now” to see it over the live graphics).',
      '5. Press Save changes.',
      'Nothing goes on air until you press SHOW. You can prepare all of a service’s graphics before it starts.',
    ],
  },
  {
    id: 'show', title: 'Showing and hiding', tags: ['operator'],
    body: [
      '- SHOW (green): puts the graphic on the screens that are switched on for it.',
      '- Hide (red): takes it off.',
      '- The three switches OBS, FreeShow and Stage choose where it appears. Each graphic has its own switches. Switching one off while it is showing takes it off that screen only.',
      'Only one graphic of the same kind shows at a time: showing a new name strap takes the old one off by itself. Small badges (LIVE, timers) can stack up to three in a corner.',
      'Update on air as I type: when this box is ticked, changes go on air letter by letter. Leave it off unless you need it; normally you type, then press Save changes.',
    ],
  },
  {
    id: 'move', title: 'Moving and resizing a graphic', tags: ['operator'],
    body: [
      'Any graphic can be moved to another place on the screen, or made bigger or smaller, if the usual place covers something (for example FreeShow\'s own Scripture bar).',
      '1. Open the graphic in the Editor and press SHOW, so you can see it.',
      '2. Under the SHOW and Hide buttons, find the Move and resize on screen bar. If it is folded, press Show (▾) on it.',
      '3. Choose the screen: OBS, FreeShow or Stage. Tick Same on every screen to move it on all three together.',
      '- Graphic (top of the bar): pick any graphic on that screen to move or resize it, not only the one in the editor. Back to the editor’s graphic returns to it.',
      '- In front / behind (bottom of the bar, when two or more graphics are on that screen): the list runs front to back. ⤒ brings one to the front, ↑ forward, ↓ backward, ⤓ to the back. Tap a name to move that one. Usual order puts them back. Graphics you show afterwards keep your order: each goes in where its kind normally sits (a background at the back, a sting in front) without moving the others. An emergency notice always stays in front.',
      '4. Drag the picture: the graphic follows your finger or mouse on the real screen straight away.',
      '- The arrows move it 10 pixels at a time. On a laptop, click the picture, then use the arrow keys (hold Shift for 50).',
      '- Size makes it smaller or bigger, from 30% to 250%. It grows from its own middle.',
      '- Reset puts it back where the design puts it.',
      '- When you have finished, press Hide (▴) on the Move and resize bar to fold it away, and Show (▾) to open it again. It stays the way you leave it.',
      'The new place is kept with that graphic in the Rundown, so it comes back in the same place next time you show it. Each graphic remembers its own place.',
    ],
  },
  {
    id: 'split', title: 'Split editor: different graphics on OBS and FreeShow', tags: ['operator'],
    body: [
      'Every graphic has a Send to switch: OBS (the live stream only), Both (stream and projector), FreeShow (the projector only), Stage (the screen facing the pulpit only) or All (all three screens). One tap moves it; if it is already on screen it moves straight away and replaces whatever was in its place on the new screen. For other mixes, such as OBS and Stage together, use the OBS / FreeShow / Stage buttons underneath.',
      'To work on two graphics at once, tap Split editor at the top of the Editor. It opens two editors, A and B. The one with the gold edge is active: whatever you pick in Templates or the Rundown opens there. Tap the other one to make it active. In the Rundown, the graphics open in A and B carry an A or B badge.',
      '- Show A + B: both go on air together. Hide A + B: both come off.',
      '- A › OBS · B › FreeShow: one tap sends A to the stream only and B to the projector only (for example lyrics on the projector, a name strap on the stream).',
      '- Swap screens: A goes where B was and B where A was, on air straight away if they are showing.',
      'Each editor has its own Save and its own Update on air as I type. Move and resize is in the single editor (turn Split editor off). Split editor stays on or off on this device.',
    ],
  },
  {
    id: 'rundown', title: 'The Rundown', tags: ['operator'],
    body: [
      'The Rundown window (top right) has two tabs: Rundown and Shown before. Templates has its own window on the left.',
      'The Rundown lists every graphic prepared for the service, in order. A red row is on screen now.',
      '- Tap a row to open it in the Editor.',
      '- Show / Hide on the row works without opening it.',
      '- ✕ deletes it from the list (it asks first).',
      '- On a laptop, keys 1 to 9 pick the first nine rows.',
      '- Shown before lists every graphic that has been on screen (newest first), with its words, screens and place, even after it was deleted from the Rundown. Use again opens it in the Editor with its last words, so you can change it and check the Preview before pressing SHOW; Show now puts it back and shows it straight away. The list is kept on this device; ✕ removes one, Clear list removes all.',
    ],
  },
  {
    id: 'lyrics', title: 'Song lyrics', tags: ['worship', 'operator'],
    body: [
      '1. Add Worship Lyrics – Lower Third (#1).',
      '2. Type the song title, and paste the lyrics with one line per line. Blank lines are ignored.',
      '3. Choose how many lines show at once (1 or 2). Save.',
      '4. Press SHOW for the first lines, then Next ▶ (or the → key, or Space) for the following lines. ◀ Prev goes back.',
      'Do not paste lyrics we have no licence for. Add the Copyright Information bar (#108) under songs that need it: it shows the church’s CCLI licence number from Settings.',
    ],
  },
  {
    id: 'scripture', title: 'Bible verses', tags: ['worship', 'operator'],
    body: [
      '- Bible Verse – Lower Third (#16): a short verse along the bottom.',
      '- Bible Verse – Full Screen (#17): a longer passage filling the screen.',
      'Type the reference (for example John 3:16), the translation, and paste the text. Long passages are split into pages by themselves: Next ▶ shows the next page.',
      'If the verse is already on FreeShow, you don’t need to type it: see “Scripture from FreeShow”.',
    ],
  },
  {
    id: 'frames', title: 'Camera frames (split screen, picture-in-picture and more)', tags: ['operator', 'setup'],
    body: [
      'Camera frames are in Templates under 6. Camera overlays. A frame is a branded panel with see-through windows; the cameras themselves come from OBS, sitting under the windows. Frames go to OBS (the stream) by default.',
      '| Frame | What it shows',
      '| #76 Full Camera Frame | One camera in a gold frame, with the church logo',
      '| #80 Picture-in-Picture | Full camera plus a small window in a corner (size and corner adjustable)',
      '| #81 Dual Camera · #83 Split Screen | Two windows side by side; Split Screen has an adjustable width',
      '| #82 Triple Camera · #239 Quad Multi-Camera | One big and two small windows, or a 2 × 2 grid',
      '| #86 Camera + Scripture · #87 Camera + Lyrics | Camera with a Bible verse panel (Prev/Next pages) or a lyrics band (Prev/Next lines)',
      '| #88 Camera + Presentation · #90 Guest Video Call | Big window for slides or a video-call guest, small window for the church camera',
      '| #89 Interview / Testimony | Two windows with name straps',
      '| #84 Vertical Camera | A 9:16 window for phone footage',
      '| #91 Live Camera Border · #92 Corners | An animated border, or just gold corner marks, over the full camera',
      '| #240 Camera + Announcement · #241 Camera + Countdown | Camera with an announcement or a countdown panel',
      '| #93 Multi-Camera ID | Only the window labels (CAM 1, CAM 2…), for any grid',
      'Every frame has two looks (Look: Bold 3D or Flat), an outer margin and a gap you can change, labels for each window, and Move and resize like any graphic.',
      'Getting the cameras under the windows. Automatic: in Settings › Camera frames in OBS, type the name of each OBS camera source and switch Automatic placement on. When a frame is shown, the FreeShow link moves and sizes those cameras in the scene that is on air, hides the cameras the frame doesn’t use, and puts Camera 1 back to full screen when the frame is hidden. By hand: the Editor shows OBS position for each window (X, Y, width, height); in OBS right-click the camera › Transform › Edit Transform, set Position, set Bounding Box Type to Scale to outer bounds and the Bounding Box Size to the width and height.',
      'Window N camera chooses which source goes in each window (Camera 1–4, Slides, Guest, or Nothing).',
    ],
  },
  {
    id: 'clear', title: 'Clearing screens (and emergencies)', tags: ['everyone', 'operator'],
    body: [
      '- Under each preview is a list of everything on that screen now. ✕ next to a graphic takes just that one off that screen; it stays on any other screen it is on.',
      '- Clear OBS / Clear FreeShow / Clear Stage (under each preview): take everything off that one screen.',
      '- Clear all (top right of the Screens window): asks first, then takes everything off every screen.',
      '- CLEAR ALL (red, at the end of the dock): takes everything off every screen at once.',
      'If anything wrong appears on the stream, press CLEAR ALL first and ask questions afterwards. It is always safe.',
    ],
  },
  {
    id: 'timer', title: 'The speaker timer', tags: ['timer', 'operator'],
    body: [
      'There is one timer for the preacher; every timer graphic shows it.',
      '1. In Speaker timer, type the minutes allowed and press Set.',
      '2. Add a timer graphic, for example Preacher Countdown Timer (#218), and press SHOW. Timers show on Stage only, unless you switch OBS or FreeShow on.',
      '3. Press Start when the preacher starts. Pause, +1 min, −1 min and Reset do what they say.',
      'Warnings appear by themselves on the Stage screen if their graphics are showing: 5 minutes (#223, amber), 2 minutes (#224), 1 minute (#225, red). After zero, the grace period (#227, 2 minutes by default) counts down, then Overtime (#226) counts up in red.',
      'Silent (no flashing) keeps the colours but stops the flashing, for quiet moments such as an altar call.',
      'Sermon Time Limit Timer (#220) counts to a clock time instead, for example “finish by 12:40”.',
    ],
  },
  {
    id: 'freeshow', title: 'Scripture from FreeShow', tags: ['freeshow', 'worship', 'operator'],
    body: [
      'When FreeShow shows a Bible passage, the FreeShow link copies it into our Scripture lower third on OBS. This needs the FreeShow link program running on the FreeShow computer (see Setup).',
      '- The light at the top of the FreeShow Scripture window must say Link connected · FreeShow reading.',
      '- Follow FreeShow on: the Scripture shows on the stream by itself whenever FreeShow shows one, and goes off when FreeShow moves on.',
      '- Follow FreeShow off: the window still updates, and you press Show when you want it.',
      '- ◀ Prev / Next ▶ page through a long passage. Edit / screens lets you send it to FreeShow or Stage as well.',
      'FreeShow NDI picture in OBS: Shown / Hidden switches FreeShow’s own picture in OBS on or off, if the church set that up.',
      'OBS scene transition: in the Screens window, under the OBS preview, the Transition drop-down picks which stinger OBS plays when it changes scene: TOG Stinger – Brand Wipe, Gold Iris, Brand Bars, Light Sweep, or OBS’s own Fade / Cut. The FreeShow link program sets it in OBS (version 1.2.0 or later). The three new stingers come with the latest OBS kit scene collection.',
      'It is built to be safe: if FreeShow can’t be read or its answer isn’t understood, nothing goes on air and the window says why.',
    ],
  },
  {
    id: 'youtube', title: 'YouTube videos on OBS and FreeShow', tags: ['operator'],
    body: [
      'Templates › 19. YouTube video overlays: YouTube Video – Full Screen (#255) and YouTube Video – Picture in Picture (#256).',
      '- Paste the YouTube link (watch, youtu.be, Shorts or Live). Optional: Start at (for example 1:30), Sound on or muted, Repeat when it ends.',
      '- Picture in Picture: choose the corner, the size and the gold frame. It sits above the announcement scrolls.',
      '- Press Show: the video starts on every screen switched on for it. Press Hide to stop it.',
      'Sound comes through OBS (the TOG graphics source’s audio) and FreeShow. The pictures on the control page are always muted.',
      'If the screen stays black or says “Video unavailable”, the video’s owner doesn’t allow embedding: use another upload or download it into FreeShow.',
    ],
  },
  {
    id: 'keys', title: 'Keyboard shortcuts (laptop)', tags: ['operator'],
    body: [
      '| Key | Does',
      '| Space | Show the open graphic; if it is already showing, Next',
      '| → / ← | Next / Previous (lyric lines, Bible pages)',
      '| Esc | Hide the open graphic (or close Search)',
      '| 1 – 9 | Open that row of the Rundown',
      '| Ctrl K / ⌘K | Search everything',
      'Shortcuts don’t act while you are typing in a box.',
    ],
  },
  {
    id: 'sunday', title: 'Sunday checklist', tags: ['operator', 'everyone'],
    body: [
      '1. 45 minutes before: open Broadcast OS and check it says Online.',
      '2. Check the screen counts: OBS 1, FreeShow 1, and Stage 1 if it is used. Open OBS and FreeShow if not.',
      '3. Prepare the Rundown: preacher’s name, sermon title, announcements, lyrics, countdown.',
      '4. Set the speaker timer to the preacher’s time.',
      '5. If Scripture comes from FreeShow: check “Link connected · FreeShow reading”.',
      '6. Show the Service Countdown (#109) and the LIVE badge (#94) when the stream starts.',
      '7. After the service: CLEAR ALL.',
    ],
  },
  {
    id: 'safe', title: 'Good practice and safety', tags: ['everyone'],
    body: [
      '- Never show a street address or postcode. The location on screen is “Hessle, United Kingdom”.',
      '- Children: no photos, and a child’s name only with the parents’ consent ticked.',
      '- Check spelling of names before you press SHOW: the stream is recorded.',
      '- Screen links (Settings) are private. Don’t post them in group chats.',
      '- Sign out on shared computers (close the browser).',
    ],
  },
  {
    id: 'links', title: 'Screen links for OBS, FreeShow and Stage', tags: ['head', 'setup'],
    body: [
      'Settings → Screen links has one private link per screen. Paste each one once into OBS or FreeShow; it never needs changing during a service.',
      'A link only shows graphics; it can’t change anything. If one leaks, press New link next to it: the old link stops working straight away, and that screen needs the new one.',
    ],
  },
  {
    id: 'settings', title: 'Church details, CCLI and screens', tags: ['head'],
    body: [
      'Settings → Church details: church name, location shown on screen (town and country only), CCLI licence number (shown on the Copyright Information bar), website.',
      'Settings → Screens, for each of OBS, FreeShow and Stage:',
      '- Switched on: turn a screen off completely.',
      '- Background: See-through (over video or slides), or Solid branded background (if FreeShow can’t show see-through pages).',
      '- Colours: Throne of Grace, Royal, Pure Light (for daytime projection) or Sober (used for memorials).',
      '- Safe margin: keeps text away from the edges of projectors.',
      '- Reduce motion: gentler animations.',
      'Settings → Activity shows who showed what, and when.',
    ],
  },
  {
    id: 'access', title: 'Giving someone access', tags: ['head'],
    body: [
      'Add them to the Media department on the Workers Portal (any level). They can then sign in to Broadcast OS and see it in their Media apps menu. Removing them from Media removes their access.',
    ],
  },
  {
    id: 'setup-obs', title: 'Setting up OBS', tags: ['setup'],
    body: [
      '1. In Broadcast OS: Settings → Screen links → Copy next to OBS.',
      '2. In OBS: Sources → + → Browser. Paste the link. Width 1920, height 1080, FPS 30 (or 60).',
      '3. Untick “Shutdown source when not visible” and “Refresh browser when scene becomes active”.',
      '4. Put this source at the top of the list in every scene that needs graphics (use Add Existing in the other scenes).',
    ],
  },
  {
    id: 'setup-freeshow', title: 'Setting up FreeShow', tags: ['setup'],
    body: [
      '1. In Broadcast OS: Settings → Screen links → Copy next to FreeShow.',
      '2. In FreeShow: create an Overlay, add a Website item filling the whole 1920×1080, paste the link, and turn the overlay on for the outputs that need it.',
      '3. Test: show a slide, then show a name strap with only FreeShow switched on. If the slide is hidden behind a colour, set Settings → Screens → FreeShow → Background → Solid branded background.',
    ],
  },
  {
    id: 'setup-link', title: 'Setting up the FreeShow link', tags: ['setup', 'freeshow', 'head'],
    body: [
      '1. FreeShow → Settings → Connections → API: on, with a password.',
      '2. OBS → Tools → WebSocket Server Settings: enabled, with a password (only needed for the NDI switch).',
      '3. Broadcast OS → Settings → FreeShow link → Make a token. Copy it (it is shown once).',
      '4. On the FreeShow computer, download the FreeShow link program for that computer from the tog-broadcast Releases page, run it and answer its questions.',
      'Full details: docs/FREESHOW-LINK.md in the tog-broadcast repository.',
    ],
  },
  {
    id: 'trouble', title: 'When something goes wrong', tags: ['help', 'everyone'],
    body: [
      '| You see | Do this',
      '| Offline – retrying | Check the Wi-Fi. The screens keep their last picture meanwhile',
      '| OBS 0 connected | In OBS, right-click the browser source → Refresh. Check its link in Settings → Screen links',
      '| A graphic is wrong on air | CLEAR ALL, fix it, then SHOW again',
      '| FreeShow link not connected | Start the FreeShow link program on the FreeShow computer',
      '| FreeShow answer not understood | Nothing from FreeShow will go on air. Type the verse with #16 instead, and tell the head of Media',
      '| “broadcast graphics are for the Media team” | Ask the head of Media to add you to the Media department',
      '| Everything is slow on an old laptop | Switch on Calm mode in the menu bar',
    ],
  },
];
