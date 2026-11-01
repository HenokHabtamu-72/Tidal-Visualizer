#include "AudioFileAnalysis.h"

namespace tidal
{

juce::AudioFormatManager& getAudioFormats()
{
    // Registered once; afterwards only read (createReaderFor), which is safe from any thread.
    struct Formats
    {
        Formats()   { manager.registerBasicFormats(); }
        juce::AudioFormatManager manager;
    };

    static Formats formats;
    return formats.manager;
}

bool isAudioFileName (const juce::String& name)
{
    static const juce::StringArray extensions { "wav", "wave", "aif", "aiff", "aifc", "flac", "ogg", "oga", "mp3", "m4a", "aac", "caf", "wma" };
    return extensions.contains (name.fromLastOccurrenceOf (".", false, false).toLowerCase());
}

AudioFileInfo analyseAudioFile (const juce::File& file, CaptureStore& store, bool withColumns, bool withBass,
                                const std::function<bool()>& shouldStop)
{
    AudioFileInfo info;

    if (! file.existsAsFile())
    {
        info.error = "File not found: " + file.getFullPathName();
        return info;
    }

    info.fileSize = file.getSize();
    std::unique_ptr<juce::AudioFormatReader> reader (getAudioFormats().createReaderFor (file));

    if (reader == nullptr)
    {
        info.error = "Can't read \"" + file.getFileName() + "\". Use WAV, AIFF, FLAC, MP3 or OGG.";
        return info;
    }

    if (reader->sampleRate <= 0.0 || reader->lengthInSamples <= 0)
    {
        info.error = "\"" + file.getFileName() + "\" has no audio.";
        return info;
    }

    if ((double) reader->lengthInSamples / reader->sampleRate > kMaxSongSeconds)
    {
        info.error = "\"" + file.getFileName() + "\" is longer than 30 minutes.";
        return info;
    }

    info.sampleRate = reader->sampleRate;
    info.channels = (int) reader->numChannels;
    info.duration = (double) reader->lengthInSamples / reader->sampleRate;

    SpectralAnalyzer analyzer;
    BassTracker bass;
    analyzer.prepare (reader->sampleRate);
    bass.prepare (reader->sampleRate);

    constexpr int block = 8192;
    juce::AudioBuffer<float> buffer ((int) juce::jmax (1u, juce::jmin (2u, reader->numChannels)), block);
    std::vector<float> mono ((size_t) block);
    const auto threshold = std::pow (10.0f, -40.0f / 20.0f);
    bool foundSound = false;
    const auto halfWindow = analyzer.getWindowSize() * 0.5;
    const auto bassHalf = reader->sampleRate / kEnvRate * 0.5;

    for (juce::int64 pos = 0; pos < reader->lengthInSamples; pos += block)
    {
        if (shouldStop != nullptr && shouldStop())
        {
            info.error = "cancelled";
            return info;
        }

        const auto n = (int) juce::jmin ((juce::int64) block, reader->lengthInSamples - pos);
        buffer.clear();
        reader->read (&buffer, 0, n, pos, true, buffer.getNumChannels() > 1);

        const auto* l = buffer.getReadPointer (0);
        const auto* r = buffer.getReadPointer (buffer.getNumChannels() > 1 ? 1 : 0);

        for (int i = 0; i < n; ++i)
        {
            mono[(size_t) i] = 0.5f * (l[i] + r[i]);

            if (! foundSound && (std::abs (l[i]) > threshold || std::abs (r[i]) > threshold))
            {
                foundSound = true;
                info.firstSound = (double) (pos + i) / reader->sampleRate;
            }
        }

        const auto blockTime = (double) pos / reader->sampleRate;

        if (withColumns)
        {
            int last = -1;
            analyzer.push (mono.data(), n, [&] (int end, const ColumnFrame& frame)
            {
                const auto centre = blockTime + ((double) end - halfWindow) / reader->sampleRate;
                auto column = juce::roundToInt (centre * kColsPerSec);
                const auto expected = store.getNumColumns();
                if (std::abs (column - expected) <= 1)
                    column = expected;
                if (column >= 0)
                    store.writeColumn (column, frame);
                last = column;
            });
            juce::ignoreUnused (last);
        }

        if (withBass)
        {
            bass.push (mono.data(), n, [&] (int end, float value)
            {
                const auto centre = blockTime + ((double) end - bassHalf) / reader->sampleRate;
                store.writeBass (juce::roundToInt (centre * kEnvRate), value);
            });
        }
    }

    // Flush the analysis window so the last ~85 ms reach the terrain too.
    if (withColumns)
    {
        std::fill (mono.begin(), mono.end(), 0.0f);
        const auto tailTime = (double) reader->lengthInSamples / reader->sampleRate;
        const auto tail = analyzer.getWindowSize();
        analyzer.push (mono.data(), juce::jmin (tail, block), [&] (int end, const ColumnFrame& frame)
        {
            const auto centre = tailTime + ((double) end - halfWindow) / reader->sampleRate;
            if (centre <= tailTime + 0.05)
            {
                auto column = juce::roundToInt (centre * kColsPerSec);
                const auto expected = store.getNumColumns();
                if (std::abs (column - expected) <= 1)
                    column = expected;
                store.writeColumn (column, frame);
            }
        });
    }

    info.ok = true;
    return info;
}

} // namespace tidal
