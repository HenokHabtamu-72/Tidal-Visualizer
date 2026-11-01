#pragma once

#include "PluginProcessor.h"
#include "WebUIView.h"
#include "SendView.h"

namespace tidal
{

/** Full screen: a second web view in a borderless window covering one display. */
class CinemaWindow final : public juce::Component
{
public:
    CinemaWindow (TidalProcessor& processor, juce::Rectangle<int> screenArea, std::function<void()> onClose);
    ~CinemaWindow() override;

    void resized() override;
    bool keyPressed (const juce::KeyPress& key) override;
    void userTriedToCloseWindow() override;

private:
    WebUIView view;
    std::function<void()> onClose;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (CinemaWindow)
};

/** Shows the 3D view (visualizer mode) or the Send panel, and follows mode switches. */
class TidalEditor final : public juce::AudioProcessorEditor,
                          private juce::ChangeListener
{
public:
    explicit TidalEditor (TidalProcessor&);
    ~TidalEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

private:
    void changeListenerCallback (juce::ChangeBroadcaster*) override;
    void showMode (TidalProcessor::Mode mode);
    void setFullscreen (bool shouldBeFullscreen);

    TidalProcessor& proc;
    std::unique_ptr<WebUIView> web;
    std::unique_ptr<SendView> send;
    std::unique_ptr<CinemaWindow> cinema;
    std::optional<TidalProcessor::Mode> shown;
    bool rememberSize = true;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (TidalEditor)
};

} // namespace tidal
