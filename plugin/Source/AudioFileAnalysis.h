#pragma once

#include <juce_audio_formats/juce_audio_formats.h>
#include "CaptureStore.h"

namespace tidal
{

struct AudioFileInfo
{
    bool ok = false;
    juce::String error;
    double duration = 0.0, sampleRate = 0.0, firstSound = 0.0;
    int channels = 0;
    juce::int64 fileSize = 0;
};

/** The audio formats TIDAL reads (WAV, AIFF, FLAC, Ogg, MP3; plus AAC/M4A/ALAC on macOS). */
juce::AudioFormatManager& getAudioFormats();

/** True for file names TIDAL treats as audio. */
bool isAudioFileName (const juce::String& name);

/**
    Decodes a file and writes its analysis into `store` by file time: spectrogram columns and
    onsets (`withColumns`) and the bass envelope (`withBass`). Also finds the first audible sample.
    `shouldStop` is polled between blocks so a replaced or removed file stops early.
*/
AudioFileInfo analyseAudioFile (const juce::File& file, CaptureStore& store, bool withColumns, bool withBass,
                                const std::function<bool()>& shouldStop);

} // namespace tidal
