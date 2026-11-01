#pragma once

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_events/juce_events.h>
#include <juce_graphics/juce_graphics.h>
#include "CaptureStore.h"

namespace tidal
{

class Hub;

/** Where a block of audio sits on the host's timeline. */
struct BlockTiming
{
    double songTime = 0.0;      // seconds, host timeline, first sample of the block
    double sampleRate = 44100.0;
    bool playing = false;
    bool nonRealtime = false;   // offline bounce: the audio thread may wait for the FIFO
};

/**
    One audio stream feeding TIDAL — a visualizer's own input or sidechain, or a Send on a track.

    The audio thread only measures levels and copies samples into a lock-free FIFO. The hub thread
    drains it, analyses the audio and writes the results into `capture`, indexed by song time.
*/
class SourceHandle
{
public:
    explicit SourceHandle (juce::uint32 serialNumber) : serial (serialNumber) {}

    juce::uint32 getSerial() const noexcept  { return serial; }

    //==============================================================================
    /** Audio thread. Never allocates; waits for FIFO space only during an offline bounce. */
    void processAudio (const float* const* channels, int numChannels, int numFrames, const BlockTiming& timing) noexcept;

    /** Hub thread: analyses everything queued. Returns true if there was work. */
    bool drain (Hub& hub);

    //==============================================================================
    /** Also keep the audio itself (for a video soundtrack) — the visualizer's main input does. */
    std::atomic<bool> capturePcm { false };
    /** Queue audio at all (a Send's or visualizer's unused sidechain doesn't). */
    std::atomic<bool> enabled { true };

    CaptureStore capture;

    float getRms (int channel) const noexcept    { return rms[juce::jlimit (0, 1, channel)].load(); }
    float getPeak (int channel) const noexcept   { return peak[juce::jlimit (0, 1, channel)].load(); }
    float getLatestBass() const noexcept         { return latestBass.load(); }
    double getLatestSongTime() const noexcept    { return latestSongTime.load(); }

    //==============================================================================
    /** "Record live": everything that passes while recording, in wall-clock order. */
    void setLiveRecording (bool shouldRecord);
    bool isLiveRecording() const noexcept        { return liveRecording.load(); }
    CaptureStore& getLiveRecording() noexcept    { return liveRec; }

private:
    struct BlockDesc
    {
        double songTime = 0.0, sampleRate = 44100.0;
        int numFrames = 0;
        bool playing = false, discontinuity = false;
    };

    static constexpr int kFifoFrames = 1 << 18;
    static constexpr int kMaxBlock = 8192;

    bool pushChunk (const float* left, const float* right, int numFrames, const BlockTiming& timing) noexcept;
    void analyseBlock (const BlockDesc& d, const float* left, const float* right, Hub& hub);

    const juce::uint32 serial;

    juce::AbstractFifo sampleFifo { kFifoFrames };
    std::vector<float> fifoL = std::vector<float> ((size_t) kFifoFrames), fifoR = std::vector<float> ((size_t) kFifoFrames);
    juce::AbstractFifo descFifo { 1024 };
    std::vector<BlockDesc> descs = std::vector<BlockDesc> (1024);
    std::atomic<bool> pendingDiscontinuity { true };

    std::atomic<float> rms[2] {}, peak[2] {};
    std::atomic<float> latestBass { 0.0f };
    std::atomic<double> latestSongTime { 0.0 };
    std::atomic<bool> liveRecording { false };

    // hub thread only
    SpectralAnalyzer analyzer;
    BassTracker bassTracker;
    double analysisRate = 0.0, expectedTime = -1.0;
    int lastColumn = -1;
    juce::int64 liveRecFrames = 0;
    std::vector<float> scratchL = std::vector<float> ((size_t) kMaxBlock), scratchR = std::vector<float> ((size_t) kMaxBlock),
                       mono = std::vector<float> ((size_t) kMaxBlock);
    CaptureStore liveRec;

    JUCE_DECLARE_NON_COPYABLE (SourceHandle)
};

//==============================================================================
/** A Send instance as other instances see it. */
struct SendInfo
{
    juce::String instanceId, sendId, name, trackName;
    juce::Colour colour;
    std::shared_ptr<SourceHandle> source;
};

/** A visualizer instance as Sends see it (which layer listens to which Send). */
struct VisualizerInfo
{
    juce::String instanceId, trackName;
    std::array<juce::String, kNumLayers> layerSendIds;
};

struct AssignmentRequest
{
    juce::uint64 seq = 0;
    juce::String sendId;
    int layer = 0;   // 1–8, or 0 to unassign
};

/**
    Shared by every TIDAL instance in the process (hold it with juce::SharedResourcePointer<Hub>).

    Runs the analysis thread for all sources, keeps the update log the UIs poll for new
    spectrogram columns, and the registry that lets a visualizer find the Sends on other tracks.
*/
class Hub : private juce::Thread
{
public:
    Hub();
    ~Hub() override;

    //==============================================================================
    std::shared_ptr<SourceHandle> createSource();
    void removeSource (const std::shared_ptr<SourceHandle>& source);
    std::shared_ptr<SourceHandle> findSource (juce::uint32 serial) const;

    //==============================================================================
    /** Hub thread: a column was written. */
    void logUpdate (juce::uint32 serial, int column);
    juce::uint64 getUpdateSeq() const;
    /** Updates after `since`, as (serial, column). Returns false if `since` fell out of the log. */
    bool collectUpdates (juce::uint64 since, std::vector<std::pair<juce::uint32, int>>& out, juce::uint64& latest) const;

    //==============================================================================
    void setSend (const juce::String& instanceId, const SendInfo* info);   // nullptr removes
    void setVisualizer (const juce::String& instanceId, const VisualizerInfo* info);
    std::vector<SendInfo> getSends() const;
    std::vector<VisualizerInfo> getVisualizers() const;
    std::shared_ptr<SourceHandle> findSendSource (const juce::String& sendId) const;
    juce::String findSendName (const juce::String& sendId) const;
    int countVisualizers() const;
    juce::uint32 getRegistryVersion() const noexcept  { return registryVersion.load(); }
    juce::String makeUniqueSendName (const juce::String& excludingInstanceId) const;

    void requestAssignment (const juce::String& sendId, int layer);
    std::vector<AssignmentRequest> getAssignmentsSince (juce::uint64 seq) const;
    juce::uint64 getAssignmentSeq() const;

    //==============================================================================
    juce::ThreadPool& getJobPool() noexcept   { return jobs; }

private:
    void run() override;

    mutable juce::CriticalSection sourcesLock;
    std::vector<std::shared_ptr<SourceHandle>> sources;
    juce::uint32 nextSerial = 1;

    struct Entry { juce::uint64 seq; juce::uint32 serial; int column; };
    static constexpr int kLogSize = 1 << 15;
    mutable juce::CriticalSection logLock;
    std::vector<Entry> log = std::vector<Entry> ((size_t) kLogSize);
    juce::uint64 seq = 0;

    mutable juce::CriticalSection registryLock;
    std::map<juce::String, SendInfo> sends;
    std::map<juce::String, VisualizerInfo> visualizers;
    std::vector<AssignmentRequest> assignments;
    juce::uint64 assignmentSeq = 0;
    std::atomic<juce::uint32> registryVersion { 1 };

    juce::ThreadPool jobs { juce::ThreadPoolOptions{}.withThreadName ("TIDAL files").withNumberOfThreads (2) };

    JUCE_DECLARE_NON_COPYABLE (Hub)
};

} // namespace tidal
