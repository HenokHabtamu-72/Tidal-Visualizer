// Loads the built TIDAL.vst3 the way a DAW does and checks it end to end:
//   tidal_host_test <path/to/TIDAL.vst3> [--no-gui] [--snapshots <folder>]
// With TIDAL_SELFTEST=<file.json> set, the web UI also tests itself inside the editor.
// Exit code 0 = all passed.

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>

static int failures = 0, checks = 0;

#define CHECK(cond, ...)                                                                    \
    do {                                                                                    \
        ++checks;                                                                           \
        if (! (cond)) {                                                                     \
            ++failures;                                                                     \
            std::printf ("FAIL %s:%d  %s  ", __FILE__, __LINE__, #cond);                   \
            std::printf (__VA_ARGS__);                                                      \
            std::printf ("\n");                                                             \
            std::fflush (stdout);                                                           \
        }                                                                                   \
    } while (false)

static void log (const char* text)
{
    std::printf ("· %s\n", text);
    std::fflush (stdout);
}

struct FakePlayHead final : public juce::AudioPlayHead
{
    double time = 0.0, bpm = 124.0, sampleRate = 48000.0;
    bool playing = true;

    juce::Optional<PositionInfo> getPosition() const override
    {
        PositionInfo p;
        p.setIsPlaying (playing);
        p.setTimeInSeconds (time);
        p.setTimeInSamples ((juce::int64) (time * sampleRate));
        p.setBpm (bpm);
        p.setPpqPosition (time * bpm / 60.0);
        p.setTimeSignature (TimeSignature { 4, 4 });
        return p;
    }
};

static juce::AudioPluginFormatManager formats;
static juce::PluginDescription description;

static std::unique_ptr<juce::AudioPluginInstance> makeInstance (double sr = 48000.0, int block = 512)
{
    juce::String error;
    auto instance = formats.createPluginInstance (description, sr, block, error);
    CHECK (instance != nullptr, "could not create an instance: %s", error.toRawUTF8());
    return instance;
}

/** Whether the instance's saved state contains `needle` (searched as raw bytes: the binary
    XML header and the VST3 wrapper contain zero bytes). */
static bool stateContains (juce::AudioPluginInstance& p, const std::string& needle)
{
    juce::MemoryBlock state;
    p.getStateInformation (state);

    // JUCE's VST3 host keeps the plug-in's own state base64-encoded in an "IComponent" element.
    if (const auto xml = juce::AudioProcessor::getXmlFromBinary (state.getData(), (int) state.getSize()))
    {
        if (auto* component = xml->getChildByName ("IComponent"))
        {
            juce::MemoryBlock inner;
            if (inner.fromBase64Encoding (component->getAllSubText().trim()))
                state = inner;
        }
    }

    const auto* begin = static_cast<const char*> (state.getData());
    const auto* end = begin + state.getSize();
    return std::search (begin, end, needle.begin(), needle.end()) != end;
}

/** Processes `seconds` of noise in blocks and checks the output equals the input exactly. */
static bool processAndCompare (juce::AudioPluginInstance& p, double sr, int block, double seconds, bool withPlayHead, int inputChannels)
{
    FakePlayHead head;
    head.sampleRate = sr;
    p.setPlayHead (withPlayHead ? &head : nullptr);
    p.prepareToPlay (sr, block);

    const auto channels = juce::jmax (inputChannels, p.getTotalNumOutputChannels());
    juce::AudioBuffer<float> buffer (channels, block);
    juce::MidiBuffer midi;
    juce::Random rng (42);
    bool exact = true;

    for (double t = 0.0; t < seconds; t += (double) block / sr)
    {
        for (int ch = 0; ch < channels; ++ch)
            for (int i = 0; i < block; ++i)
                buffer.setSample (ch, i, rng.nextFloat() * 2.0f - 1.0f);

        juce::AudioBuffer<float> reference;
        reference.makeCopyOf (buffer);
        head.time = t;
        p.processBlock (buffer, midi);

        for (int ch = 0; ch < p.getTotalNumOutputChannels() && exact; ++ch)
            exact = std::memcmp (buffer.getReadPointer (ch), reference.getReadPointer (ch), sizeof (float) * (size_t) block) == 0;
    }

    p.releaseResources();
    p.setPlayHead (nullptr);
    return exact;
}

static void testInfo()
{
    log ("plug-in info");
    CHECK (description.name == "TIDAL", "name %s", description.name.toRawUTF8());
    CHECK (description.manufacturerName == "Henok Habtamu", "manufacturer %s", description.manufacturerName.toRawUTF8());
    CHECK (! description.isInstrument, "registered as an instrument");
    auto p = makeInstance();
    if (p == nullptr) return;
    CHECK (p->hasEditor(), "no editor");
    CHECK (! p->acceptsMidi() && ! p->producesMidi(), "MIDI flags");
    CHECK (p->getTailLengthSeconds() == 0.0, "tail");
    CHECK (p->getLatencySamples() == 0, "latency %d", p->getLatencySamples());
    CHECK (p->getTotalNumInputChannels() >= 2 && p->getTotalNumOutputChannels() == 2, "channels %d/%d", p->getTotalNumInputChannels(), p->getTotalNumOutputChannels());
}

static void testLayouts()
{
    log ("bus layouts");
    auto p = makeInstance();
    if (p == nullptr) return;
    using Set = juce::AudioChannelSet;

    auto layout = p->getBusesLayout();
    CHECK (layout.getMainInputChannelSet() == Set::stereo() && layout.getMainOutputChannelSet() == Set::stereo(), "default is not stereo");

    auto mono = layout;
    mono.getChannelSet (true, 0) = Set::mono();
    mono.getChannelSet (false, 0) = Set::mono();
    CHECK (p->checkBusesLayoutSupported (mono), "mono rejected");

    auto mismatch = layout;
    mismatch.getChannelSet (true, 0) = Set::mono();
    CHECK (! p->checkBusesLayoutSupported (mismatch), "mono in / stereo out accepted");

    auto surround = layout;
    surround.getChannelSet (true, 0) = Set::create5point1();
    surround.getChannelSet (false, 0) = Set::create5point1();
    CHECK (! p->checkBusesLayoutSupported (surround), "5.1 accepted");

    if (p->getBusCount (true) > 1)
    {
        auto side = layout;
        side.getChannelSet (true, 1) = Set::stereo();
        CHECK (p->checkBusesLayoutSupported (side), "stereo sidechain rejected");
        CHECK (p->setBusesLayout (side), "could not enable the sidechain");
        CHECK (p->getTotalNumInputChannels() == 4, "inputs with sidechain %d", p->getTotalNumInputChannels());
        CHECK (processAndCompare (*p, 48000.0, 256, 1.0, true, 4), "passthrough with sidechain");
    }
}

static void testPassthrough()
{
    log ("bit-exact passthrough");
    auto p = makeInstance();
    if (p == nullptr) return;
    for (const double sr : { 44100.0, 48000.0, 88200.0, 96000.0, 192000.0 })
        for (const int block : { 1, 32, 128, 441, 512, 1024, 4096, 16384 })
            CHECK (processAndCompare (*p, sr, block, block <= 32 ? 0.05 : 0.5, true, 2), "sr %.0f block %d", sr, block);

    CHECK (processAndCompare (*p, 48000.0, 512, 0.5, false, 2), "without a play head");

    // Zero-length blocks happen in some hosts.
    p->prepareToPlay (48000.0, 512);
    juce::AudioBuffer<float> empty (2, 0);
    juce::MidiBuffer midi;
    p->processBlock (empty, midi);
    p->releaseResources();
    CHECK (true, "zero-length block");
}

static void testState()
{
    log ("state save / restore");
    auto a = makeInstance();
    auto b = makeInstance();
    if (a == nullptr || b == nullptr) return;

    // Let it hear some audio first (as when a project is saved after playback).
    processAndCompare (*a, 48000.0, 512, 1.0, true, 2);

    juce::MemoryBlock s1, s2;
    a->getStateInformation (s1);
    CHECK (s1.getSize() > 0, "empty state");
    b->setStateInformation (s1.getData(), (int) s1.getSize());
    b->getStateInformation (s2);
    CHECK (s1 == s2, "state changed by a round trip (%d vs %d bytes)", (int) s1.getSize(), (int) s2.getSize());

    // Hostile input must not crash.
    juce::Random rng (3);
    juce::MemoryBlock garbage (4096);
    for (size_t i = 0; i < garbage.getSize(); ++i)
        garbage[i] = (char) rng.nextInt (256);
    b->setStateInformation (garbage.getData(), (int) garbage.getSize());
    b->setStateInformation (nullptr, 0);
    juce::MemoryBlock s3;
    b->getStateInformation (s3);
    CHECK (s3.getSize() > 0, "state after garbage");
}

static juce::File snapshotFolder;

static void testSecondInstanceIsSend()
{
    log ("instances: first visualizer, then sends");
    auto first = makeInstance();
    auto second = makeInstance();
    if (first == nullptr || second == nullptr) return;

   #if JUCE_LINUX
    // A picture of the Send panel (the plug-in draws it in its own embedded window, so this
    // grabs the screen area with ImageMagick).
    if (snapshotFolder != juce::File())
    {
        std::unique_ptr<juce::AudioProcessorEditor> editor (second->createEditorAndMakeActive());
        if (editor != nullptr)
        {
            juce::DocumentWindow window ("TIDAL Send", juce::Colours::black, 0);
            window.setContentNonOwned (editor.get(), true);
            window.setTopLeftPosition (40, 40);
            window.setVisible (true);
            juce::MessageManager::getInstance()->runDispatchLoopUntil (2500);
            const auto r = editor->getScreenBounds();
            juce::ChildProcess grab;
            grab.start (juce::StringArray { "import", "-window", "root", "-crop",
                                            juce::String (r.getWidth()) + "x" + juce::String (r.getHeight()) + "+" + juce::String (r.getX()) + "+" + juce::String (r.getY()),
                                            snapshotFolder.getChildFile ("send-panel.png").getFullPathName() });
            grab.waitForProcessToFinish (10000);
            window.clearContentComponent();
        }
    }
   #endif
    CHECK (stateContains (*first, "mode=\"visualizer\""), "first instance is not the visualizer");
    CHECK (stateContains (*second, "mode=\"send\""), "second instance is not a Send");
    CHECK (processAndCompare (*second, 48000.0, 512, 0.5, true, 2), "send passthrough");
}

/** When TIDAL_SELFTEST is set, the web UI tests itself (web view features, data, a short video
    render) and writes a report there; wait for it while the editor is on screen. */
static void waitForSelfTest()
{
    const auto path = juce::SystemStats::getEnvironmentVariable ("TIDAL_SELFTEST", {});
    if (path.isEmpty())
        return;

    const juce::File report (path);
    for (int i = 0; i < 300 && ! report.existsAsFile(); ++i)
        juce::MessageManager::getInstance()->runDispatchLoopUntil (1000);

    CHECK (report.existsAsFile(), "the web UI self-test did not report within 5 minutes");
    if (! report.existsAsFile())
        return;

    auto json = juce::JSON::parse (report);
    if (auto* o = json.getDynamicObject())
    {
        const auto thumbnail = o->getProperty ("thumbnail").toString();
        if (thumbnail.startsWith ("data:image/jpeg;base64,"))
        {
            juce::MemoryBlock jpeg;
            if (jpeg.fromBase64Encoding (thumbnail.fromFirstOccurrenceOf (",", false, false)))
                report.getSiblingFile (report.getFileNameWithoutExtension() + ".jpg").replaceWithData (jpeg.getData(), jpeg.getSize());
        }
        o->removeProperty ("thumbnail");
        std::printf ("self-test report: %s\n", juce::JSON::toString (json, true).toRawUTF8());

        const auto render = o->getProperty ("render");
        CHECK (o->getProperty ("error").isVoid(), "self-test error: %s", o->getProperty ("error").toString().toRawUTF8());
        CHECK ((bool) o->getProperty ("webgl2"), "no WebGL 2");
        CHECK ((int) o->getProperty ("liveBytes") > 8, "no live data from the plug-in");
        CHECK ((bool) render.getProperty ("ok", false), "video render failed: %s", render.getProperty ("error", "").toString().toRawUTF8());
        const auto fullscreen = o->getProperty ("fullscreen");
        CHECK ((bool) fullscreen.getProperty ("ok", false), "full-screen window failed: %s", juce::JSON::toString (fullscreen, true).toRawUTF8());
    }
}

static void testEditor (bool gui)
{
    if (! gui)
    {
        log ("editor: skipped (--no-gui)");
        return;
    }
    log ("editor open / close");
    auto p = makeInstance();
    if (p == nullptr) return;
    for (int round = 0; round < 3; ++round)
    {
        std::unique_ptr<juce::AudioProcessorEditor> editor (p->createEditorAndMakeActive());
        CHECK (editor != nullptr, "no editor in round %d", round);
        if (editor == nullptr) return;
        CHECK (editor->getWidth() >= 760 && editor->getHeight() >= 520, "editor size %dx%d", editor->getWidth(), editor->getHeight());
        juce::DocumentWindow window ("TIDAL", juce::Colours::black, 0);
        window.setContentNonOwned (editor.get(), true);
        window.setVisible (true);
        juce::MessageManager::getInstance()->runDispatchLoopUntil (round == 0 ? 6000 : 1500);
        if (round == 0)
            waitForSelfTest();
        window.clearContentComponent();
        editor.reset();
        juce::MessageManager::getInstance()->runDispatchLoopUntil (300);
    }
}

static void testConcurrency (bool gui)
{
    log ("audio thread while the UI and host save/restore");
    auto p = makeInstance();
    if (p == nullptr) return;
    p->prepareToPlay (48000.0, 256);
    std::atomic<bool> stop { false };
    std::atomic<bool> exact { true };

    std::thread audio ([&]
    {
        FakePlayHead head;
        p->setPlayHead (&head);
        juce::AudioBuffer<float> buffer (p->getTotalNumInputChannels(), 256), reference;
        juce::MidiBuffer midi;
        juce::Random rng (9);
        while (! stop)
        {
            for (int ch = 0; ch < buffer.getNumChannels(); ++ch)
                for (int i = 0; i < 256; ++i)
                    buffer.setSample (ch, i, rng.nextFloat() - 0.5f);
            reference.makeCopyOf (buffer);
            p->processBlock (buffer, midi);
            for (int ch = 0; ch < 2; ++ch)
                if (std::memcmp (buffer.getReadPointer (ch), reference.getReadPointer (ch), sizeof (float) * 256) != 0)
                    exact = false;
            head.time += 256.0 / 48000.0;
            std::this_thread::sleep_for (std::chrono::microseconds (500));
        }
        p->setPlayHead (nullptr);
    });

    for (int i = 0; i < 6; ++i)
    {
        juce::MemoryBlock s;
        p->getStateInformation (s);
        p->setStateInformation (s.getData(), (int) s.getSize());
        if (gui)
        {
            std::unique_ptr<juce::AudioProcessorEditor> editor (p->createEditorAndMakeActive());
            juce::DocumentWindow window ("TIDAL", juce::Colours::black, 0);
            window.setContentNonOwned (editor.get(), true);
            window.setVisible (true);
            juce::MessageManager::getInstance()->runDispatchLoopUntil (700);
            window.clearContentComponent();
        }
        else
        {
            juce::Thread::sleep (100);
        }
    }

    stop = true;
    audio.join();
    p->releaseResources();
    CHECK (exact.load(), "output changed while the UI was busy");
}

int main (int argc, char** argv)
{
    juce::ScopedJuceInitialiser_GUI init;
    if (argc < 2)
    {
        std::printf ("usage: tidal_host_test <TIDAL.vst3> [--no-gui]\n");
        return 2;
    }
    const juce::File plugin (juce::File::getCurrentWorkingDirectory().getChildFile (argv[1]));
    bool gui = true;
    for (int i = 2; i < argc; ++i)
    {
        if (juce::String (argv[i]) == "--no-gui")
            gui = false;
        if (juce::String (argv[i]) == "--snapshots" && i + 1 < argc)
            snapshotFolder = juce::File::getCurrentWorkingDirectory().getChildFile (argv[++i]);
    }

    formats.addFormat (std::make_unique<juce::VST3PluginFormat>());
    juce::OwnedArray<juce::PluginDescription> found;
    formats.getFormat (0)->findAllTypesForFile (found, plugin.getFullPathName());
    if (found.isEmpty())
    {
        std::printf ("FAIL: no plug-in found in %s\n", plugin.getFullPathName().toRawUTF8());
        return 1;
    }
    description = *found[0];

    testInfo();
    testLayouts();
    testPassthrough();
    testState();
    testSecondInstanceIsSend();
    testEditor (gui);
    testConcurrency (gui);

    std::printf ("%d checks, %d failures\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
