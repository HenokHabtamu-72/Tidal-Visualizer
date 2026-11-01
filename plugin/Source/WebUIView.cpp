#include "WebUIView.h"
#include <juce_cryptography/juce_cryptography.h>
#include "GlobalSettings.h"
#include "TidalUIData.h"

namespace tidal
{

namespace
{
    juce::String platformName()
    {
       #if JUCE_WINDOWS
        return "windows";
       #elif JUCE_MAC
        return "mac";
       #else
        return "linux";
       #endif
    }

    juce::var object (std::initializer_list<std::pair<const char*, juce::var>> properties)
    {
        auto* o = new juce::DynamicObject();
        for (const auto& [name, value] : properties)
            o->setProperty (name, value);
        return juce::var (o);
    }

    juce::var floatArray (const float* data, size_t count)
    {
        juce::Array<juce::var> a;
        a.ensureStorageAllocated ((int) count);
        for (size_t i = 0; i < count; ++i)
            a.add (std::round (data[i] * 10000.0f) / 10000.0f);
        return a;
    }

    juce::var errorResult (const juce::String& message)
    {
        return object ({ { "ok", false }, { "error", message } });
    }

    std::vector<std::byte> toBytes (const void* data, size_t size)
    {
        std::vector<std::byte> v (size);
        if (size > 0)
            std::memcpy (v.data(), data, size);
        return v;
    }

    /** "TDL1" | u32 json length | json | padding to 4 bytes | blob */
    std::vector<std::byte> makePacket (const juce::var& json, const void* blob, size_t blobSize)
    {
        const auto text = juce::JSON::toString (json, true);
        const auto utf8 = text.toUTF8();
        const auto jsonSize = (juce::uint32) std::strlen (utf8.getAddress());
        juce::MemoryOutputStream out (16 + jsonSize + blobSize);
        out.write ("TDL1", 4);
        out.writeInt ((int) jsonSize);
        out.write (utf8.getAddress(), jsonSize);
        while (out.getPosition() % 4 != 0)
            out.writeByte (' ');
        if (blobSize > 0)
            out.write (blob, blobSize);
        return toBytes (out.getData(), out.getDataSize());
    }

    juce::String toBase64 (const void* data, size_t size)
    {
        return juce::Base64::toBase64 (data, size);
    }

    bool fromBase64 (const juce::String& text, juce::MemoryBlock& out)
    {
        juce::MemoryOutputStream stream (out, false);
        return juce::Base64::convertFromBase64 (stream, text);
    }

    juce::var meterVar (const SourceHandle& s)
    {
        juce::Array<juce::var> a { s.getRms (0), s.getRms (1), s.getPeak (0), s.getPeak (1) };
        return a;
    }
}

//==============================================================================
WebUIView::WebUIView (TidalProcessor& p, int view, std::function<void (bool)> fullscreenCallback)
    : processor (p), viewId (view), onFullscreen (std::move (fullscreenCallback))
{
    setOpaque (true);
    const auto options = makeOptions();

    if (juce::WebBrowserComponent::areOptionsSupported (options))
    {
        browser = std::make_unique<juce::WebBrowserComponent> (options);
        addAndMakeVisible (*browser);
        browser->goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
    }
    else
    {
       #if JUCE_WINDOWS
        unavailableMessage = "TIDAL needs the Microsoft Edge WebView2 Runtime, which comes with Windows 11 and up-to-date "
                             "Windows 10. Install it from go.microsoft.com/fwlink/p/?LinkId=2124703, then reopen this window.";
       #elif JUCE_LINUX
        unavailableMessage = "TIDAL needs WebKitGTK (libwebkit2gtk-4.1). Install it with your package manager, then reopen this window.";
       #else
        unavailableMessage = "TIDAL could not start its web view.";
       #endif
        GlobalSettings::log ("Web view unavailable");
    }
}

WebUIView::~WebUIView()
{
    alive.reset();
    browser.reset();

    for (auto& [id, e] : exports)
    {
        e.stream.reset();
        e.file.deleteFile();
    }

    for (auto& [id, u] : uploads)
    {
        u.stream.reset();
        u.file.deleteFile();
    }
}

void WebUIView::resized()
{
    if (browser != nullptr)
        browser->setBounds (getLocalBounds());
}

void WebUIView::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colours::black);

    if (unavailableMessage.isNotEmpty())
    {
        g.setColour (juce::Colours::white);
        g.setFont (juce::FontOptions (16.0f));
        g.drawFittedText (unavailableMessage, getLocalBounds().reduced (40), juce::Justification::centred, 6);
    }
}

juce::File WebUIView::getExportFolder()
{
    return GlobalSettings::getExportFolder();
}

std::function<void (const juce::var&)> WebUIView::deferredCompletion (Completion completion)
{
    std::weak_ptr<bool> weak = alive;
    auto shared = std::make_shared<Completion> (std::move (completion));

    return [weak, shared] (const juce::var& result)
    {
        juce::MessageManager::callAsync ([weak, shared, result]
        {
            if (! weak.expired() && *shared != nullptr)
                (*shared) (result);
        });
    };
}

//==============================================================================
juce::WebBrowserComponent::Options WebUIView::makeOptions()
{
    using Options = juce::WebBrowserComponent::Options;
    const auto selfTestPath = juce::SystemStats::getEnvironmentVariable ("TIDAL_SELFTEST", {});

    auto options = Options{}
       #if JUCE_WINDOWS
        .withBackend (Options::Backend::webview2)   // macOS and Linux only accept their default (WebKit)
       #endif
        .withWinWebView2Options (Options::WinWebView2{}
                                     .withUserDataFolder (TidalProcessor::getAppDataFolder().getChildFile ("WebView2"))
                                     .withBackgroundColour (juce::Colours::black)
                                     .withStatusBarDisabled()
                                     .withBuiltInErrorPageDisabled())
        .withNativeIntegrationEnabled()
        .withKeepPageLoadedWhenBrowserIsHidden()
        .withResourceProvider ([this] (const juce::String& url) { return getResource (url); })
        .withInitialisationData ("tidal", object ({ { "view", viewId },
                                                    { "platform", platformName() },
                                                    { "selftest", selfTestPath.isNotEmpty() && viewId == 1 } }));

    const auto bind = [this] (auto method)
    {
        return [this, method] (const Args& args, Completion completion) { (this->*method) (args, std::move (completion)); };
    };

    const auto simple = [] (std::function<juce::var (const Args&)> fn)
    {
        return [fn] (const Args& args, Completion completion) { completion (fn (args)); };
    };

    return options
        .withNativeFunction ("tidal_init", bind (&WebUIView::nInit))
        .withNativeFunction ("tidal_pickFiles", bind (&WebUIView::nPickFiles))
        .withNativeFunction ("tidal_loadAudio", bind (&WebUIView::nLoadAudio))
        .withNativeFunction ("tidal_upload", bind (&WebUIView::nUpload))
        .withNativeFunction ("tidal_export", bind (&WebUIView::nExport))
        .withNativeFunction ("tidal_saveFile", bind (&WebUIView::nSaveFile))
        .withNativeFunction ("tidal_folder", bind (&WebUIView::nFolder))
        .withNativeFunction ("tidal_liveRecord", bind (&WebUIView::nLiveRecord))
        .withNativeFunction ("tidal_resource", bind (&WebUIView::nResource))
        .withNativeFunction ("tidal_selfTest", bind (&WebUIView::nSelfTest))
        .withNativeFunction ("tidal_setUiState", simple ([this] (const Args& a)
        {
            processor.setUiState (a[0].toString(), viewId);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_getUiState", simple ([this] (const Args&)
        {
            return object ({ { "ui", processor.getUiState() }, { "version", (int) processor.getUiStateVersion() } });
        }))
        .withNativeFunction ("tidal_savePrefs", simple ([] (const Args& a)
        {
            GlobalSettings::writeText ("prefs.json", a[0].toString());
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_savePresets", simple ([] (const Args& a)
        {
            GlobalSettings::writeText ("presets.json", a[0].toString());
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_getSources", simple ([this] (const Args&)
        {
            return object ({ { "sources", sourcesVar() },
                             { "sourcesVersion", (int) processor.getSourcesVersion() },
                             { "sends", sendsVar() },
                             { "registryVersion", (int) processor.getHub().getRegistryVersion() } });
        }))
        .withNativeFunction ("tidal_setSource", simple ([this] (const Args& a)
        {
            processor.setSource ((int) a[0], { a[1].toString(), a[2].toString(), a[3].toString() });
            return sourcesVar();
        }))
        .withNativeFunction ("tidal_setMidi", simple ([this] (const Args& a)
        {
            juce::MemoryBlock data;
            if (! fromBase64 (a[2].toString(), data) || data.getSize() == 0 || data.getSize() > 32 * 1024 * 1024)
                return juce::var (false);
            processor.setMidi ((int) a[0], a[1].toString(), data);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_clearMidi", simple ([this] (const Args& a)
        {
            processor.clearMidi ((int) a[0]);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_setImage", simple ([this] (const Args& a)
        {
            juce::MemoryBlock data;
            if (! fromBase64 (a[3].toString(), data) || data.getSize() == 0 || data.getSize() > TidalProcessor::kMaxImageBytes)
                return juce::var (false);
            processor.setImage ((int) a[0], a[1].toString(), a[2].toString(), data);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_clearImage", simple ([this] (const Args& a)
        {
            processor.clearImage ((int) a[0]);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_clearAudio", simple ([this] (const Args& a)
        {
            processor.clearAudioFile ((int) a[0]);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_setAudioOffset", simple ([this] (const Args& a)
        {
            processor.setAudioOffset ((int) a[0], (double) a[1]);
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_audioInfo", simple ([this] (const Args& a)
        {
            return processor.getAudioSlotInfo ((int) a[0]);
        }))
        .withNativeFunction ("tidal_clearCapture", simple ([this] (const Args& a)
        {
            const auto key = a[0].toString();
            if (key == "all")
            {
                processor.getMainSource()->capture.clear();
                processor.getSidechainSource()->capture.clear();
                for (const auto& s : processor.getHub().getSends())
                    if (s.source != nullptr)
                        s.source->capture.clear();
            }
            else if (auto source = processor.resolveSource (key))
            {
                source->capture.clear();
            }
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_setFullscreen", simple ([this] (const Args& a)
        {
            // Deferred: leaving full screen destroys the view that is calling.
            const bool on = (bool) a[0];
            auto callback = onFullscreen;
            std::weak_ptr<bool> weak = alive;
            juce::MessageManager::callAsync ([callback, on, weak]
            {
                if (! weak.expired() && callback != nullptr)
                    callback (on);
            });
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_setMode", simple ([this] (const Args& a)
        {
            const auto mode = a[0].toString() == "send" ? TidalProcessor::Mode::send : TidalProcessor::Mode::visualizer;
            auto* proc = &processor;
            std::weak_ptr<bool> weak = alive;
            juce::MessageManager::callAsync ([proc, mode, weak] { if (! weak.expired()) proc->setMode (mode); });
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_openUrl", simple ([] (const Args& a)
        {
            const juce::URL url (a[0].toString());
            if (url.getScheme() == "https")
                url.launchInDefaultBrowser();
            return juce::var (true);
        }))
        .withNativeFunction ("tidal_log", simple ([] (const Args& a)
        {
            GlobalSettings::log (a[0].toString().substring (0, 2000));
            return juce::var (true);
        }));
}

//==============================================================================
juce::var WebUIView::sourcesVar() const
{
    juce::Array<juce::var> list;
    for (const auto& s : processor.getSources())
        list.add (object ({ { "kind", s.kind }, { "input", s.input }, { "sendId", s.sendId } }));
    return list;
}

juce::var WebUIView::sendsVar() const
{
    juce::Array<juce::var> list;
    for (const auto& s : processor.getHub().getSends())
        list.add (object ({ { "id", s.sendId }, { "name", s.name }, { "track", s.trackName } }));
    return list;
}

void WebUIView::nInit (const Args&, Completion completion)
{
    if (viewId == 2)
        processor.cinemaReady = true;

    juce::Array<juce::var> midiList, audioList;

    for (int i = 0; i < kNumLayers; ++i)
    {
        const auto m = processor.getMidi (i);
        if (m.data.getSize() > 0)
            midiList.add (object ({ { "layer", i }, { "name", m.name }, { "size", (int) m.data.getSize() } }));
    }

    for (int i = 0; i <= TidalProcessor::kSoundtrackSlot; ++i)
        audioList.add (processor.getAudioSlotInfo (i));

    juce::Array<juce::var> imageList;
    for (int i = 0; i < TidalProcessor::kNumImages; ++i)
    {
        const auto img = processor.getImage (i);
        if (img.data.getSize() > 0)
            imageList.add (object ({ { "slot", i }, { "name", img.name }, { "mime", img.mime }, { "size", (int) img.data.getSize() } }));
    }

    const auto constants = object ({ { "colsPerSec", kColsPerSec }, { "bands", kBands }, { "pitchMin", kPitchMin },
                                     { "bandsPerSemitone", kBandsPerSemitone }, { "envRate", kEnvRate } });

    completion (object ({
        { "version", JucePlugin_VersionString },
        { "platform", platformName() },
        { "view", viewId },
        { "instanceId", processor.getInstanceId() },
        { "mode", processor.getMode() == TidalProcessor::Mode::send ? "send" : "visualizer" },
        { "host", processor.getHostName() },
        { "trackName", processor.getTrackName() },
        { "ui", processor.getUiState() },
        { "uiVersion", (int) processor.getUiStateVersion() },
        { "prefs", GlobalSettings::readText ("prefs.json") },
        { "presets", GlobalSettings::readText ("presets.json") },
        { "sources", sourcesVar() },
        { "sourcesVersion", (int) processor.getSourcesVersion() },
        { "sends", sendsVar() },
        { "registryVersion", (int) processor.getHub().getRegistryVersion() },
        { "midi", midiList },
        { "images", imageList },
        { "imagesVersion", (int) processor.getImagesVersion() },
        { "audio", audioList },
        { "audioVersion", (int) processor.getAudioVersion() },
        { "exportFolder", getExportFolder().getFullPathName() },
        { "liveSeq", (juce::int64) processor.getHub().getUpdateSeq() },
        { "constants", constants },
    }));
}

void WebUIView::nPickFiles (const Args& args, Completion completion)
{
    const auto kind = args[0].toString();
    const bool multiple = (bool) args[1];
    const auto patterns = kind == "midi"  ? juce::String ("*.mid;*.midi")
                        : kind == "audio" ? juce::String ("*.wav;*.wave;*.aif;*.aiff;*.flac;*.ogg;*.mp3;*.m4a;*.aac;*.caf")
                        : kind == "image" ? juce::String ("*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp")
                                          : juce::String ("*.mid;*.midi;*.wav;*.wave;*.aif;*.aiff;*.flac;*.ogg;*.mp3;*.m4a;*.aac;*.caf");
    const auto title = kind == "midi" ? "Choose MIDI files" : kind == "audio" ? "Choose an audio file" : kind == "image" ? "Choose an image" : "Choose MIDI or audio files";

    chooser = std::make_unique<juce::FileChooser> (title, juce::File(), patterns);
    auto chooserFlags = juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles;
    if (multiple)
        chooserFlags |= juce::FileBrowserComponent::canSelectMultipleItems;

    auto done = deferredCompletion (std::move (completion));

    chooser->launchAsync (chooserFlags, [done] (const juce::FileChooser& fc)
    {
        juce::Array<juce::var> files;

        for (const auto& f : fc.getResults())
        {
            if (! f.existsAsFile())
                continue;

            const auto isMidi = f.hasFileExtension ("mid;midi");
            const auto isImage = f.hasFileExtension ("png;jpg;jpeg;webp;gif;bmp");
            auto* o = new juce::DynamicObject();
            o->setProperty ("name", f.getFileName());
            o->setProperty ("path", f.getFullPathName());
            o->setProperty ("size", (double) f.getSize());
            o->setProperty ("kind", isMidi ? "midi" : isImage ? "image" : (isAudioFileName (f.getFileName()) ? "audio" : "other"));

            if ((isMidi && f.getSize() <= 32 * 1024 * 1024) || (isImage && f.getSize() <= 25 * 1024 * 1024))
            {
                juce::MemoryBlock data;
                if (f.loadFileAsData (data))
                    o->setProperty ("b64", toBase64 (data.getData(), data.getSize()));
            }

            files.add (juce::var (o));
        }

        done (files);
    });
}

void WebUIView::nLoadAudio (const Args& args, Completion completion)
{
    const auto slot = (int) args[0];
    const juce::File file (args[1].toString());

    if (! juce::File::isAbsolutePath (args[1].toString()) || ! file.existsAsFile())
    {
        completion (errorResult ("File not found."));
        return;
    }

    processor.loadAudioFile (slot, file, deferredCompletion (std::move (completion)));
}

void WebUIView::nUpload (const Args& args, Completion completion)
{
    const auto op = args[0].toString();

    if (op == "begin")
    {
        const auto name = juce::File::createLegalFileName (args[1].toString());
        const auto size = (juce::int64) (double) args[2];

        if (size <= 0 || size > (juce::int64) 300 * 1024 * 1024)
        {
            completion (errorResult ("Audio files must be smaller than 300 MB."));
            return;
        }

        const auto id = nextId++;
        Upload u;
        u.name = name.isEmpty() ? juce::String ("audio") : name;
        u.file = GlobalSettings::getMediaFolder().getChildFile ("upload-" + juce::Uuid().toString() + ".part");
        u.stream = std::make_unique<juce::FileOutputStream> (u.file);

        if (! u.stream->openedOk())
        {
            completion (errorResult ("Could not write to " + u.file.getParentDirectory().getFullPathName()));
            return;
        }

        uploads[id] = std::move (u);
        completion (object ({ { "ok", true }, { "id", id } }));
        return;
    }

    const auto id = (int) args[1];
    const auto it = uploads.find (id);

    if (it == uploads.end())
    {
        completion (errorResult ("Upload not found."));
        return;
    }

    auto& u = it->second;

    if (op == "chunk")
    {
        juce::MemoryBlock data;
        if (! fromBase64 (args[2].toString(), data) || ! u.stream->write (data.getData(), data.getSize()))
        {
            completion (errorResult ("Could not save the file."));
            return;
        }
        u.written += (juce::int64) data.getSize();
        completion (object ({ { "ok", true }, { "written", (double) u.written } }));
        return;
    }

    if (op == "end")
    {
        u.stream->flush();
        u.stream.reset();
        // Name by content, so dropping the same file twice reuses one copy.
        const auto hash = juce::MD5 (u.file).toHexString().substring (0, 10);
        const auto target = GlobalSettings::getMediaFolder().getChildFile (hash + "-" + u.name);

        if (target.existsAsFile())
            u.file.deleteFile();
        else
            u.file.moveFileTo (target);

        uploads.erase (it);
        completion (object ({ { "ok", true }, { "path", target.getFullPathName() } }));
        return;
    }

    // abort
    u.stream.reset();
    u.file.deleteFile();
    uploads.erase (it);
    completion (object ({ { "ok", true } }));
}

void WebUIView::nExport (const Args& args, Completion completion)
{
    const auto op = args[0].toString();

    if (op == "begin")
    {
        const auto name = juce::File::createLegalFileName (args[1].toString());
        const auto folder = getExportFolder();
        const auto file = folder.getNonexistentChildFile (juce::File (name).getFileNameWithoutExtension(),
                                                          juce::File (name).getFileExtension(), false);
        Export e;
        e.file = file;
        e.stream = std::make_unique<juce::FileOutputStream> (file);

        if (! e.stream->openedOk())
        {
            completion (errorResult ("Could not write to " + folder.getFullPathName()));
            return;
        }

        const auto id = nextId++;
        exports[id] = std::move (e);
        completion (object ({ { "ok", true }, { "id", id }, { "path", file.getFullPathName() } }));
        return;
    }

    const auto id = (int) args[1];
    const auto it = exports.find (id);

    if (it == exports.end())
    {
        completion (errorResult ("Export not found."));
        return;
    }

    auto& e = it->second;

    if (op == "write")
    {
        juce::MemoryBlock data;
        const auto position = (juce::int64) (double) args[2];

        if (! fromBase64 (args[3].toString(), data) || ! e.stream->setPosition (position) || ! e.stream->write (data.getData(), data.getSize()))
        {
            completion (errorResult ("Could not write the video file (is the disk full?)."));
            return;
        }

        completion (object ({ { "ok", true } }));
        return;
    }

    // end
    const bool keep = (bool) args[2];
    e.stream->flush();
    e.stream.reset();

    if (! keep)
        e.file.deleteFile();

    const auto path = e.file.getFullPathName();
    exports.erase (it);
    completion (object ({ { "ok", true }, { "path", keep ? path : juce::String() } }));
}

void WebUIView::nSaveFile (const Args& args, Completion completion)
{
    juce::MemoryBlock data;

    if (! fromBase64 (args[1].toString(), data))
    {
        completion (errorResult ("Invalid data."));
        return;
    }

    const auto name = juce::File::createLegalFileName (args[0].toString());
    const auto folder = getExportFolder();
    const auto file = folder.getNonexistentChildFile (juce::File (name).getFileNameWithoutExtension(), juce::File (name).getFileExtension(), false);

    if (! file.replaceWithData (data.getData(), data.getSize()))
    {
        completion (errorResult ("Could not write to " + folder.getFullPathName()));
        return;
    }

    completion (object ({ { "ok", true }, { "path", file.getFullPathName() } }));
}

void WebUIView::nFolder (const Args& args, Completion completion)
{
    const auto op = args[0].toString();

    if (op == "reveal")
    {
        const juce::File f (args[1].toString());
        if (juce::File::isAbsolutePath (args[1].toString()) && f.exists())
            f.revealToUser();
        completion (true);
        return;
    }

    if (op == "open")
    {
        getExportFolder().startAsProcess();
        completion (true);
        return;
    }

    // choose
    chooser = std::make_unique<juce::FileChooser> ("Choose where TIDAL saves screenshots and videos", getExportFolder());
    auto done = deferredCompletion (std::move (completion));

    chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectDirectories,
                          [done] (const juce::FileChooser& fc)
    {
        const auto result = fc.getResult();
        if (result.isDirectory())
            GlobalSettings::setExportFolder (result);
        done (object ({ { "folder", GlobalSettings::getExportFolder().getFullPathName() } }));
    });
}

void WebUIView::nLiveRecord (const Args& args, Completion completion)
{
    auto source = processor.getMainSource();
    const bool start = (bool) args[0];
    source->setLiveRecording (start);

    if (start)
    {
        completion (object ({ { "ok", true } }));
        return;
    }

    // Give the analysis thread a moment to write the last queued blocks.
    auto done = deferredCompletion (std::move (completion));
    juce::Timer::callAfterDelay (120, [source, done]
    {
        auto& rec = source->getLiveRecording();
        done (object ({ { "ok", true }, { "frames", (double) rec.getNumPcmFrames() }, { "sampleRate", rec.getPcmSampleRate() } }));
    });
}

void WebUIView::nResource (const Args& args, Completion completion)
{
    const auto resource = getResource (args[0].toString());

    if (! resource.has_value())
    {
        completion (juce::var());
        return;
    }

    completion (object ({ { "mime", resource->mimeType }, { "b64", toBase64 (resource->data.data(), resource->data.size()) } }));
}

void WebUIView::nSelfTest (const Args& args, Completion completion)
{
    const auto path = juce::SystemStats::getEnvironmentVariable ("TIDAL_SELFTEST", {});

    if (path.isNotEmpty() && juce::File::isAbsolutePath (path))
        juce::File (path).replaceWithText (args[0].toString());

    completion (true);

    if (path.isNotEmpty() && juce::JUCEApplicationBase::isStandaloneApp())
        juce::Timer::callAfterDelay (500, [] { juce::JUCEApplicationBase::quit(); });
}

//==============================================================================
std::shared_ptr<CaptureStore> WebUIView::storeForKey (const juce::String& key) const
{
    if (key.startsWith ("stem-"))
        return processor.getAudioAnalysis (key.fromFirstOccurrenceOf ("stem-", false, false).getIntValue());

    if (key == "soundtrack")
        return processor.getAudioAnalysis (TidalProcessor::kSoundtrackSlot);

    if (key == "liverec")
    {
        auto main = processor.getMainSource();
        return std::shared_ptr<CaptureStore> (main, &main->getLiveRecording());
    }

    if (auto source = processor.resolveSource (key))
        return std::shared_ptr<CaptureStore> (source, &source->capture);

    return {};
}

std::optional<juce::WebBrowserComponent::Resource> WebUIView::getResource (const juce::String& url)
{
    const auto path = url.upToFirstOccurrenceOf ("?", false, false).upToFirstOccurrenceOf ("#", false, false);
    const juce::String binary ("application/octet-stream");

    if (path == "/" || path == "/index.html")
        return juce::WebBrowserComponent::Resource { toBytes (TidalUIData::index_html, (size_t) TidalUIData::index_htmlSize), "text/html; charset=utf-8" };

    if (! path.startsWith ("/api/"))
        return std::nullopt;

    const auto parts = juce::StringArray::fromTokens (path.substring (5), "/", "");
    const auto& what = parts[0];

    if (what == "live")
    {
        const auto packet = makeLivePacket ((juce::uint64) parts[1].getLargeIntValue());
        return juce::WebBrowserComponent::Resource { toBytes (packet.getData(), packet.getSize()), binary };
    }

    if (what == "field")
    {
        const auto packet = makeFieldPacket (parts[1]);
        return juce::WebBrowserComponent::Resource { toBytes (packet.getData(), packet.getSize()), binary };
    }

    if (what == "bass")
    {
        std::vector<float> values;
        if (auto store = storeForKey (parts[1]))
        {
            values.resize ((size_t) store->getNumBass());
            store->readBass (0, (int) values.size(), values.data());
        }
        return juce::WebBrowserComponent::Resource { toBytes (values.data(), values.size() * sizeof (float)), binary };
    }

    if (what == "pcminfo")
    {
        double rate = 0.0, frames = 0.0;

        if (parts[1] == "soundtrack")
        {
            const auto info = processor.getAudioSlotInfo (TidalProcessor::kSoundtrackSlot);
            rate = (double) info.getProperty ("sampleRate", 0.0);
            frames = std::floor ((double) info.getProperty ("duration", 0.0) * rate);
        }
        else if (auto store = storeForKey (parts[1]))
        {
            rate = store->getPcmSampleRate();
            frames = (double) store->getNumPcmFrames();
        }

        const auto text = juce::JSON::toString (object ({ { "sampleRate", rate }, { "frames", frames } }), true);
        return juce::WebBrowserComponent::Resource { toBytes (text.toRawUTF8(), text.getNumBytesAsUTF8()), "application/json" };
    }

    if (what == "pcm")
    {
        const auto start = parts[2].getLargeIntValue();
        const auto count = juce::jlimit (0, 1 << 20, parts[3].getIntValue());
        std::vector<int16_t> pcm ((size_t) count * 2, 0);

        if (parts[1] == "soundtrack")
        {
            const auto file = processor.getAudioFile (TidalProcessor::kSoundtrackSlot);
            if (std::unique_ptr<juce::AudioFormatReader> reader { file.existsAsFile() ? getAudioFormats().createReaderFor (file) : nullptr })
            {
                juce::AudioBuffer<float> buffer (2, juce::jmax (1, count));
                buffer.clear();
                reader->read (&buffer, 0, count, start, true, reader->numChannels > 1);
                const auto* l = buffer.getReadPointer (0);
                const auto* r = reader->numChannels > 1 ? buffer.getReadPointer (1) : l;
                for (int i = 0; i < count; ++i)
                {
                    pcm[(size_t) i * 2] = (int16_t) juce::jlimit (-32768, 32767, juce::roundToInt (l[i] * 32767.0f));
                    pcm[(size_t) i * 2 + 1] = (int16_t) juce::jlimit (-32768, 32767, juce::roundToInt (r[i] * 32767.0f));
                }
            }
        }
        else if (auto store = storeForKey (parts[1]))
        {
            store->readPcm (start, count, pcm.data());
        }

        return juce::WebBrowserComponent::Resource { toBytes (pcm.data(), pcm.size() * sizeof (int16_t)), binary };
    }

    if (what == "midi")
    {
        const auto m = processor.getMidi (parts[1].getIntValue());
        return juce::WebBrowserComponent::Resource { toBytes (m.data.getData(), m.data.getSize()), "audio/midi" };
    }

    if (what == "image")
    {
        const auto img = processor.getImage (parts[1].getIntValue());
        return juce::WebBrowserComponent::Resource { toBytes (img.data.getData(), img.data.getSize()), img.mime.isNotEmpty() ? img.mime : binary };
    }

    return std::nullopt;
}

juce::MemoryBlock WebUIView::makeFieldPacket (const juce::String& key)
{
    auto store = storeForKey (key);
    const auto numColumns = store != nullptr ? store->getNumColumns() : 0;
    std::vector<uint8_t> blob ((size_t) numColumns * kColumnBytes);

    if (store != nullptr && numColumns > 0)
        store->readColumns (0, numColumns, blob.data());

    const auto onsets = store != nullptr ? store->readOnsets() : std::vector<float>();
    const auto json = object ({ { "key", key },
                                { "cols", numColumns },
                                { "bands", kBands },
                                { "rate", kColsPerSec },
                                { "extent", store != nullptr ? store->getExtentSeconds() : 0.0 },
                                { "onsets", floatArray (onsets.data(), onsets.size()) } });

    const auto bytes = makePacket (json, blob.data(), blob.size());
    return { bytes.data(), bytes.size() };
}

juce::MemoryBlock WebUIView::makeLivePacket (juce::uint64 since)
{
    auto& hub = processor.getHub();
    std::vector<std::pair<juce::uint32, int>> updates;
    juce::uint64 latest = 0;
    auto reset = ! hub.collectUpdates (since, updates, latest);

    auto main = processor.getMainSource();
    auto side = processor.getSidechainSource();
    std::map<juce::uint32, juce::String> keys { { main->getSerial(), "main" }, { side->getSerial(), "sidechain" } };
    std::map<juce::String, std::shared_ptr<SourceHandle>> handles { { "main", main }, { "sidechain", side } };

    for (const auto& s : hub.getSends())
    {
        if (s.source == nullptr)
            continue;
        keys[s.source->getSerial()] = "send-" + s.sendId;
        handles["send-" + s.sendId] = s.source;
    }

    std::map<juce::String, std::set<int>> columns;
    size_t total = 0;

    if (! reset)
    {
        for (const auto& [serial, column] : updates)
        {
            if (const auto it = keys.find (serial); it != keys.end())
                if (columns[it->second].insert (column).second)
                    ++total;
        }

        // Too much at once (e.g. after an offline bounce): let the UI reload whole fields instead.
        if (total > 3000)
            reset = true;
    }

    std::vector<uint8_t> blob;
    juce::Array<juce::var> updateList;

    if (! reset)
    {
        blob.reserve (total * (size_t) kColumnBytes);

        for (const auto& [key, cols] : columns)
        {
            auto& store = handles[key]->capture;
            juce::Array<juce::var> colList;
            const auto offset = (int) blob.size();

            for (const auto c : cols)
            {
                colList.add (c);
                const auto at = blob.size();
                blob.resize (at + (size_t) kColumnBytes);
                store.readColumns (c, c + 1, blob.data() + at);
            }

            const auto c0 = *cols.begin(), c1 = *cols.rbegin() + 1;
            const auto onsets = store.readOnsets (c0, c1);
            auto* u = new juce::DynamicObject();
            u->setProperty ("key", key);
            u->setProperty ("cols", colList);
            u->setProperty ("offset", offset);
            u->setProperty ("onsets", floatArray (onsets.data(), onsets.size()));
            u->setProperty ("extent", store.getExtentSeconds());

            if (key == "main")
            {
                const auto b0 = juce::jmax (0, c0 * kEnvRate / kColsPerSec - 10);
                const auto b1 = juce::jmin (store.getNumBass(), c1 * kEnvRate / kColsPerSec + 10);
                if (b1 > b0)
                {
                    std::vector<float> bass ((size_t) (b1 - b0));
                    store.readBass (b0, b1, bass.data());
                    u->setProperty ("bassStart", b0);
                    u->setProperty ("bass", floatArray (bass.data(), bass.size()));
                }
            }

            updateList.add (juce::var (u));
        }
    }

    const auto hs = processor.getHostState();
    const auto hostVar = object ({
        { "valid", hs.valid }, { "playing", hs.playing }, { "time", hs.time }, { "ppq", hs.ppq }, { "bpm", hs.bpm },
        { "sigNum", hs.sigNum }, { "sigDen", hs.sigDen }, { "sampleRate", hs.sampleRate }, { "blockSize", hs.blockSize },
        { "looping", hs.looping }, { "nonRealtime", hs.nonRealtime },
        { "age", hs.wallMs > 0.0 ? juce::Time::getMillisecondCounterHiRes() - hs.wallMs : -1.0 },
    });

    const auto json = object ({
        { "seq", (juce::int64) latest },
        { "reset", reset },
        { "host", hostVar },
        { "meters", object ({ { "main", meterVar (*main) }, { "sidechain", meterVar (*side) }, { "sidechainActive", processor.isSidechainActive() } }) },
        { "liveBass", main->getLatestBass() },
        { "sourcesVersion", (int) processor.getSourcesVersion() },
        { "audioVersion", (int) processor.getAudioVersion() },
        { "registryVersion", (int) hub.getRegistryVersion() },
        { "uiVersion", (int) processor.getUiStateVersion() },
        { "uiWriter", processor.getUiStateWriter() },
        { "mode", processor.getMode() == TidalProcessor::Mode::send ? "send" : "visualizer" },
        { "cinema", processor.cinemaOpen.load() },
        { "cinemaReady", processor.cinemaReady.load() },
        { "imagesVersion", (int) processor.getImagesVersion() },
        { "liveRecording", main->isLiveRecording() },
        { "updates", updateList },
    });

    const auto bytes = makePacket (json, blob.data(), blob.size());
    return { bytes.data(), bytes.size() };
}

} // namespace tidal
