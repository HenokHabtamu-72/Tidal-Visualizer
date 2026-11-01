#include "Hub.h"

namespace tidal
{

//==============================================================================
void SourceHandle::processAudio (const float* const* channels, int numChannels, int numFrames, const BlockTiming& timing) noexcept
{
    if (numChannels <= 0 || numFrames <= 0 || channels == nullptr || channels[0] == nullptr)
        return;

    const auto* left = channels[0];
    const auto* right = numChannels > 1 && channels[1] != nullptr ? channels[1] : channels[0];

    // Meters: block RMS and a peak that falls ~20 dB/s, read by the UIs.
    float sum[2] = {}, pk[2] = {};
    for (int i = 0; i < numFrames; ++i)
    {
        const auto l = left[i], r = right[i];
        sum[0] += l * l;
        sum[1] += r * r;
        pk[0] = juce::jmax (pk[0], std::abs (l));
        pk[1] = juce::jmax (pk[1], std::abs (r));
    }

    const auto fall = std::pow (0.1f, (float) numFrames / (float) juce::jmax (1.0, timing.sampleRate));
    for (int c = 0; c < 2; ++c)
    {
        rms[c].store (std::sqrt (sum[c] / (float) numFrames));
        peak[c].store (juce::jmax (pk[c], peak[c].load() * fall));
    }

    if (! enabled.load() || ! (timing.playing || liveRecording.load()))
    {
        pendingDiscontinuity.store (true);
        return;
    }

    for (int offset = 0; offset < numFrames; offset += kMaxBlock)
    {
        auto chunk = timing;
        chunk.songTime += (double) offset / juce::jmax (1.0, timing.sampleRate);
        const auto n = juce::jmin (kMaxBlock, numFrames - offset);

        if (! pushChunk (left + offset, right + offset, n, chunk))
        {
            pendingDiscontinuity.store (true);
            return;
        }
    }
}

bool SourceHandle::pushChunk (const float* left, const float* right, int numFrames, const BlockTiming& timing) noexcept
{
    const auto hasSpace = [&] { return sampleFifo.getFreeSpace() >= numFrames && descFifo.getFreeSpace() >= 1; };

    if (! hasSpace())
    {
        // Real time: drop the block (the hub has fallen behind). Offline bounce: wait for it,
        // so a bounced song is captured completely.
        if (! timing.nonRealtime)
            return false;

        for (int tries = 0; tries < 4000 && ! hasSpace(); ++tries)
            juce::Thread::sleep (1);

        if (! hasSpace())
            return false;
    }

    {
        const auto scope = sampleFifo.write (numFrames);
        if (scope.blockSize1 > 0)
        {
            std::memcpy (fifoL.data() + scope.startIndex1, left, sizeof (float) * (size_t) scope.blockSize1);
            std::memcpy (fifoR.data() + scope.startIndex1, right, sizeof (float) * (size_t) scope.blockSize1);
        }
        if (scope.blockSize2 > 0)
        {
            std::memcpy (fifoL.data() + scope.startIndex2, left + scope.blockSize1, sizeof (float) * (size_t) scope.blockSize2);
            std::memcpy (fifoR.data() + scope.startIndex2, right + scope.blockSize1, sizeof (float) * (size_t) scope.blockSize2);
        }
    }

    {
        const auto scope = descFifo.write (1);
        auto& d = descs[(size_t) (scope.blockSize1 > 0 ? scope.startIndex1 : scope.startIndex2)];
        d.songTime = timing.songTime;
        d.sampleRate = timing.sampleRate;
        d.numFrames = numFrames;
        d.playing = timing.playing;
        d.discontinuity = pendingDiscontinuity.exchange (false);
    }

    return true;
}

bool SourceHandle::drain (Hub& hub)
{
    bool didWork = false;

    while (descFifo.getNumReady() > 0)
    {
        BlockDesc d;
        {
            const auto scope = descFifo.read (1);
            d = descs[(size_t) (scope.blockSize1 > 0 ? scope.startIndex1 : scope.startIndex2)];
        }

        const auto n = juce::jlimit (0, kMaxBlock, d.numFrames);
        {
            const auto scope = sampleFifo.read (n);
            if (scope.blockSize1 > 0)
            {
                std::memcpy (scratchL.data(), fifoL.data() + scope.startIndex1, sizeof (float) * (size_t) scope.blockSize1);
                std::memcpy (scratchR.data(), fifoR.data() + scope.startIndex1, sizeof (float) * (size_t) scope.blockSize1);
            }
            if (scope.blockSize2 > 0)
            {
                std::memcpy (scratchL.data() + scope.blockSize1, fifoL.data() + scope.startIndex2, sizeof (float) * (size_t) scope.blockSize2);
                std::memcpy (scratchR.data() + scope.blockSize1, fifoR.data() + scope.startIndex2, sizeof (float) * (size_t) scope.blockSize2);
            }
        }

        d.numFrames = n;
        analyseBlock (d, scratchL.data(), scratchR.data(), hub);
        didWork = true;
    }

    return didWork;
}

void SourceHandle::analyseBlock (const BlockDesc& d, const float* left, const float* right, Hub& hub)
{
    const auto n = d.numFrames;

    if (n <= 0)
        return;

    if (liveRecording.load())
    {
        liveRec.writePcm (liveRecFrames, left, right, n, d.sampleRate);
        liveRecFrames += n;
    }

    if (! d.playing)
    {
        expectedTime = -1.0;
        return;
    }

    if (! juce::exactlyEqual (d.sampleRate, analysisRate))
    {
        analysisRate = d.sampleRate;
        analyzer.prepare (analysisRate);
        bassTracker.prepare (analysisRate);
        expectedTime = -1.0;
    }

    // A jump on the timeline (seek, loop, a dropped block): start the analysis afresh there.
    const auto tolerance = juce::jmax (0.05, 2.0 * n / analysisRate);
    if (d.discontinuity || expectedTime < 0.0 || std::abs (d.songTime - expectedTime) > tolerance)
    {
        analyzer.reset();
        bassTracker.reset();
        lastColumn = -1;
    }

    expectedTime = d.songTime + n / analysisRate;
    latestSongTime.store (expectedTime);

    for (int i = 0; i < n; ++i)
        mono[(size_t) i] = 0.5f * (left[i] + right[i]);

    const auto halfWindow = analyzer.getWindowSize() * 0.5;

    analyzer.push (mono.data(), n, [&] (int end, const ColumnFrame& frame)
    {
        const auto centre = d.songTime + ((double) end - halfWindow) / analysisRate;
        auto column = juce::roundToInt (centre * kColsPerSec);

        // Steady playback advances exactly one column per hop; rounding must not skip or repeat.
        if (lastColumn >= 0 && std::abs (column - (lastColumn + 1)) <= 1)
            column = lastColumn + 1;

        lastColumn = column;

        if (column >= 0)
        {
            capture.writeColumn (column, frame);
            hub.logUpdate (serial, column);
        }
    });

    const auto bassHalf = analysisRate / kEnvRate * 0.5;

    bassTracker.push (mono.data(), n, [&] (int end, float value)
    {
        const auto centre = d.songTime + ((double) end - bassHalf) / analysisRate;
        capture.writeBass (juce::roundToInt (centre * kEnvRate), value);
        latestBass.store (value);
    });

    if (capturePcm.load())
        capture.writePcm ((juce::int64) std::llround (d.songTime * analysisRate), left, right, n, analysisRate);
}

void SourceHandle::setLiveRecording (bool shouldRecord)
{
    if (shouldRecord)
    {
        // The hub thread owns liveRecFrames; it is only reset while recording is off and the
        // queue holds no recorded blocks (the UI waits for "stop" before reading).
        liveRec.clear();
        liveRecFrames = 0;
    }

    liveRecording.store (shouldRecord);
}

//==============================================================================
Hub::Hub() : juce::Thread ("TIDAL analysis")
{
    startThread (juce::Thread::Priority::normal);
}

Hub::~Hub()
{
    stopThread (2000);
    jobs.removeAllJobs (true, 4000);
}

std::shared_ptr<SourceHandle> Hub::createSource()
{
    const juce::ScopedLock sl (sourcesLock);
    auto s = std::make_shared<SourceHandle> (nextSerial++);
    sources.push_back (s);
    return s;
}

void Hub::removeSource (const std::shared_ptr<SourceHandle>& source)
{
    const juce::ScopedLock sl (sourcesLock);
    sources.erase (std::remove (sources.begin(), sources.end(), source), sources.end());
}

std::shared_ptr<SourceHandle> Hub::findSource (juce::uint32 serial) const
{
    const juce::ScopedLock sl (sourcesLock);
    for (auto& s : sources)
        if (s->getSerial() == serial)
            return s;
    return {};
}

void Hub::run()
{
    while (! threadShouldExit())
    {
        std::vector<std::shared_ptr<SourceHandle>> snapshot;
        {
            const juce::ScopedLock sl (sourcesLock);
            snapshot = sources;
        }

        bool didWork = false;
        for (auto& s : snapshot)
            didWork = s->drain (*this) || didWork;

        if (! didWork)
            wait (4);
    }
}

//==============================================================================
void Hub::logUpdate (juce::uint32 serial, int column)
{
    const juce::ScopedLock sl (logLock);
    ++seq;
    log[(size_t) (seq % kLogSize)] = { seq, serial, column };
}

juce::uint64 Hub::getUpdateSeq() const
{
    const juce::ScopedLock sl (logLock);
    return seq;
}

bool Hub::collectUpdates (juce::uint64 since, std::vector<std::pair<juce::uint32, int>>& out, juce::uint64& latest) const
{
    const juce::ScopedLock sl (logLock);
    latest = seq;

    if (since > seq)
        return false;   // a different hub (e.g. after a reload): start over

    if (seq - since >= (juce::uint64) kLogSize)
        return false;

    for (auto s = since + 1; s <= seq; ++s)
    {
        const auto& e = log[(size_t) (s % kLogSize)];
        out.emplace_back (e.serial, e.column);
    }

    return true;
}

//==============================================================================
void Hub::setSend (const juce::String& instanceId, const SendInfo* info)
{
    {
        const juce::ScopedLock sl (registryLock);
        if (info != nullptr)
            sends[instanceId] = *info;
        else
            sends.erase (instanceId);
    }
    ++registryVersion;
}

void Hub::setVisualizer (const juce::String& instanceId, const VisualizerInfo* info)
{
    {
        const juce::ScopedLock sl (registryLock);
        if (info != nullptr)
            visualizers[instanceId] = *info;
        else
            visualizers.erase (instanceId);
    }
    ++registryVersion;
}

std::vector<SendInfo> Hub::getSends() const
{
    const juce::ScopedLock sl (registryLock);
    std::vector<SendInfo> out;
    for (auto& [id, s] : sends)
        out.push_back (s);
    std::sort (out.begin(), out.end(), [] (const SendInfo& a, const SendInfo& b) { return a.name.compareNatural (b.name) < 0; });
    return out;
}

std::vector<VisualizerInfo> Hub::getVisualizers() const
{
    const juce::ScopedLock sl (registryLock);
    std::vector<VisualizerInfo> out;
    for (auto& [id, v] : visualizers)
        out.push_back (v);
    return out;
}

std::shared_ptr<SourceHandle> Hub::findSendSource (const juce::String& sendId) const
{
    const juce::ScopedLock sl (registryLock);
    for (auto& [id, s] : sends)
        if (s.sendId == sendId)
            return s.source;
    return {};
}

juce::String Hub::findSendName (const juce::String& sendId) const
{
    const juce::ScopedLock sl (registryLock);
    for (auto& [id, s] : sends)
        if (s.sendId == sendId)
            return s.name;
    return {};
}

int Hub::countVisualizers() const
{
    const juce::ScopedLock sl (registryLock);
    return (int) visualizers.size();
}

juce::String Hub::makeUniqueSendName (const juce::String& excludingInstanceId) const
{
    const juce::ScopedLock sl (registryLock);
    for (int n = 1;; ++n)
    {
        const auto name = "Send " + juce::String (n);
        bool taken = false;
        for (auto& [id, s] : sends)
            taken = taken || (id != excludingInstanceId && s.name == name);
        if (! taken)
            return name;
    }
}

void Hub::requestAssignment (const juce::String& sendId, int layer)
{
    {
        const juce::ScopedLock sl (registryLock);
        assignments.push_back ({ ++assignmentSeq, sendId, layer });
        if (assignments.size() > 64)
            assignments.erase (assignments.begin(), assignments.begin() + 32);
    }
    ++registryVersion;
}

std::vector<AssignmentRequest> Hub::getAssignmentsSince (juce::uint64 since) const
{
    const juce::ScopedLock sl (registryLock);
    std::vector<AssignmentRequest> out;
    for (auto& a : assignments)
        if (a.seq > since)
            out.push_back (a);
    return out;
}

juce::uint64 Hub::getAssignmentSeq() const
{
    const juce::ScopedLock sl (registryLock);
    return assignmentSeq;
}

} // namespace tidal
