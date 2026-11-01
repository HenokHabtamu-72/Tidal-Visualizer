// Pictures of TIDAL's native panels for the documentation:
//   tidal_snapshots <output folder>
// Builds a visualizer and two Sends in one process (as in a DAW session), assigns one Send to a
// layer the way its panel does, and renders the Send panels offscreen.

#include "PluginProcessor.h"
#include "SendView.h"

using namespace tidal;

static void pump (int ms)
{
    juce::MessageManager::getInstance()->runDispatchLoopUntil (ms);
}

static void save (juce::Component& c, const juce::File& file)
{
    const auto image = c.createComponentSnapshot (c.getLocalBounds(), true, 2.0f);
    juce::FileOutputStream out (file);
    out.setPosition (0);
    out.truncate();
    juce::PNGImageFormat().writeImageToStream (image, out);
    std::printf ("wrote %s\n", file.getFullPathName().toRawUTF8());
}

/** Feeds a Send some audio so its level meter moves. */
static void feed (TidalProcessor& p, float level)
{
    p.prepareToPlay (48000.0, 512);
    juce::AudioBuffer<float> buffer (2, 512);
    juce::MidiBuffer midi;
    for (int block = 0; block < 20; ++block)
    {
        for (int ch = 0; ch < 2; ++ch)
            for (int i = 0; i < 512; ++i)
                buffer.setSample (ch, i, level * std::sin (0.07f * (float) (block * 512 + i)));
        p.processBlock (buffer, midi);
    }
}

int main (int argc, char** argv)
{
    juce::ScopedJuceInitialiser_GUI init;
    const auto folder = juce::File::getCurrentWorkingDirectory().getChildFile (argc > 1 ? argv[1] : "snapshots");
    folder.createDirectory();

    TidalProcessor visualizer;
    TidalProcessor drums, vocals;
    drums.setSendName ("Drums");
    vocals.setSendName ("Vocals");
    pump (300);

    drums.requestLayer (2);
    pump (600);   // the visualizer applies it on its timer; the panel follows

    feed (drums, 0.45f);
    feed (vocals, 0.2f);

    {
        SendView view (drums);
        view.setSize (SendView::width, SendView::height);
        pump (400);
        save (view, folder.getChildFile ("send-assigned.png"));
    }
    {
        SendView view (vocals);
        view.setSize (SendView::width, SendView::height);
        pump (400);
        save (view, folder.getChildFile ("send-unassigned.png"));
    }
    return 0;
}
