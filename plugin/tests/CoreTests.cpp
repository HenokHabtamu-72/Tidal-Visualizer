// Unit tests for TIDAL's analysis core: spectrum bands, onsets, bass, the capture store and the
// hub's song-time placement. Run: tidal_core_tests (exit code 0 = all passed).

#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_events/juce_events.h>
#include "SpectralAnalyzer.h"
#include "CaptureStore.h"
#include "Hub.h"
#include "AudioFileAnalysis.h"

using namespace tidal;

static int failures = 0, checks = 0;

#define CHECK(cond, ...)                                                                    \
    do {                                                                                    \
        ++checks;                                                                           \
        if (! (cond)) {                                                                     \
            ++failures;                                                                     \
            std::printf ("FAIL %s:%d  %s  ", __FILE__, __LINE__, #cond);                   \
            std::printf (__VA_ARGS__);                                                      \
            std::printf ("\n");                                                             \
        }                                                                                   \
    } while (false)

static std::vector<float> sine (double hz, double seconds, double sr, float amp)
{
    std::vector<float> out ((size_t) (seconds * sr));
    for (size_t i = 0; i < out.size(); ++i)
        out[i] = amp * (float) std::sin (juce::MathConstants<double>::twoPi * hz * (double) i / sr);
    return out;
}

static int peakBand (const ColumnFrame& f, int channel)
{
    int best = 0;
    for (int b = 1; b < kBands; ++b)
        if (f.rgba[b * 4 + channel] > f.rgba[best * 4 + channel])
            best = b;
    return best;
}

static float hzToPitch (double hz)  { return (float) (69.0 + 12.0 * std::log2 (hz / 440.0)); }

//==============================================================================
static void testBandsFollowPitch()
{
    for (const double sr : { 44100.0, 48000.0, 96000.0 })
    {
        for (const double hz : { 55.0, 110.0, 440.0, 1000.0, 3520.0, 8000.0 })
        {
            SpectralAnalyzer a;
            a.prepare (sr);
            const auto x = sine (hz, 1.0, sr, 0.5f);
            ColumnFrame last;
            int frames = 0;
            a.push (x.data(), (int) x.size(), [&] (int, const ColumnFrame& f) { last = f; ++frames; });

            CHECK (std::abs (frames - kColsPerSec) <= 1, "sr %.0f: %d frames in 1 s", sr, frames);
            const auto band = peakBand (last, 1);
            const auto pitch = bandPitch (band);
            CHECK (std::abs (pitch - hzToPitch (hz)) <= 0.75f, "sr %.0f hz %.0f: peak at pitch %.2f, expected %.2f", sr, hz, pitch, hzToPitch (hz));
            CHECK (last.rgba[band * 4 + 1] > 120, "sr %.0f hz %.0f: level %d too low", sr, hz, last.rgba[band * 4 + 1]);

            // Far from the tone, the spectrum is quiet.
            const auto far = juce::jlimit (0, kBands - 1, band + (band < kBands / 2 ? 60 : -60));
            CHECK (last.rgba[far * 4 + 1] < 40, "sr %.0f hz %.0f: leakage %d at band %d", sr, hz, last.rgba[far * 4 + 1], far);
            // A steady tone draws a trace line along its pitch.
            CHECK (last.rgba[band * 4 + 3] > 0 || last.rgba[(band - 1) * 4 + 3] > 0 || last.rgba[(band + 1) * 4 + 3] > 0,
                   "sr %.0f hz %.0f: no trace", sr, hz);
        }
    }
}

static void testLoudnessOrdering()
{
    SpectralAnalyzer a;
    a.prepare (48000.0);
    auto measure = [&] (float amp)
    {
        a.reset();
        const auto x = sine (440.0, 0.5, 48000.0, amp);
        ColumnFrame last;
        a.push (x.data(), (int) x.size(), [&] (int, const ColumnFrame& f) { last = f; });
        return last.rgba[peakBand (last, 1) * 4 + 1];
    };
    const auto loud = measure (0.8f), mid = measure (0.1f), quiet = measure (0.01f);
    CHECK (loud > mid && mid > quiet, "levels %d %d %d not ordered", loud, mid, quiet);
    CHECK (SpectralAnalyzer::levelForDb (-200.0f) == 0.0f, "floor");
    CHECK (SpectralAnalyzer::levelForDb (10.0f) == 1.0f, "ceiling");
}

static void testSilenceIsFlat()
{
    SpectralAnalyzer a;
    a.prepare (44100.0);
    std::vector<float> x (44100, 0.0f);
    bool allZero = true, onset = false;
    a.push (x.data(), (int) x.size(), [&] (int, const ColumnFrame& f)
    {
        for (auto v : f.rgba)
            allZero = allZero && v == 0;
        onset = onset || f.onsetStrength > 0.0f;
    });
    CHECK (allZero, "silence produced terrain");
    CHECK (! onset, "silence produced an onset");
}

static void testOnsets()
{
    const double sr = 48000.0;
    std::vector<float> x ((size_t) (sr * 4.0), 0.0f);
    juce::Random rng (7);
    for (int hit = 0; hit < 8; ++hit)
    {
        const auto at = (size_t) ((0.25 + hit * 0.5) * sr);
        for (size_t i = 0; i < (size_t) (0.06 * sr); ++i)
            x[at + i] = (rng.nextFloat() * 2.0f - 1.0f) * 0.7f * std::exp (-(float) i / (float) (0.015 * sr));
    }

    SpectralAnalyzer a;
    a.prepare (sr);
    std::vector<double> times;
    a.push (x.data(), (int) x.size(), [&] (int end, const ColumnFrame& f)
    {
        if (f.onsetStrength > 0.0f)
            times.push_back (((double) end - a.getWindowSize() * 0.5) / sr);
    });

    CHECK (times.size() == 8, "%d onsets for 8 hits", (int) times.size());
    for (size_t k = 0; k < juce::jmin<size_t> (8, times.size()); ++k)
        CHECK (std::abs (times[k] - (0.25 + (double) k * 0.5)) < 0.08, "onset %d at %.3f", (int) k, times[k]);
}

static void testBass()
{
    const double sr = 44100.0;
    auto level = [&] (double hz)
    {
        BassTracker b;
        b.prepare (sr);
        const auto x = sine (hz, 1.0, sr, 0.5f);
        float last = 0.0f;
        int values = 0;
        b.push (x.data(), (int) x.size(), [&] (int, float v) { last = v; ++values; });
        CHECK (std::abs (values - kEnvRate) <= 1, "%d bass values in 1 s", values);
        return last;
    };
    const auto low = level (55.0), high = level (5000.0);
    CHECK (low > 0.8f, "55 Hz bass %.3f", low);
    CHECK (high < 0.02f, "5 kHz bass %.3f", high);
}

//==============================================================================
static void testCaptureStore()
{
    CaptureStore s;
    CHECK (s.getNumColumns() == 0 && s.getExtentSeconds() == 0.0, "empty");

    ColumnFrame f;
    for (int i = 0; i < kColumnBytes; ++i)
        f.rgba[i] = (uint8_t) (i & 0xff);
    f.onsetStrength = 0.5f;
    f.onsetPitch = 60.0f;

    s.writeColumn (255, f);
    s.writeColumn (256, f);   // across a chunk boundary
    s.writeColumn (-1, f);    // ignored
    s.writeColumn (kMaxColumns, f);
    CHECK (s.getNumColumns() == 257, "columns %d", s.getNumColumns());

    std::vector<uint8_t> out ((size_t) 4 * kColumnBytes);
    s.readColumns (254, 258, out.data());
    CHECK (out[0] == 0 && out[kColumnBytes - 1] == 0, "unwritten column not zero");
    CHECK (std::memcmp (out.data() + kColumnBytes, f.rgba, (size_t) kColumnBytes) == 0, "column 255 differs");
    CHECK (std::memcmp (out.data() + 2 * kColumnBytes, f.rgba, (size_t) kColumnBytes) == 0, "column 256 differs");

    const auto onsets = s.readOnsets();
    CHECK (onsets.size() == 6, "onsets %d", (int) onsets.size());
    if (onsets.size() == 6)
        CHECK (std::abs (onsets[0] - 255.0f / kColsPerSec) < 1e-4f && onsets[1] == 60.0f && onsets[2] == 0.5f, "onset values");
    CHECK (s.readOnsets (256, 257).size() == 3, "ranged onsets");

    s.writeBass (5, 0.7f);
    std::vector<float> bass (8);
    s.readBass (0, 8, bass.data());
    CHECK (bass[5] == 0.7f && bass[4] == 0.0f, "bass");

    std::vector<float> l (1000), r (1000);
    for (int i = 0; i < 1000; ++i) { l[(size_t) i] = 0.5f; r[(size_t) i] = -0.25f; }
    s.writePcm (65530, l.data(), r.data(), 1000, 48000.0);   // across a chunk boundary
    std::vector<int16_t> pcm (2 * 1010);
    s.readPcm (65525, 1010, pcm.data());
    CHECK (pcm[0] == 0 && pcm[10] == 16384 && pcm[11] == -8192, "pcm %d %d %d", pcm[0], pcm[10], pcm[11]);
    CHECK (s.getNumPcmFrames() == 66530, "pcm frames");
    CHECK (std::abs (s.getExtentSeconds() - juce::jmax (257.0 / kColsPerSec, 66530.0 / 48000.0)) < 1e-6, "extent %.4f", s.getExtentSeconds());

    s.writePcm (0, l.data(), r.data(), 10, 44100.0);   // a new rate starts over
    CHECK (s.getNumPcmFrames() == 10 && s.getPcmSampleRate() == 44100.0, "rate change");

    s.clear();
    CHECK (s.getNumColumns() == 0 && s.getNumBass() == 0 && s.getNumPcmFrames() == 0, "clear");
}

//==============================================================================
/** Feeds a source the way the audio thread does, block by block, with the host's song time. */
static void feed (SourceHandle& src, const std::vector<float>& x, double songStart, double sr, int block, bool playing)
{
    for (size_t at = 0; at < x.size(); at += (size_t) block)
    {
        const auto n = (int) juce::jmin ((size_t) block, x.size() - at);
        const float* chans[2] = { x.data() + at, x.data() + at };
        BlockTiming t;
        t.songTime = songStart + (double) at / sr;
        t.sampleRate = sr;
        t.playing = playing;
        t.nonRealtime = true; // lets the test push faster than real time without drops
        src.processAudio (chans, 2, n, t);
    }
}

static bool waitFor (const std::function<bool()>& done, int ms = 4000)
{
    for (int i = 0; i < ms / 5 && ! done(); ++i)
        juce::Thread::sleep (5);
    return done();
}

static void testHubPlacesAudioBySongTime()
{
    Hub hub;
    auto src = hub.createSource();
    src->capturePcm = true;
    const double sr = 48000.0;
    const auto x = sine (220.0, 2.0, sr, 0.5f);
    const auto seq0 = hub.getUpdateSeq();

    feed (*src, x, 10.0, sr, 512, true);   // the DAW plays from 0:10
    CHECK (waitFor ([&] { return src->capture.getNumColumns() >= 359; }), "columns %d", src->capture.getNumColumns());

    // Columns land between 10 s and 12 s of song time.
    std::vector<uint8_t> col ((size_t) kColumnBytes);
    src->capture.readColumns (290, 291, col.data());
    bool emptyBefore = true;
    for (auto v : col) emptyBefore = emptyBefore && v == 0;
    CHECK (emptyBefore, "data before the playhead started");
    src->capture.readColumns (330, 331, col.data());
    ColumnFrame f;
    std::memcpy (f.rgba, col.data(), (size_t) kColumnBytes);
    CHECK (std::abs (bandPitch (peakBand (f, 1)) - hzToPitch (220.0)) < 0.75f, "pitch at 11 s");

    // The audio itself sits at the same song time.
    std::vector<int16_t> pcm (2 * 10);
    src->capture.readPcm ((juce::int64) (10.5 * sr), 10, pcm.data());
    bool nonZero = false;
    for (auto v : pcm) nonZero = nonZero || v != 0;
    CHECK (nonZero, "pcm missing at 10.5 s");
    src->capture.readPcm ((juce::int64) (9.0 * sr), 10, pcm.data());
    bool zero = true;
    for (auto v : pcm) zero = zero && v == 0;
    CHECK (zero, "pcm before the start");

    // The UI's update log lists the new columns.
    std::vector<std::pair<juce::uint32, int>> updates;
    juce::uint64 latest = 0;
    CHECK (hub.collectUpdates (seq0, updates, latest), "log");
    CHECK (updates.size() >= 59, "updates %d", (int) updates.size());
    CHECK (! updates.empty() && updates.front().first == src->getSerial(), "serial");
    std::vector<std::pair<juce::uint32, int>> none;
    CHECK (! hub.collectUpdates (latest + 5, none, latest), "future seq must reset");

    // Stopped: nothing is written. Bass envelope exists for the played part.
    const auto before = src->capture.getChangeCount();
    feed (*src, x, 30.0, sr, 512, false);
    juce::Thread::sleep (100);
    CHECK (src->capture.getChangeCount() == before, "wrote while stopped");
    CHECK (src->capture.getNumBass() >= 1190, "bass %d", src->capture.getNumBass());

    // A seek back: the earlier stretch is re-recorded (overwritten), nothing else grows.
    const auto silence = std::vector<float> ((size_t) sr, 0.0f);
    feed (*src, silence, 10.0, sr, 256, true);
    CHECK (waitFor ([&]
    {
        src->capture.readColumns (310, 311, col.data());
        for (auto v : col) if (v != 0) return false;
        return true;
    }), "re-record did not overwrite");
    CHECK (src->capture.getNumColumns() < 365, "grew on re-record: %d", src->capture.getNumColumns());

    hub.removeSource (src);
}

static void testLiveRecording()
{
    Hub hub;
    auto src = hub.createSource();
    src->setLiveRecording (true);
    const double sr = 44100.0;
    const auto x = sine (330.0, 0.5, sr, 0.3f);
    feed (*src, x, 0.0, sr, 441, false);   // records even while the DAW is stopped
    CHECK (waitFor ([&] { return src->getLiveRecording().getNumPcmFrames() >= (juce::int64) x.size(); }), "live rec %lld",
           (long long) src->getLiveRecording().getNumPcmFrames());
    src->setLiveRecording (false);
    CHECK (src->capture.getNumColumns() == 0, "stopped DAW must not capture columns");
    hub.removeSource (src);
}

static void testAudioFileAnalysis()
{
    const auto file = juce::File::createTempFile (".wav");
    {
        juce::WavAudioFormat wav;
        std::unique_ptr<juce::OutputStream> stream = std::make_unique<juce::FileOutputStream> (file);
        auto writer = wav.createWriterFor (stream, juce::AudioFormatWriterOptions{}.withSampleRate (44100.0).withNumChannels (2).withBitsPerSample (16));
        juce::AudioBuffer<float> buf (2, 44100 * 3);
        buf.clear();
        for (int i = 22050; i < buf.getNumSamples(); ++i)   // silence for 0.5 s, then a tone
        {
            const auto v = 0.4f * (float) std::sin (juce::MathConstants<double>::twoPi * 110.0 * i / 44100.0);
            buf.setSample (0, i, v);
            buf.setSample (1, i, v);
        }
        writer->writeFromAudioSampleBuffer (buf, 0, buf.getNumSamples());
    }

    CaptureStore store;
    const auto info = analyseAudioFile (file, store, true, true, nullptr);
    CHECK (info.ok, "analysis failed: %s", info.error.toRawUTF8());
    CHECK (std::abs (info.duration - 3.0) < 1e-6 && info.channels == 2 && info.sampleRate == 44100.0, "info");
    CHECK (std::abs (info.firstSound - 0.5) < 0.01, "first sound %.3f", info.firstSound);
    CHECK (std::abs (store.getNumColumns() - 3 * kColsPerSec) <= 2, "columns %d", store.getNumColumns());
    CHECK (store.getNumBass() >= 299, "bass %d", store.getNumBass());

    const auto missing = analyseAudioFile (juce::File ("/nonexistent/tidal.wav"), store, true, false, nullptr);
    CHECK (! missing.ok && missing.error.isNotEmpty(), "missing file");
    const auto bogus = juce::File::createTempFile (".wav");
    bogus.replaceWithText ("not audio");
    CaptureStore s2;
    const auto bad = analyseAudioFile (bogus, s2, true, false, nullptr);
    CHECK (! bad.ok, "bogus file accepted");
    file.deleteFile();
    bogus.deleteFile();
}

int main()
{
    juce::ScopedJuceInitialiser_GUI init;
    testBandsFollowPitch();
    testLoudnessOrdering();
    testSilenceIsFlat();
    testOnsets();
    testBass();
    testCaptureStore();
    testHubPlacesAudioBySongTime();
    testLiveRecording();
    testAudioFileAnalysis();
    std::printf ("%d checks, %d failures\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
