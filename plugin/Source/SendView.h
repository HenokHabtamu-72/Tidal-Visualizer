#pragma once

#include <juce_gui_basics/juce_gui_basics.h>
#include "PluginProcessor.h"

namespace tidal
{

/** The small panel a Send shows: its name, which layer it drives, and its level. */
class SendView final : public juce::Component,
                       private juce::Timer,
                       private juce::ChangeListener
{
public:
    explicit SendView (TidalProcessor& processor);
    ~SendView() override;

    void paint (juce::Graphics&) override;
    void resized() override;

    static constexpr int width = 460, height = 384;

private:
    struct LookAndFeel final : public juce::LookAndFeel_V4
    {
        LookAndFeel();
        void drawComboBox (juce::Graphics&, int w, int h, bool down, int, int, int, int, juce::ComboBox&) override;
        void drawButtonBackground (juce::Graphics&, juce::Button&, const juce::Colour&, bool over, bool down) override;
        void fillTextEditorBackground (juce::Graphics&, int w, int h, juce::TextEditor&) override;
        void drawTextEditorOutline (juce::Graphics&, int w, int h, juce::TextEditor&) override;
        juce::Font getComboBoxFont (juce::ComboBox&) override;
        void positionComboBoxText (juce::ComboBox&, juce::Label&) override;
        juce::Font getTextButtonFont (juce::TextButton&, int) override;
        void drawPopupMenuBackground (juce::Graphics&, int w, int h) override;
    };

    void timerCallback() override;
    void changeListenerCallback (juce::ChangeBroadcaster*) override;
    void refresh();
    void commitName();

    TidalProcessor& processor;
    LookAndFeel lookAndFeel;
    juce::TextEditor nameEditor;
    juce::ComboBox layerBox;
    juce::TextButton visualizerButton { "Use as visualizer" };
    juce::String status, detail;
    float level[2] {}, peak[2] {};
    bool hasVisualizer = false;
    int assignedLayer = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (SendView)
};

} // namespace tidal
