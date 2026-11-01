#include "CaptureStore.h"

namespace tidal
{

void CaptureStore::writeColumn (int column, const ColumnFrame& frame)
{
    if (column < 0 || column >= kMaxColumns)
        return;

    const juce::ScopedLock sl (lock);
    const auto chunk = (size_t) (column / kColChunk);
    const auto slot = column % kColChunk;

    if (columns.size() <= chunk)
        columns.resize (chunk + 1);

    if (columns[chunk] == nullptr)
        columns[chunk] = std::make_unique<ColumnChunk>();   // value-initialised: zeroed

    auto& c = *columns[chunk];
    std::memcpy (c.data + slot * kColumnBytes, frame.rgba, (size_t) kColumnBytes);
    c.onset[slot * 2] = frame.onsetStrength;
    c.onset[slot * 2 + 1] = frame.onsetPitch;
    c.written[slot] = 1;
    numColumns = juce::jmax (numColumns, column + 1);
    ++changeCount;
}

void CaptureStore::writeBass (int index, float value)
{
    if (index < 0 || index >= (int) (kMaxSongSeconds * kEnvRate))
        return;

    const juce::ScopedLock sl (lock);
    const auto chunk = (size_t) (index / kBassChunk);

    if (bass.size() <= chunk)
        bass.resize (chunk + 1);

    if (bass[chunk] == nullptr)
        bass[chunk] = std::make_unique<float[]> ((size_t) kBassChunk);

    bass[chunk][(size_t) (index % kBassChunk)] = value;
    numBass = juce::jmax (numBass, index + 1);
    ++changeCount;
}

void CaptureStore::writePcm (juce::int64 firstFrame, const float* left, const float* right, int numFrames, double sampleRate)
{
    if (sampleRate <= 0.0 || numFrames <= 0)
        return;

    const juce::ScopedLock sl (lock);

    if (! juce::exactlyEqual (pcmRate, sampleRate))
    {
        pcm.clear();
        numPcm = 0;
        pcmRate = sampleRate;
    }

    const auto limit = (juce::int64) (kMaxSongSeconds * sampleRate);

    for (int i = 0; i < numFrames; ++i)
    {
        const auto f = firstFrame + i;

        if (f < 0 || f >= limit)
            continue;

        const auto chunk = (size_t) (f / kPcmChunk);

        if (pcm.size() <= chunk)
            pcm.resize (chunk + 1);

        if (pcm[chunk] == nullptr)
            pcm[chunk] = std::make_unique<int16_t[]> ((size_t) kPcmChunk * 2);

        const auto toInt = [] (float x) { return (int16_t) juce::jlimit (-32768, 32767, juce::roundToInt (x * 32767.0f)); };
        auto* dst = pcm[chunk].get() + (size_t) (f % kPcmChunk) * 2;
        dst[0] = toInt (left[i]);
        dst[1] = toInt (right[i]);
        numPcm = juce::jmax (numPcm, f + 1);
    }

    ++changeCount;
}

void CaptureStore::clear()
{
    const juce::ScopedLock sl (lock);
    columns.clear();
    bass.clear();
    pcm.clear();
    numColumns = numBass = 0;
    numPcm = 0;
    pcmRate = 0.0;
    ++changeCount;
}

int CaptureStore::getNumColumns() const
{
    const juce::ScopedLock sl (lock);
    return numColumns;
}

double CaptureStore::getExtentSeconds() const
{
    const juce::ScopedLock sl (lock);
    auto extent = (double) numColumns / kColsPerSec;
    extent = juce::jmax (extent, (double) numBass / kEnvRate);

    if (pcmRate > 0.0)
        extent = juce::jmax (extent, (double) numPcm / pcmRate);

    return extent;
}

void CaptureStore::readColumns (int c0, int c1, uint8_t* dest) const
{
    const juce::ScopedLock sl (lock);

    for (int c = c0; c < c1; ++c, dest += kColumnBytes)
    {
        const auto chunk = (size_t) (c / kColChunk);

        if (c < 0 || chunk >= columns.size() || columns[chunk] == nullptr)
        {
            std::memset (dest, 0, (size_t) kColumnBytes);
            continue;
        }

        std::memcpy (dest, columns[chunk]->data + (c % kColChunk) * kColumnBytes, (size_t) kColumnBytes);
    }
}

std::vector<float> CaptureStore::readOnsets() const
{
    return readOnsets (0, getNumColumns());
}

std::vector<float> CaptureStore::readOnsets (int c0, int c1) const
{
    const juce::ScopedLock sl (lock);
    std::vector<float> out;
    c0 = juce::jmax (0, c0);
    c1 = juce::jmin (c1, numColumns);

    for (int c = c0; c < c1; ++c)
    {
        const auto chunk = (size_t) (c / kColChunk);

        if (chunk >= columns.size() || columns[chunk] == nullptr)
        {
            c = (int) (chunk + 1) * kColChunk - 1;   // skip the whole missing chunk
            continue;
        }

        const auto slot = c % kColChunk;
        const auto strength = columns[chunk]->onset[slot * 2];

        if (strength > 0.0f && columns[chunk]->written[slot] != 0)
        {
            out.push_back ((float) c / (float) kColsPerSec);
            out.push_back (columns[chunk]->onset[slot * 2 + 1]);
            out.push_back (strength);
        }
    }

    return out;
}

int CaptureStore::getNumBass() const
{
    const juce::ScopedLock sl (lock);
    return numBass;
}

void CaptureStore::readBass (int i0, int i1, float* dest) const
{
    const juce::ScopedLock sl (lock);

    for (int i = i0; i < i1; ++i)
    {
        const auto chunk = (size_t) (i / kBassChunk);
        *dest++ = (i < 0 || chunk >= bass.size() || bass[chunk] == nullptr) ? 0.0f : bass[chunk][(size_t) (i % kBassChunk)];
    }
}

double CaptureStore::getPcmSampleRate() const
{
    const juce::ScopedLock sl (lock);
    return pcmRate;
}

juce::int64 CaptureStore::getNumPcmFrames() const
{
    const juce::ScopedLock sl (lock);
    return numPcm;
}

void CaptureStore::readPcm (juce::int64 start, int numFrames, int16_t* dest) const
{
    const juce::ScopedLock sl (lock);

    for (int i = 0; i < numFrames; ++i, dest += 2)
    {
        const auto f = start + i;
        const auto chunk = (size_t) (f / kPcmChunk);

        if (f < 0 || chunk >= pcm.size() || pcm[chunk] == nullptr)
        {
            dest[0] = dest[1] = 0;
            continue;
        }

        const auto* src = pcm[chunk].get() + (size_t) (f % kPcmChunk) * 2;
        dest[0] = src[0];
        dest[1] = src[1];
    }
}

} // namespace tidal
