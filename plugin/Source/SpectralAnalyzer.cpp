#include "SpectralAnalyzer.h"

namespace tidal
{

namespace
{
    // Fixed level scale: kFloorDb → 0, kTopDb → 1 (after the tilt below).
    constexpr float kFloorDb = -72.0f;
    constexpr float kTopDb   = -8.0f;
    // dB per octave around 1 kHz, so the highs of a typical mix read next to its bass.
    constexpr float kTiltDbPerOctave = 1.5f;
    // Triangular band filters, ± this many semitones wide (bands are half a semitone apart).
    constexpr float kHalfWidth = 0.75f;

    inline float clamp01 (float x) noexcept    { return x < 0.0f ? 0.0f : (x > 1.0f ? 1.0f : x); }
    inline uint8_t toByte (float x) noexcept   { return (uint8_t) juce::roundToInt (clamp01 (x) * 255.0f); }
    inline float pitchToHz (float p) noexcept  { return 440.0f * std::pow (2.0f, (p - 69.0f) / 12.0f); }
}

float SpectralAnalyzer::levelForDb (float db) noexcept
{
    const auto v = clamp01 ((db - kFloorDb) / (kTopDb - kFloorDb));
    // Square law: the floor between partials stays low, loud partials become peaks.
    return v * v;
}

void SpectralAnalyzer::prepare (double sampleRate)
{
    sr = sampleRate > 1000.0 ? sampleRate : 44100.0;

    // ~85 ms windows at any rate (4096 at 44.1/48 kHz, 8192 at 88.2/96 kHz…).
    fftOrder = 10;
    while ((1 << fftOrder) < (int) (sr * 0.085) && fftOrder < 15)
        ++fftOrder;

    fftSize = 1 << fftOrder;
    hop = juce::jmax (1, juce::roundToInt (sr / (double) kColsPerSec));
    fft = std::make_unique<juce::dsp::FFT> (fftOrder);

    window.resize ((size_t) fftSize);
    for (int i = 0; i < fftSize; ++i)
        window[(size_t) i] = 0.5f - 0.5f * std::cos (juce::MathConstants<float>::twoPi * (float) i / (float) fftSize);

    ring.assign ((size_t) fftSize, 0.0f);
    fftBuf.assign ((size_t) fftSize * 2, 0.0f);

    // Band filters.
    bands.assign ((size_t) kBands, {});
    weights.clear();
    const auto binHz = (float) (sr / fftSize);
    const auto nyquist = (float) (sr * 0.5);

    for (int b = 0; b < kBands; ++b)
    {
        auto& band = bands[(size_t) b];
        const auto p = bandPitch (b);
        const auto fc = pitchToHz (p);
        band.tiltDb = juce::jlimit (-10.0f, 10.0f, kTiltDbPerOctave * std::log2 (fc / 1000.0f));

        if (fc >= nyquist * 0.98f)
        {
            band.aboveNyquist = true;
            continue;
        }

        const auto lo = pitchToHz (p - kHalfWidth), hi = pitchToHz (p + kHalfWidth);
        const auto kLo = juce::jmax (1, (int) std::ceil (lo / binHz));
        const auto kHi = juce::jmin (fftSize / 2 - 1, (int) std::floor (hi / binHz));

        if (kHi - kLo + 1 >= 3)
        {
            band.first = kLo;
            band.count = kHi - kLo + 1;
            band.weightOffset = (int) weights.size();

            for (int k = kLo; k <= kHi; ++k)
            {
                const auto semis = 12.0f * std::abs (std::log2 (((float) k * binHz) / fc));
                weights.push_back (juce::jmax (0.0f, 1.0f - semis / kHalfWidth));
            }
        }
        else
        {
            const auto kc = fc / binHz;
            band.interpolate = true;
            band.k0 = juce::jlimit (0, fftSize / 2 - 1, (int) std::floor (kc));
            band.frac = kc - (float) band.k0;
        }
    }

    reset();
}

void SpectralAnalyzer::reset() noexcept
{
    std::fill (ring.begin(), ring.end(), 0.0f);
    writePos = 0;
    sinceHop = 0;
    level.fill (0.0f);
    prevLevel.fill (0.0f);
    land.fill (0.0f);
    live.fill (0.0f);
    fluxHistory.fill (0.0f);
    fluxIndex = 0;
    framesSinceOnset = 1000;
    prevFlux = 0.0f;
}

void SpectralAnalyzer::computeFrame() noexcept
{
    for (int i = 0; i < fftSize; ++i)
        fftBuf[(size_t) i] = ring[(size_t) ((writePos + i) & (fftSize - 1))] * window[(size_t) i];

    std::fill (fftBuf.begin() + fftSize, fftBuf.end(), 0.0f);
    fft->performFrequencyOnlyForwardTransform (fftBuf.data(), true);

    // A full-scale sine peaks at fftSize / 4 with a Hann window.
    const auto norm = 4.0f / (float) fftSize;

    for (int b = 0; b < kBands; ++b)
    {
        const auto& band = bands[(size_t) b];
        float amp = 0.0f;

        if (band.aboveNyquist)
        {
            level[(size_t) b] = 0.0f;
            continue;
        }

        if (band.interpolate)
        {
            const auto a0 = fftBuf[(size_t) band.k0] * norm;
            const auto a1 = fftBuf[(size_t) band.k0 + 1] * norm;
            amp = (a0 + (a1 - a0) * band.frac) * 1.2f;
        }
        else
        {
            float power = 0.0f;
            for (int j = 0; j < band.count; ++j)
            {
                const auto a = fftBuf[(size_t) (band.first + j)] * norm;
                power += weights[(size_t) (band.weightOffset + j)] * a * a;
            }
            amp = std::sqrt (power);
        }

        const auto db = 20.0f * std::log10 (amp + 1.0e-9f) + band.tiltDb;
        level[(size_t) b] = levelForDb (db);
    }

    // Spectral flux: how much each band rose since the last frame.
    float flux = 0.0f, bestRise = 0.0f;
    int bestBand = 0, counted = 0;

    for (int b = 0; b < kBands; ++b)
    {
        const auto rise = level[(size_t) b] - prevLevel[(size_t) b];

        if (bandPitch (b) < 128.0f)
        {
            flux += juce::jmax (0.0f, rise);
            ++counted;
        }

        if (rise > bestRise)
        {
            bestRise = rise;
            bestBand = b;
        }
    }

    flux /= (float) juce::jmax (1, counted);

    float mean = 0.0f;
    for (auto f : fluxHistory)
        mean += f;
    mean /= (float) fluxHistory.size();

    fluxHistory[(size_t) fluxIndex] = flux;
    fluxIndex = (fluxIndex + 1) % (int) fluxHistory.size();

    frame.onsetStrength = 0.0f;
    frame.onsetPitch = 0.0f;
    ++framesSinceOnset;

    const auto threshold = mean * 1.6f + 0.006f;

    if (flux > threshold && flux >= prevFlux && framesSinceOnset >= 3)
    {
        frame.onsetStrength = juce::jlimit (0.15f, 1.0f, (flux - mean) / (mean * 2.0f + 0.02f));
        frame.onsetPitch = bandPitch (bestBand);
        framesSinceOnset = 0;
    }

    prevFlux = flux;

    // Landscape (R): rises fast, falls slowly, so notes leave ridges; live (G) follows closely.
    for (int b = 0; b < kBands; ++b)
    {
        const auto v = level[(size_t) b];
        auto& l = land[(size_t) b];
        auto& g = live[(size_t) b];
        l += (v - l) * (v > l ? 0.6f : 0.16f);
        g += (v - g) * (v > g ? 0.95f : 0.5f);
    }

    // Blur across frequency: 5 taps for the landscape, 3 for the live swell.
    for (int b = 0; b < kBands; ++b)
    {
        const auto at = [] (const std::array<float, kBands>& a, int i) { return a[(size_t) juce::jlimit (0, kBands - 1, i)]; };
        tmp[(size_t) b]  = (at (land, b - 2) + 4.0f * at (land, b - 1) + 6.0f * at (land, b) + 4.0f * at (land, b + 1) + at (land, b + 2)) / 16.0f;
        tmp2[(size_t) b] = (at (live, b - 1) + 2.0f * at (live, b) + at (live, b + 1)) / 4.0f;
    }

    auto* out = frame.rgba;

    for (int b = 0; b < kBands; ++b)
    {
        const auto v = level[(size_t) b];

        // Traces (A): spectral peaks that stand ~5 dB clear of their surroundings.
        float trace = 0.0f;
        if (b >= 2 && b < kBands - 2 && v > 0.22f)
        {
            const auto isPeak = v >= level[(size_t) b - 1] && v >= level[(size_t) b + 1]
                             && v >= level[(size_t) b - 2] && v >= level[(size_t) b + 2];
            const auto lo = juce::jmin (level[(size_t) juce::jmax (0, b - 4)], level[(size_t) juce::jmin (kBands - 1, b + 4)]);
            if (isPeak && v - lo > 0.07f)
                trace = juce::jmin (1.0f, 0.35f + v);
        }

        out[b * 4 + 0] = toByte (tmp[(size_t) b]);
        out[b * 4 + 1] = toByte (tmp2[(size_t) b]);
        // Onset marks only where a band clearly jumps (a hit, a new note), not on every flicker.
        out[b * 4 + 2] = toByte ((v - prevLevel[(size_t) b] - 0.04f) * 3.0f);
        out[b * 4 + 3] = toByte (trace);
    }

    // Give each trace a little width so it survives texture filtering.
    for (int b = 1; b < kBands - 1; ++b)
    {
        const auto t = out[b * 4 + 3];
        if (t > 0)
        {
            const auto half = (uint8_t) (t / 2);
            out[(b - 1) * 4 + 3] = juce::jmax (out[(b - 1) * 4 + 3], half);
            out[(b + 1) * 4 + 3] = juce::jmax (out[(b + 1) * 4 + 3], half);
            ++b; // the neighbour just written is not a peak itself
        }
    }

    prevLevel = level;
}

//==============================================================================
void BassTracker::prepare (double sampleRate) noexcept
{
    const auto rate = sampleRate > 1000.0 ? sampleRate : 44100.0;
    coeff = 1.0 - std::exp (-juce::MathConstants<double>::twoPi * 150.0 / rate);
    windowLength = juce::jmax (1, juce::roundToInt (rate / kEnvRate));
    reset();
}

void BassTracker::reset() noexcept
{
    y1 = y2 = sum = 0.0;
    count = 0;
}

} // namespace tidal
