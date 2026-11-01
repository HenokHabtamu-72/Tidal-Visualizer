#pragma once

#include <juce_dsp/juce_dsp.h>
#include "TidalConstants.h"

namespace tidal
{

/** One analysed slice of audio: kBands × RGBA bytes, plus the onset found in it (if any). */
struct ColumnFrame
{
    uint8_t rgba[kColumnBytes] {};
    float onsetStrength = 0.0f;   // 0 = no onset in this column
    float onsetPitch = 0.0f;      // MIDI pitch of the strongest rising band
};

/**
    Short-time spectrum → log-frequency bands → the four terrain channels (see TidalConstants.h).

    Frames are produced every 1/kColsPerSec seconds from a Hann-windowed FFT of ~85 ms, so bass
    notes are resolved while drum hits stay sharp. Levels use a fixed dBFS scale (with a gentle
    upward tilt so cymbals read next to the bass), so the same audio always draws the same terrain,
    whether it was captured live, during an offline bounce or read from a file.
*/
class SpectralAnalyzer
{
public:
    void prepare (double sampleRate);
    void reset() noexcept;

    double getSampleRate() const noexcept   { return sr; }
    int getHop() const noexcept             { return hop; }
    int getWindowSize() const noexcept      { return fftSize; }

    /** Feeds mono samples. After each hop calls onFrame (endOffset, frame), where endOffset is the
        index in `mono` one past the newest sample of the analysed window. */
    template <typename Fn>
    void push (const float* mono, int n, Fn&& onFrame)
    {
        for (int i = 0; i < n; ++i)
        {
            ring[(size_t) writePos] = mono[i];
            writePos = (writePos + 1) & (fftSize - 1);

            if (++sinceHop >= hop)
            {
                sinceHop = 0;
                computeFrame();
                onFrame (i + 1, frame);
            }
        }
    }

    /** Level (0–1) for an amplitude in a band, before smoothing. Exposed for tests. */
    static float levelForDb (float db) noexcept;

private:
    struct Band
    {
        int first = 0, count = 0, weightOffset = 0;   // power-sum over FFT bins
        bool interpolate = false;                     // narrow low bands: magnitude at the centre
        int k0 = 0;
        float frac = 0.0f;
        float tiltDb = 0.0f;
        bool aboveNyquist = false;
    };

    void computeFrame() noexcept;

    double sr = 44100.0;
    int fftOrder = 12, fftSize = 4096, hop = 1470;
    std::unique_ptr<juce::dsp::FFT> fft;
    std::vector<float> window, ring, fftBuf, weights;
    std::vector<Band> bands;
    int writePos = 0, sinceHop = 0;

    // per-band state
    std::array<float, kBands> level {}, prevLevel {}, land {}, live {}, tmp {}, tmp2 {};
    std::array<float, 48> fluxHistory {};
    int fluxIndex = 0, framesSinceOnset = 1000;
    float prevFlux = 0.0f;
    ColumnFrame frame;
};

/** Low end (two-pole low-pass at 150 Hz), RMS per 1/kEnvRate s: drives the scenery's shake. */
class BassTracker
{
public:
    void prepare (double sampleRate) noexcept;
    void reset() noexcept;

    template <typename Fn>
    void push (const float* mono, int n, Fn&& onValue)
    {
        for (int i = 0; i < n; ++i)
        {
            y1 += coeff * (mono[i] - y1);
            y2 += coeff * (y1 - y2);
            sum += y2 * y2;

            if (++count >= windowLength)
            {
                const auto rms = std::sqrt (sum / (double) count);
                onValue (i + 1, (float) juce::jmin (1.25, rms / reference));
                sum = 0.0;
                count = 0;
            }
        }
    }

private:
    double coeff = 0.0, y1 = 0.0, y2 = 0.0, sum = 0.0;
    int count = 0, windowLength = 441;
    static constexpr double reference = 0.22;
};

} // namespace tidal
