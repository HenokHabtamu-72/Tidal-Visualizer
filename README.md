# TIDAL

**A cinematic 3D spectrum visualizer that lives in your DAW.**
Put TIDAL on your master, press play, and your song grows into a landscape: time runs along each sheet, pitch runs across it, and loudness lifts the terrain. Add other tracks as extra layers, then export a video with your mix underneath.

VST3 for Windows and macOS · Audio Unit for macOS · made for FL Studio, Ableton Live and Logic Pro, and works in any DAW that hosts VST3 or AU effects.

![A song rendered by TIDAL](docs/media/hero.gif)

## Highlights

- **It listens to your master.** Layer 01 is whatever plays through the track TIDAL sits on, drawn live as a 3D spectrum from 20 Hz to 21 kHz with two bands per semitone.
- **Up to eight layers.** Feed in other mixer tracks with TIDAL Send, the sidechain input, MIDI files or audio files, in any combination.
- **Silent while you work.** Your audio passes through untouched, with no added latency. TIDAL makes no sound of its own: sound only goes into the videos you export.
- **Follows your DAW.** The DAW's playhead, tempo and time signature drive the view. When the DAW is stopped, TIDAL has its own transport for previews.
- **Smooth video export.** Renders every frame at exact timing to MP4 (H.264 + AAC) at 1080p or 720p, 30 or 60 fps, landscape or vertical. You choose the soundtrack: the recorded master, an audio file, built-in synth voices or silence.
- **Many looks.** 22 vibes, 12 sheet shapes, 9 arrangements, 3D scenery, cinematic camera moves and presets.

## Contents

1. [Download and install](#1-download-and-install)
2. [Quick start: TIDAL on the master](#2-quick-start-tidal-on-the-master)
3. [Add more tracks with TIDAL Send](#3-add-more-tracks-with-tidal-send)
4. [MIDI and audio files](#4-midi-and-audio-files)
5. [The interface](#5-the-interface)
6. [How the landscape works](#6-how-the-landscape-works)
7. [Layer settings](#7-layer-settings)
8. [Vibes, scenery and arrangements](#8-vibes-scenery-and-arrangements)
9. [Camera](#9-camera)
10. [Export videos and images](#10-export-videos-and-images)
11. [Full screen](#11-full-screen)
12. [Presets and saved projects](#12-presets-and-saved-projects)
13. [Keyboard shortcuts](#13-keyboard-shortcuts)
14. [Troubleshooting](#14-troubleshooting)
15. [Credits](#15-credits)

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
3. **Play the song through once.** TIDAL now holds the whole song, the landscape shows all of it, and it's ready to [export](#10-export-videos-and-images). Bouncing or exporting the song from your DAW with TIDAL on the master does the same, faster than real time.

![A first pass: each layer is drawn as the song plays](docs/media/live-capture.gif)

TIDAL never changes your sound. Audio passes straight through, so you can leave it on the master while you mix.

---

## 3. Add more tracks with TIDAL Send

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
- Sends and the visualizer connect inside your DAW, so they must run in the same DAW process. FL Studio, Ableton Live and Logic Pro do this by default; see [Troubleshooting](#14-troubleshooting) if a Send doesn't appear.

---

## 4. MIDI and audio files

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

## 5. The interface

![TIDAL's interface](docs/media/interface.png)

| | Part | What it does |
|---|---|---|
| 1 | **Layers** | Shows the layers in use, each with its source and how much is recorded. Click a layer's arrow to open its settings, and its eye to hide or show it. **− / +** sets the number of sheets (1–8). The buttons load files and play a demo. |
| 2 | **Transport** | Play, stop and loop for TIDAL's own transport. Play and stop are greyed out while your DAW plays, because the DAW is in charge. |
| 3 | **DAW chip** | Shows **DAW** while TIDAL follows your DAW, with its tempo and time signature, or **Free** when TIDAL runs on its own. Click it to switch. |
| 4 | **Time and timeline** | The song position, and a density strip of every layer. Click or drag to seek while the DAW is stopped. |
| 5 | **View and speed** | **Song** shows the whole song on the sheets. **Window** scrolls a section of time past the playhead. The speed menu (0.25×–2×) applies to TIDAL's own transport. |
| 6 | **Meter** | The level of the track TIDAL sits on. A red dot means TIDAL is recording it. |
| 7 | **Buttons** | Hide the interface, full screen, keyboard shortcuts, the **Vibe** panel (palette) and the **Scene / Export** panel (sliders). |
| 8 | **Sheets** | One per layer, labelled with its number and name. Labels can be turned off in **Scene**. |

Drag to orbit the camera, right-drag to pan and scroll to zoom.

---

## 6. How the landscape works

Each layer is a sheet. **Time** runs along it, **pitch** runs across it (low to high), and **loudness** raises it. The bright line is the playhead, ripples mark the hits, and the scenery moves with the bass.

- **Live layers record as the DAW plays.** Each moment lands at its position in the song, for songs up to 30 minutes long. Playing a section again records over it, so you can fix a take by playing that part again.
- **Recordings stay.** Once a part is recorded, it's already there ahead of the playhead on the next playback. **Scene → Unplayed** sets how tall the part ahead of the playhead stands.
- **Each sheet levels itself.** Quiet tracks are lifted so they still show clear relief. Use a layer's **Relief** setting to change the balance.
- **Clearing recordings:** **Scene → Timeline → Recorded … Clear** forgets everything recorded so far.

---

## 7. Layer settings

Click the arrow next to a layer in the **Layers** panel to open its settings.

| Setting | What it does |
|---|---|
| **Source** | Where the layer's sound or notes come from ([see the table above](#3-add-more-tracks-with-tidal-send)). |
| **Name** | Click the layer's name to rename it. |
| **Colour** | Any colour, from the picker or as a hex code. |
| **Shape** and **Amount** | Flat, Curve, Wave, Saddle, Bowl, Dome, Ripple, Funnel, Twist, Crate, Tube or Blob, and how strongly the sheet takes the shape. |
| **Intensity** | Brightness and opacity. |
| **Relief** | Height of the terrain. |
| **Contours** | Density of topographic contour lines (0 turns them off). |
| **Glow** | Playhead, active notes, ripples and edge light. |
| **Motion** | Speed of the ambient surface movement. |
| **Position** | Left · right, height, near · far, turn, tilt and roll, to place the sheet anywhere in the scene. |

![Tube, Blob, Twist and Ripple shapes on a Ring arrangement in the Aurora vibe](docs/media/shapes.png)

---

## 8. Vibes, scenery and arrangements

The palette button at the bottom right opens **Vibe**: complete worlds with their own colours, lighting, sky, scenery and atmosphere. There are 22: Cavern, Classic, Obsidian, Paper Model, Summit, Exploded Axon, Meadow, Survey Plate, Moss, Faroe, Abyss, Neon Contour, Data Wire, Dune, Relief Map, Glacier, Bedrock, Marble Topo, Watershed, Ember, Aurora and Synthwave.

![Obsidian, Paper Model, Meadow, Neon Contour, Glacier and Ember](docs/media/vibes.png)

The **Scene** panel holds the rest:

- **Arrangement** places the sheets as a Stack, Side by side, Stairs, Spiral, Fan, Cascade, Ring, Petals or Tiles, and **Spacing** sets how far apart they sit.
- **Objects** are the 3D scenery that belongs to each vibe, such as floating islands, canyons, icebergs, paper cranes, jellyfish and a retro sun. Show or hide them, move each one, and set how far they turn on the beat (**Beat turns**).
- **Scene** sets terrain scale, animation, unplayed height, darkness, fog, bloom and grid density, and turns particles, sprinkles (stars, snow, embers, fireflies…) and layer labels on or off.
- **Timeline** chooses **Whole song** or **Time window** (4–60 s), turns **Follow the DAW's transport** on or off, and sets the pitch axis: **Fit each layer** or **Shared range**, which lines up notes across sheets.
- **Graphics** sets the quality: **Auto** steps down when the frame rate drops, or choose High, Medium or Low.

---

## 9. Camera

| Camera move | What it does |
|---|---|
| **Tour** | A cinematic tour of keyframed shots around the sheets and scenery, cutting on the bar lines. |
| **Orbit** | Circles the sheets at a steady pace. |
| **Zoom out** | Starts close on the sheets and pulls back to the whole scene. |
| **Your view** | Keeps the camera where you put it, with optional drift and auto orbit. |

- **Play the move live (K)** runs the camera move while you work. Drag to take over for a moment.
- **Drift** adds a slow sway, and **Auto orbit (O)** circles at your chosen **Orbit speed**.
- **Vibration** (in **Export**) sets how much the camera and objects shake with the bass. 0 keeps them perfectly still.
- **C** resets the camera.

Renders always use the camera move you pick.

---

## 10. Export videos and images

Click the sliders button at the bottom right and choose the **Export** tab.

<p align="center"><img src="docs/media/export.png" width="400" alt="The Export panel"></p>

### Render (smooth)

Draws every frame at exact timing and saves an MP4 (H.264 video, AAC audio). The result plays smoothly even on a slow computer, because a slower machine just takes longer to render. A progress card shows the time left, and you can cancel at any point. On a Mac, rendering uses the system's web engine and needs Safari 16.4 or later installed; on older systems, use **Record live**.

| Option | Choices |
|---|---|
| **Frame** | **16:9 wide** for screens and YouTube, or **9:16 vertical** for Reels, Shorts and TikTok. |
| **Camera** | Tour, Orbit, Zoom out or Your view. |
| **Soundtrack** | **Auto**: the master recording if there is one, else your soundtrack file, else the synth voices.<br>**Master**: what played through the master while your DAW played.<br>**File**: your soundtrack file, at its sync offset.<br>**Synth**: the MIDI layers played by TIDAL's synth voices.<br>**None**: a silent video. |
| **Size** | 1920×1080 or 1280×720 (1080×1920 or 720×1280 vertical). |
| **FPS** | 30 or 60. |

The video runs from 0:00 to the end of the song as TIDAL knows it: the longest recording, MIDI file or audio file. For a video of the whole song with the master as its sound, play the song through once in your DAW, or bounce it, before you render.

### Record live

Records the view in real time, including anything you do with the camera while it records. **With this track's sound** adds the audio that plays through the master while you record. If your DAW is playing, the recording follows it, so start and stop playback there. Otherwise TIDAL can play one full pass from 0:00 on its own transport. Live recording needs a fast computer; **Render** gives smoother results on any machine.

### Images

**Save PNG** saves the current view as an image.

### Where files go

Videos and images go to **Documents/TIDAL** by default. Use **Saves to → Change** to pick another folder, and **Open** to view it. When a file is saved, a message appears with **Show in folder**.

Layer labels appear in PNGs, renders and recordings, while the interface panels stay out of them.

---

## 11. Full screen

Press **F** or click the full-screen button to fill the screen TIDAL's window is on. Press **Esc** or **F** to come back. To use TIDAL as a live visual on a second screen, move its window there first, then press **F**. Your DAW keeps running behind it.

---

## 12. Presets and saved projects

- **Presets** (in **Export**) save the whole look: the vibe, scene and camera settings and every layer's style. Presets are shared by every TIDAL in every project.
- **Your DAW project remembers your setup**: each TIDAL's role, Send names and layers, layer sources, MIDI files (stored inside the project), audio file locations, all settings and the window size.
- **Recordings are not stored in the project**, because they can be very large. After you reopen a project, play the song once (or bounce it) to record it again.

---

## 13. Keyboard shortcuts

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
| **?** | Keyboard shortcuts |

The transport keys control TIDAL's own transport. While your DAW plays, use the DAW's transport instead.

---

## 14. Troubleshooting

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

**My video has no sound.**
Check **Export → Soundtrack**. **Master** needs the song to have played (or been bounced) with TIDAL on the master. **File** needs a soundtrack file. **Synth** needs MIDI layers.

**The view stutters.**
Set **Scene → Graphics** to **Auto** or a lower level, close other heavy windows, or use **Render** for videos. Renders are smooth whatever the preview does.

---

## 15. Credits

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

TIDAL is built with [JUCE](https://juce.com), [three.js](https://threejs.org), [React Three Fiber](https://github.com/pmndrs/react-three-fiber) and [Mediabunny](https://mediabunny.dev). VST is a registered trademark of Steinberg Media Technologies GmbH.

Released under the [MIT License](LICENSE).
