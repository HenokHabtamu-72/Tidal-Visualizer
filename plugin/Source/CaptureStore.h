#pragma once

#include <juce_core/juce_core.h>
#include "SpectralAnalyzer.h"

namespace tidal
{

/**
    Song-time-indexed analysis of one audio source: spectrogram columns (with their onsets), the
    bass envelope and, optionally, the audio itself (16-bit stereo, for a video soundtrack).

    Storage is chunked, so only the stretches of the song that were actually played use memory.
    One thread writes at a time (the hub thread, or a file-analysis job); any thread may read.
*/
class CaptureStore
{
public:
    CaptureStore() = default;

    //==============================================================================
    void writeColumn (int column, const ColumnFrame& frame);
    void writeBass (int index, float value);
    void writePcm (juce::int64 firstFrame, const float* left, const float* right, int numFrames, double sampleRate);
    void clear();

    //==============================================================================
    /** One past the last column ever written (0 when empty). */
    int getNumColumns() const;
    /** Seconds of song covered by any written column, bass value or audio frame. */
    double getExtentSeconds() const;
    bool hasColumns() const    { return getNumColumns() > 0; }

    /** Copies columns [c0, c1) as RGBA rows (kColumnBytes each); unwritten columns are zero. */
    void readColumns (int c0, int c1, uint8_t* dest) const;
    /** Onsets as (time seconds, pitch, strength) triples, in time order. */
    std::vector<float> readOnsets() const;
    /** Onsets found in columns [c0, c1). */
    std::vector<float> readOnsets (int c0, int c1) const;

    int getNumBass() const;
    void readBass (int i0, int i1, float* dest) const;

    double getPcmSampleRate() const;
    juce::int64 getNumPcmFrames() const;
    /** Interleaved stereo int16; frames never written read as silence. */
    void readPcm (juce::int64 start, int numFrames, int16_t* dest) const;

    /** Changes on every write: a cheap way to notice new data. */
    juce::uint32 getChangeCount() const noexcept   { return changeCount.load(); }

private:
    static constexpr int kColChunk = 256;
    static constexpr int kBassChunk = 4096;
    static constexpr int kPcmChunk = 1 << 16;

    struct ColumnChunk
    {
        uint8_t data[kColChunk * kColumnBytes];
        float onset[kColChunk * 2];
        uint8_t written[kColChunk];
    };

    std::vector<std::unique_ptr<ColumnChunk>> columns;
    std::vector<std::unique_ptr<float[]>> bass;
    std::vector<std::unique_ptr<int16_t[]>> pcm;
    int numColumns = 0, numBass = 0;
    juce::int64 numPcm = 0;
    double pcmRate = 0.0;
    std::atomic<juce::uint32> changeCount { 0 };
    mutable juce::CriticalSection lock;

    JUCE_DECLARE_NON_COPYABLE (CaptureStore)
};

} // namespace tidal
