#pragma once

#include <cstdint>

/*
    Values shared with the web UI (ui/src/lib/bridge/protocol.ts). Change both together.

    Audio layers are drawn from a song-time-indexed spectrogram: one "column" per 1/30 s, each with
    kBands log-frequency bands (two per semitone, so a band lines up with a MIDI pitch) and four
    channels that mirror the MIDI terrain field:

        R  landscape   smoothed level (the terrain)
        G  live        instantaneous level (the swell at the playhead)
        B  onsets      spectral flux (bright marks where sounds start)
        A  traces      spectral peaks (thin lines along harmonics, like note traces)
*/
namespace tidal
{
    constexpr int    kColsPerSec        = 30;
    constexpr int    kBands             = 240;
    constexpr int    kBandsPerSemitone  = 2;
    constexpr float  kPitchMin          = 16.0f;   // band 0 starts at MIDI pitch 16 (~20.6 Hz)
    constexpr int    kEnvRate           = 100;     // bass envelope samples per second
    constexpr double kMaxSongSeconds    = 30.0 * 60.0;
    constexpr int    kMaxColumns        = (int) (kMaxSongSeconds * kColsPerSec);
    constexpr int    kNumLayers         = 8;
    constexpr int    kColumnBytes       = kBands * 4;

    /** MIDI pitch at the centre of a band. */
    inline float bandPitch (int band) noexcept   { return kPitchMin + ((float) band + 0.5f) / (float) kBandsPerSemitone; }
}
