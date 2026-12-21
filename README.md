# TIDAL

**A cinematic 3D spectrum visualizer that lives in your DAW.**
Put TIDAL on your master, press play, and your song grows into a landscape: time runs along each sheet, pitch runs across it, and loudness lifts the terrain. Add other tracks as extra layers, then export a video with your mix underneath.

VST3 for Windows and macOS · Audio Unit for macOS · made for FL Studio, Ableton Live and Logic Pro, and works in any DAW that hosts VST3 or AU effects.

[Install TIDAL](#1-download-and-install) · [Quick start](#2-quick-start-tidal-on-the-master) · [Build from source](BUILDING.md)

![Six genre presets on one song, cut on the bar lines: Main Stage, Mandala, Sugar Rush, Drift Phonk, Stage Lights and Riddim Furnace](docs/media/hero.gif)

## Highlights

- **It listens to your master.** Layer 01 is whatever plays through the track TIDAL sits on, drawn live as a 3D spectrum from 20 Hz to 21 kHz with two bands per semitone.
- **40 genre presets.** One click turns the scene into Berlin techno, drum & bass, phonk, lo-fi, K-pop, film score and more, each with its own world, arrangement, camera move and effects.
- **Hit by the music.** Flashes, colour splits, glitches, sparks and a camera punch fire on the hits and on the drops TIDAL finds in your song.
- **Made for Reels, TikTok and YouTube.** Renders every frame at exact timing to MP4 (H.264 + AAC) up to 4K, at 30 or 60 fps, in 16:9, 9:16, 4:5 or 1:1. Export the whole song or a 15, 30 or 60 second clip of its best part or its drop.
- **Your brand on it.** Your cover art in the scene, as a floating card, a spinning record or the centre of a ring of sound, plus a title card and your logo over the video.
- **Up to eight layers.** Feed in other mixer tracks with TIDAL Send, the sidechain input, MIDI files or audio files, in any combination.
- **Silent while you work.** Your audio passes through untouched, with no added latency. TIDAL makes no sound of its own: sound only goes into the videos you export.
- **Follows your DAW.** The DAW's playhead, tempo and time signature drive the view. When the DAW is stopped, TIDAL has its own transport for previews.
- **Many looks.** 22 vibes that each restyle the interface to match, 13 sheet shapes, 10 arrangements, 3D scenery and five camera moves.

## Contents

1. [Download and install](#1-download-and-install)
2. [Quick start: TIDAL on the master](#2-quick-start-tidal-on-the-master)
3. [Genre presets](#3-genre-presets)
4. [Add more tracks with TIDAL Send](#4-add-more-tracks-with-tidal-send)
5. [MIDI and audio files](#5-midi-and-audio-files)
6. [The interface](#6-the-interface)
7. [How the landscape works](#7-how-the-landscape-works)
8. [Layer settings](#8-layer-settings)
9. [Vibes, scenery and arrangements](#9-vibes-scenery-and-arrangements)
10. [Effects](#10-effects)
11. [Camera](#11-camera)
12. [Your artwork, title and logo](#12-your-artwork-title-and-logo)
13. [Export videos and images](#13-export-videos-and-images)
14. [Full screen](#14-full-screen)
15. [Your presets and saved projects](#15-your-presets-and-saved-projects)
16. [Keyboard shortcuts](#16-keyboard-shortcuts)
17. [Troubleshooting](#17-troubleshooting)
18. [Credits](#18-credits)

---

## 1. Download and install

The plug-ins are ready to use in the [`Plugins`](Plugins) folder. To download one, open it on GitHub and click **Download raw file** (the download arrow).

| Download | Contains | System |
|---|---|---|
| [`TIDAL-Windows-VST3.zip`](Plugins/TIDAL-Windows-VST3.zip) | `TIDAL.vst3` | Windows 10 or 11, 64-bit |
| [`TIDAL-macOS-VST3-AU.zip`](Plugins/TIDAL-macOS-VST3-AU.zip) | `TIDAL.vst3`, `TIDAL.component`, `Install TIDAL.command` | macOS 11 or later, Apple silicon or Intel |

### Windows

1. Unzip `TIDAL-Windows-VST3.zip`.
2. Copy `TIDAL.vst3` into `C:\Program Files\Common Files\VST3` (Windows asks for administrator permission).
3. Rescan plug-ins in your DAW (see [Find TIDAL in your DAW](#find-tidal-in-your-daw)).

TIDAL draws its interface with Microsoft Edge WebView2. It comes with Windows 11 and is kept up to date on Windows 10. If TIDAL's window stays blank, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (Evergreen) from Microsoft.

### macOS

1. Unzip `TIDAL-macOS-VST3-AU.zip` and open the **TIDAL** folder inside.
2. Double-click **Install TIDAL.command**. It copies `TIDAL.vst3` to `~/Library/Audio/Plug-Ins/VST3` and `TIDAL.component` to `~/Library/Audio/Plug-Ins/Components`, then clears the download quarantine so your DAW can load them.
3. Restart your DAW.

> **If macOS won't open the installer** ("unidentified developer"), open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. Or install by hand: copy the two plug-ins into the folders above, then run this in Terminal:
>
> ```bash
> xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/TIDAL.vst3 ~/Library/Audio/Plug-Ins/Components/TIDAL.component
> ```

### Find TIDAL in your DAW

| DAW | Steps |
|---|---|
| **FL Studio** | **Options → Manage plugins → Find installed plugins.** Star TIDAL to add it to your effects list. |
| **Ableton Live** | **Settings (Preferences) → Plug-Ins**: turn on **Use VST3 Plug-In System Folders** (and **Use Audio Units** on a Mac), then click **Rescan**. TIDAL is under **Plug-Ins → VST3 → Henok Habtamu**. |
| **Logic Pro** | Logic finds new Audio Units when it starts. TIDAL is under **Audio FX → Audio Units → Henok Habtamu → TIDAL**. |

---

## 2. Quick start: TIDAL on the master

1. **Insert TIDAL as an effect on your master.**
   - **FL Studio:** open the Mixer (F9), select **Master**, click an empty effect slot and choose **TIDAL**.
   - **Ableton Live:** drag TIDAL onto the **Main** track (called **Master** in Live 11 and earlier), then click the wrench icon in the device's title bar to open its window.
   - **Logic Pro:** on the **Stereo Out** channel strip, click an empty **Audio FX** slot and choose **Audio Units → Henok Habtamu → TIDAL**.
2. **Press play in your DAW.** Layer 01, **Master**, listens to everything on the master and draws it as the song plays.
3. **Play the song through once.** TIDAL now holds the whole song, the landscape shows all of it, and it's ready to [export](#13-export-videos-and-images). Bouncing or exporting the song from your DAW with TIDAL on the master does the same, faster than real time.
4. **Pick a look.** Click the palette button at the bottom right and choose a [genre preset](#3-genre-presets).

![A first pass: each layer is drawn as the song plays](docs/media/live-capture.gif)

TIDAL never changes your sound. Audio passes straight through, so you can leave it on the master while you mix.

---

## 3. Genre presets

Click the palette button at the bottom right to open **Presets**. Each of the 40 presets is a complete look made for a style of music: a vibe (which also restyles the interface), an arrangement, a camera move, effects tuned to how that genre hits, and a shape for every sheet.

![All 40 genre presets on one song, each name set in its own typeface](docs/media/presets.jpg)

- **Click a preset** to apply it. It stays highlighted until you change part of the look.
- **Filter by genre** with the buttons above the grid, or click **Surprise me** for a random preset from the genre you're viewing.
- **Press P** to step to the next preset (**Shift+P** for the previous one), even with the interface hidden or in full screen.
- **Presets change the look only.** Your layers and their sources, files, artwork, title and the number of sheets stay as they are.
- **Make it yours.** Change anything afterwards and save the result under **Your presets**.

| Genre | Presets |
|---|---|
| **Electronic** | Main Stage <sub>Big-room EDM</sub> · Warehouse <sub>Berlin techno</sub> · Deep End <sub>Deep house</sub> · Grid Lock <sub>Tech house</sub> · Euphoria <sub>Trance</sub> · Mandala <sub>Psytrance</sub> · Outrun <sub>Synthwave</sub> · Plaza <sub>Vaporwave</sub> · Overclock <sub>Hyperpop</sub> |
| **Bass music** | Riddim Furnace <sub>Dubstep</sub> · Bass Halo <sub>EDM trap</sub> · Sugar Rush <sub>Future bass</sub> · Rollers <sub>Drum & bass</sub> · Undercurrent <sub>Liquid drum & bass</sub> · Raw Kick <sub>Hardstyle</sub> |
| **Hip-hop & R&B** | Dusty Crates <sub>Boom bap</sub> · Rage <sub>Trap and rage</sub> · Concrete <sub>Drill</sub> · Drift Phonk <sub>Phonk</sub> · Lo-fi Desk <sub>Lo-fi</sub> · After Hours <sub>R&B and soul</sub> |
| **Pop** | Chart Topper <sub>Pop</sub> · Stage Lights <sub>K-pop</sub> · Bedroom Pop <sub>Indie and bedroom pop</sub> · Dance Floor <sub>Dance-pop</sub> |
| **Rock & metal** | Arena <sub>Arena rock</sub> · Inferno <sub>Metal</sub> · Xerox <sub>Punk and grunge</sub> · Wall of Sound <sub>Shoegaze and post-rock</sub> |
| **Chill** | Haze <sub>Ambient</sub> · Moss Garden <sub>Chillout and downtempo</sub> · Blue Note <sub>Jazz</sub> · Stillwater <sub>Meditation and sleep</sub> |
| **Cinematic** | Score <sub>Film score</sub> · Sonata <sub>Classical</sub> · Trailer <sub>Dark cinematic</sub> · Level Up <sub>Game music and chiptune</sub> |
| **World** | Lagos Sun <sub>Afrobeats and amapiano</sub> · Perreo <sub>Reggaeton and Latin</sub> · Choir <sub>Gospel and choir</sub> |

---

## 4. Add more tracks with TIDAL Send

The first TIDAL in a project is the **visualizer**. Every TIDAL you add after that opens as a **Send**: a small panel that streams its track's sound to the visualizer, where it drives a layer of its own.

1. Insert TIDAL on another mixer track, such as drums, bass, vocals, a bus or a return.
2. The Send takes its name from the DAW track when the DAW provides it. To rename it, type a new name under **Name in TIDAL**.
3. Choose a layer under **Show on**. That layer starts drawing the track as soon as the DAW plays.

<p align="center"><img src="docs/media/send-panel.png" width="460" alt="A TIDAL Send driving layer 02"></p>

You can also connect tracks from the visualizer. Click the arrow next to a layer in the **Layers** panel and pick its **Source**. Every Send in the project is listed there by name.

<p align="center"><img src="docs/media/layer-source.png" width="400" alt="Choosing a layer's source"></p>

| Source | What drives the layer |
|---|---|
| **This track (master)** | The track the visualizer sits on. Layer 01 uses it by default. |
| **Sidechain input** | Audio your DAW routes to the visualizer's sidechain input. |
| ***Name* (TIDAL Send)** | The track that Send sits on. |
| **MIDI file** | The notes of a `.mid` file. |
| **Audio file** | A whole audio file, analysed in one go. |
| **Empty** | Nothing; the sheet stays flat. |

- Each Send drives one layer at a time. Choosing a new layer for it frees the old one.
- To swap roles, click **Use as visualizer** on a Send, or **Export → This TIDAL → Use this TIDAL as a Send** in the visualizer.
- Sends and the visualizer connect inside your DAW, so they must run in the same DAW process. FL Studio, Ableton Live and Logic Pro do this by default; see [Troubleshooting](#17-troubleshooting) if a Send doesn't appear.

---

## 5. MIDI and audio files

![Four audio layers and two MIDI layers in the Synthwave vibe, Side by side arrangement](docs/media/audio-and-midi.png)

### MIDI files

Drop `.mid` files anywhere on TIDAL, or click the upload button at the top of the **Layers** panel. Each file fills the next free layer, up to eight. Notes become glowing ridges that rise as they play.

- MIDI layers follow your DAW's playhead, so a MIDI file exported from your project lines up with the audio.
- **Scene → Tempo** sets how files are timed: **File timing** (each file's own tempo map) or **Common BPM** (every file re-timed to one tempo).
- **Synth voice** (Piano, Pad, Pluck or Bass) and **In the synth soundtrack** set how a MIDI layer sounds in videos that use the synth soundtrack. TIDAL itself stays silent.

### Audio files on a layer

Set a layer's source to **Audio file** to analyse a file in one go. Its whole shape appears at once, without playing it. Use **Starts at** (±30 s) to line the file up with your song.

### Soundtrack file

The **Soundtrack file** slot at the bottom of the **Layers** panel holds a finished mix to lay under exported videos instead of the master recording. Fine-tune it with **Sync offset** (±5 s, or ±10 ms steps), or click **Align to first note**.

TIDAL reads WAV, AIFF, FLAC, MP3 and OGG files on both systems, plus M4A, AAC and CAF on macOS, up to 30 minutes long.

---

## 6. The interface

![TIDAL's interface](docs/media/interface.png)

| | Part | What it does |
|---|---|---|
| 1 | **Layers** | Shows the layers in use, each with its source and how much is recorded. Click a layer's arrow to open its settings, and its eye to hide or show it. **− / +** sets the number of sheets (1–8). The buttons load files and play a demo. |
| 2 | **Transport** | Play, stop and loop for TIDAL's own transport. Play and stop are greyed out while your DAW plays, because the DAW is in charge. |
| 3 | **DAW chip** | Shows **DAW** while TIDAL follows your DAW, with its tempo and time signature, or **Free** when TIDAL runs on its own. Click it to switch. |
| 4 | **Time and timeline** | The song position, and a density strip of every layer. Click or drag to seek while the DAW is stopped. |
| 5 | **View and speed** | **Song** shows the whole song on the sheets. **Window** scrolls a section of time past the playhead. The speed menu (0.25×–2×) applies to TIDAL's own transport. |
| 6 | **Meter** | The level of the track TIDAL sits on. A red dot means TIDAL is recording it. |
| 7 | **Buttons** | Hide the interface, full screen, keyboard shortcuts, the **Presets / Vibe** panel (palette) and the **Scene / Brand / Export** panel (sliders). |
| 8 | **Sheets** | One per layer, labelled with its number and name. Labels can be turned off in **Scene**. |

Drag to orbit the camera, right-drag to pan and scroll to zoom.

---

## 7. How the landscape works

Each layer is a sheet. **Time** runs along it, **pitch** runs across it (low to high), and **loudness** raises it. The bright line is the playhead, ripples mark the hits, and the scenery moves with the bass.

- **Live layers record as the DAW plays.** Each moment lands at its position in the song, for songs up to 30 minutes long. Playing a section again records over it, so you can fix a take by playing that part again.
- **Recordings stay.** Once a part is recorded, it's already there ahead of the playhead on the next playback. **Scene → Unplayed** sets how tall the part ahead of the playhead stands.
- **Each sheet levels itself.** Quiet tracks are lifted so they still show clear relief. Use a layer's **Relief** setting to change the balance.
- **Clearing recordings:** **Scene → Timeline → Recorded … Clear** forgets everything recorded so far.

---

## 8. Layer settings

Click the arrow next to a layer in the **Layers** panel to open its settings.

| Setting | What it does |
|---|---|
| **Source** | Where the layer's sound or notes come from ([see the table above](#4-add-more-tracks-with-tidal-send)). |
| **Name** | Click the layer's name to rename it. |
| **Colour** | Any colour, from the picker or as a hex code. |
| **Shape** and **Amount** | Flat, Curve, Wave, Saddle, Bowl, Dome, Ripple, Funnel, Twist, Crate, Tube, Blob or Halo, and how strongly the sheet takes the shape. A Halo is a ring: pitch runs round it and time runs outward, and **Amount** sets its size. |
| **Intensity** | Brightness and opacity. |
| **Relief** | Height of the terrain. |
| **Contours** | Density of topographic contour lines (0 turns them off). |
| **Glow** | Playhead, active notes, ripples and edge light. |
| **Motion** | Speed of the ambient surface movement. |
| **Position** | Left · right, height, near · far, turn, tilt and roll, to place the sheet anywhere in the scene. |

![Tube, Blob, Twist and Ripple shapes on a Ring arrangement in the Aurora vibe](docs/media/shapes.png)

---

## 9. Vibes, scenery and arrangements

The **Vibe** tab (palette button, bottom right) holds complete worlds with their own colours, lighting, sky, scenery and atmosphere. There are 22: Cavern, Classic, Obsidian, Paper Model, Summit, Exploded Axon, Meadow, Survey Plate, Moss, Faroe, Abyss, Neon Contour, Data Wire, Dune, Relief Map, Glacier, Bedrock, Marble Topo, Watershed, Ember, Aurora and Synthwave.

![Obsidian, Paper Model, Meadow, Neon Contour, Glacier and Ember](docs/media/vibes.png)

Each vibe also dresses the interface in one of ten styles, with its own typefaces, colours and materials: Studio, Forge, Atelier, Classical, Cartographer, Grove, Mirage, Arctic, Arcade and Terminal. The same typefaces set your title card and the layer labels.

![The settings panel in the Studio, Forge, Atelier, Arcade and Terminal styles](docs/media/skins.png)

The **Scene** panel holds the rest:

- **Arrangement** places the sheets as a Stack, Side by side, Stairs, Spiral, Fan, Cascade, Ring, Petals, Tiles or Halo, and **Spacing** sets how far apart they sit. **Halo** stands the sheets on one centre, facing you, and nests them as rings round your artwork.
- **Objects** are the 3D scenery that belongs to each vibe, such as floating islands, canyons, icebergs, paper cranes, jellyfish and a retro sun. Show or hide them, move each one, and set how far they turn on the beat (**Beat turns**).
- **Scene** sets terrain scale, animation, unplayed height, darkness, fog, bloom and grid density, and turns particles, sprinkles (stars, snow, embers, fireflies…) and layer labels on or off.
- **Effects** react to the music (see [Effects](#10-effects)).
- **Timeline** chooses **Whole song** or **Time window** (4–60 s), turns **Follow the DAW's transport** on or off, and sets the pitch axis: **Fit each layer** or **Shared range**, which lines up notes across sheets.
- **Graphics** sets the quality: **Auto** steps down when the frame rate drops, or choose High, Medium or Low.

---

## 10. Effects

**Scene → Effects** adds effects that fire with the music. Hits come from every visible layer. Drops are found in the master recording (or the first audio layer), so play the song through once to find them all.

| Effect | What it does |
|---|---|
| **Hit flash** | A flash of light on every hit: kick, snare or note. |
| **Colour split** | Red and blue pull apart on hits and drops. |
| **Drop punch** | When the song drops: a zoom punch, a camera jolt and a flash. The build before it pushes slowly in. |
| **Glitch** | Digital glitches on drops and the hardest hits. |
| **Sparks** | Sparks fly off the sheets where the hits land. |
| **Colour drift** | Colours drift round the colour wheel and jump on drops. |
| **Film grain** and **VHS lines** | Texture over the whole picture. |
| **Kaleidoscope** | Folds the view into 3, 4, 6 or 8 mirrored segments. |
| **Mirror** | Mirrors the left half onto the right (**Sides**), the top onto the bottom (**Top**), or one quarter into all four (**Four**). |

Effects follow the song's timeline, so a render shows them exactly where they happened in the preview.

---

## 11. Camera

| Camera move | What it does |
|---|---|
| **Tour** | A cinematic tour of keyframed shots around the sheets and scenery, cutting on the bar lines. |
| **Orbit** | Circles the sheets at a steady pace. |
| **Zoom out** | Starts close on the sheets and pulls back to the whole scene. |
| **Glide** | Skims low over the top sheet at the playhead, looking back along the music as it flows away. |
| **Your view** | Keeps the camera where you put it, with optional drift and auto orbit. |

- **Play the move live (K)** runs the camera move while you work. Drag to take over for a moment.
- **Drift** adds a slow sway, and **Auto orbit (O)** circles at your chosen **Orbit speed**.
- **Vibration** (in **Export**) sets how much the camera and objects shake with the bass. 0 keeps them perfectly still.
- **C** resets the camera.

Renders always use the camera move you pick.

---

## 12. Your artwork, title and logo

The **Brand** tab (sliders button, bottom right) puts your release on the video.

<p align="center"><img src="docs/media/brand.jpg" width="360" alt="A 9:16 video frame: Halo rings round the cover art, a title card and a logo"></p>

**Artwork.** Click **Choose**, or drop an image anywhere on TIDAL.
- **Show as** **Card** (a floating cover that turns to face the camera), **Vinyl** (a spinning record with your artwork as the label) or **Off**. In the **Halo** arrangement it sits in the middle of the rings. A Halo without artwork has a core of light that pulses with the bass.
- **Size** and **Bass swell** set how big it is and how much it swells with the kick.
- **Colour the layers from the artwork** picks the most striking colours from your cover for the sheets.

**Title.** Type the **Artist** and **Song**, then choose **Show**: **Intro** (it fades in, then out after about six seconds) or **Always**. **Place** puts it at the bottom, centre or top. It's set in the vibe's typefaces, and on 9:16 it stays clear of the Reels and TikTok captions.

**Logo.** Choose an image (a PNG with transparency works best), then set its **Corner**, **Size**, **Opacity** and **Bass pulse**.

TIDAL reads PNG, JPEG, WebP, GIF and BMP images. The artwork and logo are saved in your DAW project. The title and logo appear in the view, in PNGs, renders and recordings.

---

## 13. Export videos and images

Click the sliders button at the bottom right and choose the **Export** tab.

<p align="center"><img src="docs/media/export.png" width="400" alt="The Export panel"></p>

### Render (smooth)

Draws every frame at exact timing and saves an MP4 (H.264 video, AAC audio). The result plays smoothly even on a slow computer, because a slower machine just takes longer to render. A progress card shows the time left, and you can cancel at any point. On a Mac, rendering uses the system's web engine and needs Safari 16.4 or later installed; on older systems, use **Record live**.

| Option | Choices |
|---|---|
| **Frame** | **16:9** for screens and YouTube, **9:16** for Reels, Shorts and TikTok, **4:5** for the tallest feed post Instagram allows, or **1:1** square. |
| **Preview the frame here** | While **Export** is open, the view takes the video's shape. On 9:16 it marks the areas the Reels and TikTok buttons and captions cover. |
| **Camera** | Tour, Orbit, Zoom out, Glide or Your view. |
| **Soundtrack** | **Auto**: the master recording if there is one, else your soundtrack file, else the synth voices.<br>**Master**: what played through the master while your DAW played.<br>**File**: your soundtrack file, at its sync offset.<br>**Synth**: the MIDI layers played by TIDAL's synth voices.<br>**None**: a silent video. |
| **Size** | **4K**, **1080p** or **720p**: 3840×2160, 1920×1080 or 1280×720 for 16:9; 2160×3840, 1080×1920 or 720×1280 for 9:16; 2160×2700, 1080×1350 or 720×900 for 4:5; 2160×2160, 1080×1080 or 720×720 for 1:1. 4K takes about four times as long to render as 1080p. |
| **FPS** | 30 or 60. |
| **Length** | **Song**, or a **15 s**, **30 s** or **60 s** clip. For a clip, **Starts at** sets where it begins (snapping to the bar lines), **Best part** jumps to the fullest-sounding stretch of the song, and **From the drop** starts two bars before the first drop. |

A whole-song video runs from 0:00 to the end of the song as TIDAL knows it: the longest recording, MIDI file or audio file. For a video with the master as its sound, play the song through once in your DAW, or bounce it, before you render.

### Record live

Records the view in real time at 1920×1080 (or the window's own size) for 16:9, or at 1080p or 720p for the other frames, including anything you do with the camera while it records. **With this track's sound** adds the audio that plays through the master while you record. If your DAW is playing, the recording follows it, so start and stop playback there. Otherwise TIDAL can play one full pass from 0:00 on its own transport. Live recording needs a fast computer; **Render** gives smoother results on any machine.

### Images

**Save PNG** saves the current view as an image.

### Where files go

Videos and images go to **Documents/TIDAL** by default. Use **Saves to → Change** to pick another folder, and **Open** to view it. When a file is saved, a message appears with **Show in folder**.

Layer labels, the title and the logo appear in PNGs, renders and recordings, while the interface panels stay out of them.

---

## 14. Full screen

Press **F** or click the full-screen button to fill the screen TIDAL's window is on. Press **Esc** or **F** to come back. To use TIDAL as a live visual on a second screen, move its window there first, then press **F**. Your DAW keeps running behind it.

---

## 15. Your presets and saved projects

- **Your presets** (in **Presets**, under the genre presets) save the whole look: the vibe, scene, effects, branding and camera settings and every layer's style. Type a name and click **Save**; click a saved preset to load it. They are shared by every TIDAL in every project on your computer. The song's title isn't part of a preset.
- **Reset all visual settings** returns the look to TIDAL's defaults and keeps your layers, sources and title.
- **Your DAW project remembers your setup**: each TIDAL's role, Send names and layers, layer sources, MIDI files, artwork and logo (stored inside the project), audio file locations, all settings and the window size.
- **Recordings are not stored in the project**, because they can be very large. After you reopen a project, play the song once (or bounce it) to record it again.

---

## 16. Keyboard shortcuts

Press **?** inside TIDAL to see these at any time.

| Key | Action |
|---|---|
| **Space** | Play / pause (TIDAL's own transport) |
| **S** or **Home** | Stop and return to the start |
| **← / →** | Seek 5 seconds (with **Shift**: 1 second) |
| **L** | Loop on / off |
| **V** | Whole song / time window |
| **1 – 8** | Show / hide a layer |
| **H** | Hide / show the interface |
| **F** | Full screen (**Esc** leaves it) |
| **C** | Reset the camera |
| **O** | Auto orbit |
| **K** | Play the camera move live |
| **P** | Next genre preset (with **Shift**: the previous one) |
| **?** | Keyboard shortcuts |

The transport keys control TIDAL's own transport. While your DAW plays, use the DAW's transport instead.

---

## 17. Troubleshooting

**The sheets stay flat.**
TIDAL records while the DAW plays. Press play in your DAW and check that the meter (bottom right) moves. If it doesn't, the track TIDAL is on is silent at that point in the song.

**A Send doesn't show up in the visualizer.**
- The Send and the visualizer must be in the same project and run in the same process. In **FL Studio**, check that **Make bridged** is off in the plug-in's wrapper settings (it's off by default). In DAWs that can run plug-ins in separate processes, such as Bitwig Studio, keep every TIDAL in the same one.
- On a Mac, use the same format for every TIDAL in a project: all VST3 or all Audio Unit. A VST3 Send can't reach an Audio Unit visualizer, and the other way round.
- Each Send drives one layer. Choose a layer under **Show on**, or pick the Send as a layer's **Source** in the visualizer.

**The view jumps around in FL Studio.**
In Pattern mode, FL Studio's playhead loops the pattern. Switch to **Song** mode to record the whole song.

**A new TIDAL opened as a Send, but I wanted the visualizer** (or the other way round).
Click **Use as visualizer** in the Send panel, or **Export → This TIDAL → Use this TIDAL as a Send** in the visualizer.

**The TIDAL window is blank (Windows).**
Install the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), then reopen the plug-in window.

**Logic Pro doesn't list TIDAL.**
Run **Install TIDAL.command** again, which also refreshes the Audio Unit cache, then restart Logic. If TIDAL is still missing, open **Logic Pro → Settings → Plug-in Manager**, select TIDAL and click **Reset & Rescan Selection**.

**"TIDAL can't be opened" on macOS.**
The download is still quarantined. Run the installer, or the `xattr` command from [macOS installation](#macos).

**Drop punch never fires.**
Drops are found in the master recording, or in the first audio layer when there's no master. Play the song through once (or bounce it) with TIDAL on the master. A song needs a clear rise in loudness and bass to count as a drop; every hit still fires the other effects.

**My video has no sound.**
Check **Export → Soundtrack**. **Master** needs the song to have played (or been bounced) with TIDAL on the master. **File** needs a soundtrack file. **Synth** needs MIDI layers.

**The view stutters.**
Set **Scene → Graphics** to **Auto** or a lower level, close other heavy windows, or use **Render** for videos. Renders are smooth whatever the preview does.

---

## 18. Credits

The scenery includes 3D models from [BlendSwap](https://blendswap.com):

| Model | Author | Licence |
|---|---|---|
| [Gorge Valley Terrain](https://blendswap.com/blend/7838) | MacroManJr | CC0 |
| [Meteor Crater, Arizona](https://blendswap.com/blend/18628) | unixseb | CC-BY |
| [Low poly desert canyon](https://blendswap.com/blend/19120) | artturi | CC0 |
| [Rock Formation - Left Mitten - Monument Valley in Arizona](https://blendswap.com/blend/18427) | JonasDichelle | CC-BY |
| [Low Poly Tree Floating Island](https://blendswap.com/blend/18385) | utsavsharma | CC0 |
| [Flying island](https://blendswap.com/blend/23253) | StephanTitanyan | CC0 |
| [Low poly tiny planet](https://blendswap.com/blend/12191) | kavabanga | CC-BY |

The interface is set in Unbounded, Instrument Sans, Martian Mono, Big Shoulders Display, Archivo, Bricolage Grotesque, IBM Plex Mono, Cinzel, Jost, Newsreader, Fraunces, Syne, Tilt Neon and Silkscreen, all under the SIL Open Font License (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

TIDAL is built with [JUCE](https://juce.com), [three.js](https://threejs.org), [React Three Fiber](https://github.com/pmndrs/react-three-fiber) and [Mediabunny](https://mediabunny.dev). VST is a registered trademark of Steinberg Media Technologies GmbH.

Released under the [MIT License](LICENSE).
