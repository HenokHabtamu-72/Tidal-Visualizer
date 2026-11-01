// Runs TIDAL's analysis on an audio file, the way the plug-in does for audio layers:
//   tidal_analyse <audio file> <output prefix>
// Writes <prefix>.tdlf (the field, in the plug-in's /api/field packet format), <prefix>.bass
// (float32 bass envelope) and <prefix>.png (a picture of the spectrogram for checking the look).

#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_graphics/juce_graphics.h>
#include <juce_events/juce_events.h>
#include "AudioFileAnalysis.h"

using namespace tidal;

int main (int argc, char** argv)
{
    juce::ScopedJuceInitialiser_GUI init;
    if (argc < 3)
    {
        std::printf ("usage: tidal_analyse <audio file> <output prefix>\n");
        return 2;
    }

    const auto cwd = juce::File::getCurrentWorkingDirectory();
    const auto input = cwd.getChildFile (argv[1]);
    const auto prefix = cwd.getChildFile (argv[2]).getFullPathName();

    CaptureStore store;
    const auto info = analyseAudioFile (input, store, true, true, nullptr);
    if (! info.ok)
    {
        std::printf ("error: %s\n", info.error.toRawUTF8());
        return 1;
    }

    const auto cols = store.getNumColumns();
    std::vector<uint8_t> rows ((size_t) cols * kColumnBytes);
    store.readColumns (0, cols, rows.data());
    const auto onsets = store.readOnsets();

    // Packet: "TDL1" | u32 json length | json | pad to 4 | rows
    juce::String json;
    json << "{\"key\":\"file\",\"cols\":" << cols << ",\"bands\":" << kBands << ",\"rate\":" << kColsPerSec
         << ",\"extent\":" << store.getExtentSeconds() << ",\"onsets\":[";
    for (size_t i = 0; i < onsets.size(); ++i)
        json << (i ? "," : "") << juce::String (onsets[i], 4);
    json << "]}";

    juce::MemoryOutputStream out;
    out.write ("TDL1", 4);
    const auto utf8 = json.toUTF8();
    const auto length = (int) std::strlen (utf8.getAddress());
    out.writeInt (length);
    out.write (utf8.getAddress(), (size_t) length);
    while (out.getPosition() % 4 != 0)
        out.writeByte (' ');
    out.write (rows.data(), rows.size());
    juce::File (prefix + ".tdlf").replaceWithData (out.getData(), out.getDataSize());

    std::vector<float> bass ((size_t) store.getNumBass());
    store.readBass (0, (int) bass.size(), bass.data());
    juce::File (prefix + ".bass").replaceWithData (bass.data(), bass.size() * sizeof (float));

    // Picture: time across, pitch up; landscape in white, traces in orange, onsets in cyan.
    juce::Image image (juce::Image::RGB, juce::jmax (1, cols), kBands, true);
    for (int c = 0; c < cols; ++c)
    {
        for (int b = 0; b < kBands; ++b)
        {
            const auto* px = rows.data() + (size_t) c * kColumnBytes + (size_t) b * 4;
            const auto land = px[0] / 255.0f, onset = px[2] / 255.0f, trace = px[3] / 255.0f;
            const auto r = juce::jlimit (0.0f, 1.0f, land + trace * 0.9f);
            const auto g = juce::jlimit (0.0f, 1.0f, land + trace * 0.35f + onset * 0.6f);
            const auto bl = juce::jlimit (0.0f, 1.0f, land + onset * 0.9f);
            image.setPixelAt (c, kBands - 1 - b, juce::Colour::fromFloatRGBA (r, g, bl, 1.0f));
        }
    }
    juce::FileOutputStream png (juce::File (prefix + ".png"));
    png.setPosition (0);
    png.truncate();
    juce::PNGImageFormat().writeImageToStream (image, png);

    std::printf ("%s: %.2f s, %d columns, %d onsets, first sound %.3f s\n", input.getFileName().toRawUTF8(), info.duration, cols,
                 (int) onsets.size() / 3, info.firstSound);
    return 0;
}
