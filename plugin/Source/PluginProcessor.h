#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "Hub.h"
#include "AudioFileAnalysis.h"

namespace tidal
{

/**
    TIDAL never makes sound: audio passes through untouched. One plug-in, two modes:

    - Visualizer: the 3D view. Its own input (the master, when it sits there) is a layer source,
      its optional sidechain is another, and so is every Send in the session.
    - Send: put it on any mixer track to make that track available as a layer.

    The model below is the single source of truth for the web UI (which can be closed and reopened
    at any time) and for the project state saved by the host.
*/
class TidalProcessor final : public juce::AudioProcessor,
                             private juce::Timer
{
public:
    TidalProcessor();
    ~TidalProcessor() override;

    //==============================================================================
    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override                     { return true; }

    const juce::String getName() const override         { return JucePlugin_Name; }
    bool acceptsMidi() const override                   { return false; }
    bool producesMidi() const override                  { return false; }
    bool isMidiEffect() const override                  { return false; }
    double getTailLengthSeconds() const override        { return 0.0; }

    int getNumPrograms() override                       { return 1; }
    int getCurrentProgram() override                    { return 0; }
    void setCurrentProgram (int) override               {}
    const juce::String getProgramName (int) override    { return "Default"; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;
    void updateTrackProperties (const TrackProperties& properties) override;

    //==============================================================================
    enum class Mode { visualizer, send };
    Mode getMode() const;
    void setMode (Mode newMode);

    struct LayerSource
    {
        juce::String kind { "empty" };   // "empty" | "midi" | "live" | "audio"
        juce::String input;              // live: "main" | "sidechain" | "send"
        juce::String sendId;             // live + send
        bool operator== (const LayerSource& o) const { return kind == o.kind && input == o.input && sendId == o.sendId; }
    };

    std::array<LayerSource, kNumLayers> getSources() const;
    void setSource (int layer, const LayerSource& source);
    juce::uint32 getSourcesVersion() const noexcept     { return sourcesVersion.load(); }

    struct MidiFile { juce::String name; juce::MemoryBlock data; };
    void setMidi (int layer, const juce::String& name, const juce::MemoryBlock& data);
    void clearMidi (int layer);
    MidiFile getMidi (int layer) const;

    /** Your artwork (cover art in the scene) and logo (over videos), kept in the project. */
    struct Image { juce::String name, mime; juce::MemoryBlock data; };
    static constexpr int kNumImages = 2;   // 0: artwork, 1: logo
    static constexpr size_t kMaxImageBytes = 8 * 1024 * 1024;
    void setImage (int slot, const juce::String& name, const juce::String& mime, const juce::MemoryBlock& data);
    void clearImage (int slot);
    Image getImage (int slot) const;
    juce::uint32 getImagesVersion() const noexcept      { return imagesVersion.load(); }

    static constexpr int kSoundtrackSlot = kNumLayers;   // slots 0–7: a layer's audio file; 8: the export soundtrack
    using AudioDone = std::function<void (const juce::var& info)>;
    void loadAudioFile (int slot, const juce::File& file, AudioDone onDone);
    void clearAudioFile (int slot);
    void setAudioOffset (int slot, double seconds);
    juce::var getAudioSlotInfo (int slot) const;
    std::shared_ptr<CaptureStore> getAudioAnalysis (int slot) const;
    juce::File getAudioFile (int slot) const;
    juce::uint32 getAudioVersion() const noexcept       { return audioVersion.load(); }

    /** Web UI state (settings, looks, names…): owned by the UI, saved with the project. */
    juce::String getUiState() const;
    juce::uint32 getUiStateVersion() const noexcept     { return uiStateVersion.load(); }
    int getUiStateWriter() const noexcept               { return uiStateWriter.load(); }
    void setUiState (const juce::String& json, int writerView);

    //==============================================================================
    std::shared_ptr<SourceHandle> getMainSource() const noexcept        { return mainSource; }
    std::shared_ptr<SourceHandle> getSidechainSource() const noexcept   { return sidechainSource; }
    /** "main", "sidechain" or "send-<id>". */
    std::shared_ptr<SourceHandle> resolveSource (const juce::String& key) const;
    Hub& getHub() noexcept                                               { return *hub; }
    bool isSidechainActive() const;

    struct HostState
    {
        bool valid = false, playing = false, looping = false, nonRealtime = false;
        double time = 0.0, ppq = 0.0, bpm = 0.0, sampleRate = 0.0, loopStart = 0.0, loopEnd = 0.0;
        double wallMs = 0.0;
        int sigNum = 4, sigDen = 4, blockSize = 0;
    };
    HostState getHostState() const;

    juce::String getInstanceId() const                  { return instanceId; }
    juce::String getTrackName() const;
    juce::String getHostName() const;

    //==============================================================================
    // Send mode
    juce::String getSendId() const;
    juce::String getSendName() const;
    void setSendName (const juce::String& name);
    /** Asks the visualizer(s) to listen to this Send on a layer (1–8), or nowhere (0). */
    void requestLayer (int layer);
    /** Which layer of which visualizer listens to this Send, e.g. { 3, "Master" }; layer 0 = none. */
    std::pair<int, juce::String> getAssignment() const;

    /** Fires (on the message thread) when the mode, name or assignment changes. */
    juce::ChangeBroadcaster modelChanged;

    //==============================================================================
    std::atomic<int> editorWidth { 1280 }, editorHeight { 780 };
    /** The full-screen window is open (the editor's own view pauses meanwhile). */
    std::atomic<bool> cinemaOpen { false };
    std::atomic<bool> cinemaReady { false };   // the full-screen window's page has started

    static juce::File getAppDataFolder();

private:
    void timerCallback() override;
    void publishToHub();
    void applyAssignments();
    juce::String defaultSendName() const;
    juce::String makeId() const;

    juce::SharedResourcePointer<Hub> hub;
    std::shared_ptr<SourceHandle> mainSource, sidechainSource;
    const juce::String instanceId;

    mutable juce::CriticalSection modelLock;
    Mode mode = Mode::visualizer;
    std::array<LayerSource, kNumLayers> sources;
    std::array<MidiFile, kNumLayers> midi;
    std::array<Image, kNumImages> images;
    std::atomic<juce::uint32> imagesVersion { 1 };
    juce::String uiState;
    std::atomic<juce::uint32> sourcesVersion { 1 }, uiStateVersion { 1 }, audioVersion { 1 };
    std::atomic<int> uiStateWriter { 0 };

    struct AudioSlot
    {
        juce::String path, name, status { "empty" }, error;
        double offset = 0.0;
        AudioFileInfo info;
        std::shared_ptr<CaptureStore> analysis;
        juce::uint32 generation = 0;
        std::shared_ptr<std::atomic<bool>> cancel;
    };
    std::array<AudioSlot, kNumLayers + 1> audio;
    juce::uint32 audioGeneration = 0;

    juce::String sendId, sendName, trackName;
    bool sendNameIsCustom = false;
    std::atomic<juce::uint64> assignmentsSeen { 0 };
    juce::CriticalSection publishLock;
    juce::String publishedSignature;

    mutable juce::SpinLock hostLock;
    HostState host;

    std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (TidalProcessor)
};

} // namespace tidal
