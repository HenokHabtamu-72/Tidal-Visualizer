#include "PluginProcessor.h"
#include "PluginEditor.h"

namespace tidal
{

namespace
{
    bool isValidLayer (int layer) noexcept   { return layer >= 0 && layer < kNumLayers; }

    juce::String sourceSignature (const TidalProcessor::LayerSource& s)
    {
        return s.kind + "/" + s.input + "/" + s.sendId;
    }
}

//==============================================================================
TidalProcessor::TidalProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput ("Input", juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true)
                          .withInput ("Sidechain", juce::AudioChannelSet::stereo(), false)),
      instanceId (juce::Uuid().toString())
{
    mainSource = hub->createSource();
    sidechainSource = hub->createSource();

    // The first TIDAL in a session is the visualizer; any further one starts as a Send.
    mode = hub->countVisualizers() > 0 ? Mode::send : Mode::visualizer;
    sources[0] = { "live", "main", {} };
    sendId = makeId();
    sendName = hub->makeUniqueSendName (instanceId);
    assignmentsSeen = hub->getAssignmentSeq();

    mainSource->capturePcm = mode == Mode::visualizer;
    sidechainSource->enabled = mode == Mode::visualizer;
    sidechainSource->capturePcm = false;

    publishToHub();
    startTimerHz (10);
}

TidalProcessor::~TidalProcessor()
{
    stopTimer();
    alive.reset();

    {
        const juce::ScopedLock sl (modelLock);
        for (auto& a : audio)
            if (a.cancel != nullptr)
                a.cancel->store (true);
    }

    hub->setSend (instanceId, nullptr);
    hub->setVisualizer (instanceId, nullptr);
    hub->removeSource (mainSource);
    hub->removeSource (sidechainSource);
}

juce::String TidalProcessor::makeId() const
{
    return juce::Uuid().toString().substring (0, 16);
}

juce::File TidalProcessor::getAppDataFolder()
{
   #if JUCE_MAC
    auto base = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile ("Application Support");
   #else
    auto base = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory);
   #endif
    auto folder = base.getChildFile ("TIDAL");
    folder.createDirectory();
    return folder;
}

//==============================================================================
void TidalProcessor::prepareToPlay (double, int) {}

bool TidalProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto in = layouts.getMainInputChannelSet();
    const auto out = layouts.getMainOutputChannelSet();

    if (in != out)
        return false;

    if (out != juce::AudioChannelSet::mono() && out != juce::AudioChannelSet::stereo())
        return false;

    if (layouts.inputBuses.size() > 1)
    {
        const auto sc = layouts.getChannelSet (true, 1);
        if (! sc.isDisabled() && sc != juce::AudioChannelSet::mono() && sc != juce::AudioChannelSet::stereo())
            return false;
    }

    return true;
}

void TidalProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midiMessages)
{
    juce::ScopedNoDenormals noDenormals;
    midiMessages.clear();
    const auto numFrames = buffer.getNumSamples();

    HostState hs;
    hs.sampleRate = getSampleRate();
    hs.blockSize = numFrames;
    hs.nonRealtime = isNonRealtime();
    hs.wallMs = juce::Time::getMillisecondCounterHiRes();

    if (auto* ph = getPlayHead())
    {
        if (const auto pos = ph->getPosition())
        {
            hs.valid = true;
            hs.playing = pos->getIsPlaying();
            hs.looping = pos->getIsLooping();

            if (const auto bpm = pos->getBpm())
                hs.bpm = *bpm;

            if (const auto seconds = pos->getTimeInSeconds())
                hs.time = *seconds;
            else if (const auto samples = pos->getTimeInSamples(); samples && hs.sampleRate > 0.0)
                hs.time = (double) *samples / hs.sampleRate;
            else if (const auto ppq = pos->getPpqPosition(); ppq && hs.bpm > 0.0)
                hs.time = *ppq * 60.0 / hs.bpm;

            if (const auto ppq = pos->getPpqPosition())
                hs.ppq = *ppq;
            else if (hs.bpm > 0.0)
                hs.ppq = hs.time * hs.bpm / 60.0;

            if (const auto sig = pos->getTimeSignature())
            {
                hs.sigNum = sig->numerator;
                hs.sigDen = sig->denominator;
            }

            if (const auto loop = pos->getLoopPoints())
            {
                hs.loopStart = loop->ppqStart;
                hs.loopEnd = loop->ppqEnd;
            }
        }
    }

    {
        const juce::SpinLock::ScopedTryLockType tl (hostLock);
        if (tl.isLocked())
            host = hs;
    }

    BlockTiming timing;
    timing.songTime = hs.time;
    timing.sampleRate = hs.sampleRate > 0.0 ? hs.sampleRate : 44100.0;
    timing.playing = hs.playing;
    timing.nonRealtime = hs.nonRealtime;

    const auto mainBus = getBusBuffer (buffer, true, 0);
    mainSource->processAudio (mainBus.getArrayOfReadPointers(), mainBus.getNumChannels(), numFrames, timing);

    if (getBusCount (true) > 1)
    {
        const auto sideBus = getBusBuffer (buffer, true, 1);
        if (sideBus.getNumChannels() > 0)
            sidechainSource->processAudio (sideBus.getArrayOfReadPointers(), sideBus.getNumChannels(), numFrames, timing);
    }

    // Audio passes through untouched: the main output channels already hold the input.
    for (auto ch = getTotalNumInputChannels(); ch < getTotalNumOutputChannels(); ++ch)
        buffer.clear (ch, 0, numFrames);
}

bool TidalProcessor::isSidechainActive() const
{
    if (getBusCount (true) < 2)
        return false;

    if (auto* bus = getBus (true, 1))
        return bus->isEnabled() && bus->getNumberOfChannels() > 0;

    return false;
}

TidalProcessor::HostState TidalProcessor::getHostState() const
{
    const juce::SpinLock::ScopedLockType sl (hostLock);
    return host;
}

//==============================================================================
juce::AudioProcessorEditor* TidalProcessor::createEditor()
{
    return new TidalEditor (*this);
}

//==============================================================================
TidalProcessor::Mode TidalProcessor::getMode() const
{
    const juce::ScopedLock sl (modelLock);
    return mode;
}

void TidalProcessor::setMode (Mode newMode)
{
    {
        const juce::ScopedLock sl (modelLock);
        if (mode == newMode)
            return;
        mode = newMode;
    }

    mainSource->capturePcm = newMode == Mode::visualizer;
    sidechainSource->enabled = newMode == Mode::visualizer;

    if (newMode == Mode::send)
        mainSource->capture.clear();   // the master recording is no longer needed

    assignmentsSeen = hub->getAssignmentSeq();
    publishToHub();
    modelChanged.sendChangeMessage();
}

std::array<TidalProcessor::LayerSource, kNumLayers> TidalProcessor::getSources() const
{
    const juce::ScopedLock sl (modelLock);
    return sources;
}

void TidalProcessor::setSource (int layer, const LayerSource& source)
{
    if (! isValidLayer (layer))
        return;

    {
        const juce::ScopedLock sl (modelLock);
        if (sources[(size_t) layer] == source)
            return;

        sources[(size_t) layer] = source;

        // A Send drives one layer at a time.
        if (source.kind == "live" && source.input == "send")
            for (int i = 0; i < kNumLayers; ++i)
                if (i != layer && sources[(size_t) i].kind == "live" && sources[(size_t) i].input == "send" && sources[(size_t) i].sendId == source.sendId)
                    sources[(size_t) i] = {};
    }

    ++sourcesVersion;
    publishToHub();
}

void TidalProcessor::setMidi (int layer, const juce::String& name, const juce::MemoryBlock& data)
{
    if (! isValidLayer (layer))
        return;

    const juce::ScopedLock sl (modelLock);
    midi[(size_t) layer] = { name, data };
}

void TidalProcessor::clearMidi (int layer)
{
    if (! isValidLayer (layer))
        return;

    const juce::ScopedLock sl (modelLock);
    midi[(size_t) layer] = {};
}

TidalProcessor::MidiFile TidalProcessor::getMidi (int layer) const
{
    if (! isValidLayer (layer))
        return {};

    const juce::ScopedLock sl (modelLock);
    return midi[(size_t) layer];
}

void TidalProcessor::setImage (int slot, const juce::String& name, const juce::String& mime, const juce::MemoryBlock& data)
{
    if (slot < 0 || slot >= kNumImages || data.getSize() == 0 || data.getSize() > kMaxImageBytes)
        return;

    {
        const juce::ScopedLock sl (modelLock);
        images[(size_t) slot] = { name, mime, data };
    }
    ++imagesVersion;
}

void TidalProcessor::clearImage (int slot)
{
    if (slot < 0 || slot >= kNumImages)
        return;

    {
        const juce::ScopedLock sl (modelLock);
        images[(size_t) slot] = {};
    }
    ++imagesVersion;
}

TidalProcessor::Image TidalProcessor::getImage (int slot) const
{
    if (slot < 0 || slot >= kNumImages)
        return {};

    const juce::ScopedLock sl (modelLock);
    return images[(size_t) slot];
}

//==============================================================================
void TidalProcessor::loadAudioFile (int slot, const juce::File& file, AudioDone onDone)
{
    if (slot < 0 || slot > kSoundtrackSlot)
    {
        if (onDone != nullptr)
            onDone (juce::var());
        return;
    }

    auto store = std::make_shared<CaptureStore>();
    auto cancel = std::make_shared<std::atomic<bool>> (false);
    juce::uint32 generation;

    {
        const juce::ScopedLock sl (modelLock);
        auto& a = audio[(size_t) slot];

        if (a.cancel != nullptr)
            a.cancel->store (true);

        const auto keepOffset = a.path == file.getFullPathName() ? a.offset : 0.0;
        a = AudioSlot();
        a.path = file.getFullPathName();
        a.name = file.getFileName();
        a.status = "loading";
        a.offset = keepOffset;
        a.analysis = store;
        a.cancel = cancel;
        a.generation = generation = ++audioGeneration;
    }

    ++audioVersion;

    const auto soundtrack = slot == kSoundtrackSlot;
    std::weak_ptr<bool> weakAlive = alive;

    hub->getJobPool().addJob ([this, slot, file, store, cancel, generation, soundtrack, weakAlive, onDone]
    {
        const auto info = analyseAudioFile (file, *store, ! soundtrack, soundtrack, [cancel] { return cancel->load(); });

        juce::MessageManager::callAsync ([this, slot, generation, info, weakAlive, onDone]
        {
            if (weakAlive.expired())
                return;

            bool current;
            {
                const juce::ScopedLock sl (modelLock);
                auto& a = audio[(size_t) slot];
                current = a.generation == generation;

                if (current)
                {
                    a.info = info;
                    a.status = info.ok ? "ready" : "error";
                    a.error = info.ok ? juce::String() : info.error;
                }
            }

            if (current)
                ++audioVersion;

            if (onDone != nullptr)
                onDone (getAudioSlotInfo (slot));
        });
    });
}

void TidalProcessor::clearAudioFile (int slot)
{
    if (slot < 0 || slot > kSoundtrackSlot)
        return;

    {
        const juce::ScopedLock sl (modelLock);
        auto& a = audio[(size_t) slot];
        if (a.cancel != nullptr)
            a.cancel->store (true);
        a = AudioSlot();
        a.generation = ++audioGeneration;
    }

    ++audioVersion;
}

void TidalProcessor::setAudioOffset (int slot, double seconds)
{
    if (slot < 0 || slot > kSoundtrackSlot)
        return;

    const juce::ScopedLock sl (modelLock);
    audio[(size_t) slot].offset = juce::jlimit (-600.0, 600.0, seconds);
}

juce::var TidalProcessor::getAudioSlotInfo (int slot) const
{
    if (slot < 0 || slot > kSoundtrackSlot)
        return {};

    const juce::ScopedLock sl (modelLock);
    const auto& a = audio[(size_t) slot];
    auto* o = new juce::DynamicObject();
    o->setProperty ("slot", slot);
    o->setProperty ("status", a.status);
    o->setProperty ("error", a.error);
    o->setProperty ("path", a.path);
    o->setProperty ("name", a.name);
    o->setProperty ("offset", a.offset);
    o->setProperty ("generation", (int) a.generation);
    o->setProperty ("duration", a.info.duration);
    o->setProperty ("sampleRate", a.info.sampleRate);
    o->setProperty ("channels", a.info.channels);
    o->setProperty ("firstSound", a.info.firstSound);
    o->setProperty ("fileSize", (double) a.info.fileSize);
    o->setProperty ("columns", a.analysis != nullptr ? a.analysis->getNumColumns() : 0);
    return juce::var (o);
}

std::shared_ptr<CaptureStore> TidalProcessor::getAudioAnalysis (int slot) const
{
    if (slot < 0 || slot > kSoundtrackSlot)
        return {};

    const juce::ScopedLock sl (modelLock);
    const auto& a = audio[(size_t) slot];
    return a.status == "ready" ? a.analysis : nullptr;
}

juce::File TidalProcessor::getAudioFile (int slot) const
{
    if (slot < 0 || slot > kSoundtrackSlot)
        return {};

    const juce::ScopedLock sl (modelLock);
    const auto& a = audio[(size_t) slot];
    return a.status == "ready" ? juce::File (a.path) : juce::File();
}

//==============================================================================
juce::String TidalProcessor::getUiState() const
{
    const juce::ScopedLock sl (modelLock);
    return uiState;
}

void TidalProcessor::setUiState (const juce::String& json, int writerView)
{
    {
        const juce::ScopedLock sl (modelLock);
        if (uiState == json)
            return;
        uiState = json;
    }

    uiStateWriter = writerView;
    ++uiStateVersion;
}

std::shared_ptr<SourceHandle> TidalProcessor::resolveSource (const juce::String& key) const
{
    if (key == "main")
        return mainSource;

    if (key == "sidechain")
        return sidechainSource;

    if (key.startsWith ("send-"))
        return hub->findSendSource (key.fromFirstOccurrenceOf ("send-", false, false));

    return {};
}

juce::String TidalProcessor::getTrackName() const
{
    const juce::ScopedLock sl (modelLock);
    return trackName;
}

juce::String TidalProcessor::getHostName() const
{
    return juce::PluginHostType().getHostDescription();
}

void TidalProcessor::updateTrackProperties (const TrackProperties& properties)
{
    const juce::ScopedLock sl (modelLock);
    trackName = properties.name.value_or (juce::String());

    if (! sendNameIsCustom && trackName.isNotEmpty())
        sendName = trackName;
}

//==============================================================================
juce::String TidalProcessor::getSendId() const
{
    const juce::ScopedLock sl (modelLock);
    return sendId;
}

juce::String TidalProcessor::getSendName() const
{
    const juce::ScopedLock sl (modelLock);
    return sendName;
}

void TidalProcessor::setSendName (const juce::String& name)
{
    {
        const juce::ScopedLock sl (modelLock);
        const auto trimmed = name.trim().substring (0, 40);

        if (trimmed.isEmpty())
        {
            sendNameIsCustom = false;
            sendName = trackName.isNotEmpty() ? trackName : hub->makeUniqueSendName (instanceId);
        }
        else
        {
            sendNameIsCustom = true;
            sendName = trimmed;
        }
    }

    publishToHub();
    modelChanged.sendChangeMessage();
}

void TidalProcessor::requestLayer (int layer)
{
    hub->requestAssignment (getSendId(), juce::jlimit (0, kNumLayers, layer));
}

std::pair<int, juce::String> TidalProcessor::getAssignment() const
{
    const auto id = getSendId();

    for (const auto& v : hub->getVisualizers())
        for (int i = 0; i < kNumLayers; ++i)
            if (v.layerSendIds[(size_t) i] == id)
                return { i + 1, v.trackName };

    return { 0, {} };
}

//==============================================================================
void TidalProcessor::timerCallback()
{
    if (getMode() == Mode::visualizer)
        applyAssignments();

    publishToHub();
}

void TidalProcessor::applyAssignments()
{
    const auto requests = hub->getAssignmentsSince (assignmentsSeen);

    if (requests.empty())
        return;

    {
        const juce::ScopedLock sl (modelLock);

        for (const auto& r : requests)
        {
            assignmentsSeen = juce::jmax (assignmentsSeen.load(), r.seq);

            for (auto& s : sources)
                if (s.kind == "live" && s.input == "send" && s.sendId == r.sendId)
                    s = {};

            if (r.layer >= 1 && r.layer <= kNumLayers)
                sources[(size_t) r.layer - 1] = { "live", "send", r.sendId };
        }
    }

    ++sourcesVersion;
}

void TidalProcessor::publishToHub()
{
    const juce::ScopedLock pl (publishLock);
    juce::String signature;
    Mode m;
    SendInfo send;
    VisualizerInfo vis;

    {
        const juce::ScopedLock sl (modelLock);
        m = mode;
        signature << (m == Mode::send ? "S|" : "V|") << sendId << "|" << sendName << "|" << trackName;

        for (int i = 0; i < kNumLayers; ++i)
        {
            const auto& s = sources[(size_t) i];
            signature << "|" << sourceSignature (s);
            vis.layerSendIds[(size_t) i] = (s.kind == "live" && s.input == "send") ? s.sendId : juce::String();
        }

        send.instanceId = instanceId;
        send.sendId = sendId;
        send.name = sendName;
        send.trackName = trackName;
        vis.instanceId = instanceId;
        vis.trackName = trackName;
    }

    if (signature == publishedSignature)
        return;

    publishedSignature = signature;
    send.source = mainSource;

    if (m == Mode::send)
    {
        hub->setVisualizer (instanceId, nullptr);
        hub->setSend (instanceId, &send);
    }
    else
    {
        hub->setSend (instanceId, nullptr);
        hub->setVisualizer (instanceId, &vis);
    }

    modelChanged.sendChangeMessage();
}

//==============================================================================
void TidalProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    juce::XmlElement root ("TIDAL");

    {
        const juce::ScopedLock sl (modelLock);
        root.setAttribute ("version", 1);
        root.setAttribute ("mode", mode == Mode::send ? "send" : "visualizer");
        root.setAttribute ("sendId", sendId);
        root.setAttribute ("sendName", sendName);
        root.setAttribute ("sendNameCustom", sendNameIsCustom);
        root.setAttribute ("editorW", editorWidth.load());
        root.setAttribute ("editorH", editorHeight.load());

        root.createNewChildElement ("UI")->addTextElement (uiState);

        for (int i = 0; i < kNumLayers; ++i)
        {
            const auto& s = sources[(size_t) i];
            auto* e = root.createNewChildElement ("Source");
            e->setAttribute ("index", i);
            e->setAttribute ("kind", s.kind);
            e->setAttribute ("input", s.input);
            e->setAttribute ("sendId", s.sendId);

            const auto& m = midi[(size_t) i];
            if (m.data.getSize() > 0)
            {
                auto* me = root.createNewChildElement ("Midi");
                me->setAttribute ("index", i);
                me->setAttribute ("name", m.name);
                me->addTextElement (m.data.toBase64Encoding());
            }
        }

        for (int i = 0; i < kNumImages; ++i)
        {
            const auto& img = images[(size_t) i];
            if (img.data.getSize() > 0)
            {
                auto* ie = root.createNewChildElement ("Image");
                ie->setAttribute ("slot", i);
                ie->setAttribute ("name", img.name);
                ie->setAttribute ("mime", img.mime);
                ie->addTextElement (img.data.toBase64Encoding());
            }
        }

        for (int i = 0; i <= kSoundtrackSlot; ++i)
        {
            const auto& a = audio[(size_t) i];
            if (a.path.isNotEmpty())
            {
                auto* ae = root.createNewChildElement ("Audio");
                ae->setAttribute ("index", i);
                ae->setAttribute ("path", a.path);
                ae->setAttribute ("offset", a.offset);
            }
        }
    }

    copyXmlToBinary (root, destData);
}

void TidalProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    const auto xml = getXmlFromBinary (data, sizeInBytes);

    if (xml == nullptr || ! xml->hasTagName ("TIDAL"))
        return;

    const auto newMode = xml->getStringAttribute ("mode") == "send" ? Mode::send : Mode::visualizer;
    std::vector<std::tuple<int, juce::String, double>> audioToLoad;

    {
        const juce::ScopedLock sl (modelLock);

        if (const auto id = xml->getStringAttribute ("sendId"); id.isNotEmpty())
            sendId = id;

        sendNameIsCustom = xml->getBoolAttribute ("sendNameCustom", false);
        if (const auto name = xml->getStringAttribute ("sendName"); name.isNotEmpty())
            sendName = name;

        editorWidth = juce::jlimit (720, 4000, xml->getIntAttribute ("editorW", 1280));
        editorHeight = juce::jlimit (480, 3000, xml->getIntAttribute ("editorH", 780));

        if (auto* ui = xml->getChildByName ("UI"))
            uiState = ui->getAllSubText();

        sources = {};
        midi = {};

        for (auto* e : xml->getChildWithTagNameIterator ("Source"))
        {
            const auto i = e->getIntAttribute ("index", -1);
            if (isValidLayer (i))
                sources[(size_t) i] = { e->getStringAttribute ("kind", "empty"), e->getStringAttribute ("input"), e->getStringAttribute ("sendId") };
        }

        for (auto* e : xml->getChildWithTagNameIterator ("Midi"))
        {
            const auto i = e->getIntAttribute ("index", -1);
            juce::MemoryBlock block;
            if (isValidLayer (i) && block.fromBase64Encoding (e->getAllSubText().trim()))
                midi[(size_t) i] = { e->getStringAttribute ("name"), block };
        }

        for (auto* e : xml->getChildWithTagNameIterator ("Audio"))
        {
            const auto i = e->getIntAttribute ("index", -1);
            if (i >= 0 && i <= kSoundtrackSlot)
                audioToLoad.emplace_back (i, e->getStringAttribute ("path"), e->getDoubleAttribute ("offset", 0.0));
        }

        for (auto& img : images)
            img = {};
        for (auto* e : xml->getChildWithTagNameIterator ("Image"))
        {
            const auto i = e->getIntAttribute ("slot", -1);
            juce::MemoryBlock block;
            if (i >= 0 && i < kNumImages && block.fromBase64Encoding (e->getAllSubText().trim()) && block.getSize() <= kMaxImageBytes)
                images[(size_t) i] = { e->getStringAttribute ("name"), e->getStringAttribute ("mime", "image/png"), block };
        }
    }

    ++imagesVersion;

    ++sourcesVersion;
    ++uiStateVersion;
    uiStateWriter = 0;

    for (int i = 0; i <= kSoundtrackSlot; ++i)
        clearAudioFile (i);

    for (const auto& [slot, path, offset] : audioToLoad)
    {
        if (! juce::File::isAbsolutePath (path))
            continue;

        loadAudioFile (slot, juce::File (path), nullptr);
        setAudioOffset (slot, offset);
    }

    mainSource->capturePcm = newMode == Mode::visualizer;
    sidechainSource->enabled = newMode == Mode::visualizer;
    {
        const juce::ScopedLock sl (modelLock);
        mode = newMode;
    }

    assignmentsSeen = hub->getAssignmentSeq();
    {
        const juce::ScopedLock pl (publishLock);
        publishedSignature.clear();
    }
    publishToHub();
    modelChanged.sendChangeMessage();
}

} // namespace tidal

//==============================================================================
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new tidal::TidalProcessor();
}
