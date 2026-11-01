#pragma once

#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"

namespace tidal
{

/**
    The 3D interface: a web view running the TIDAL web app (embedded in the plug-in binary) plus
    the bridge it talks to — native functions for actions, and resource URLs for binary data
    (spectrogram fields, live updates, audio for exports).

    The editor shows one of these; the full-screen window shows a second one. Both read and write
    the same processor, so either can be closed at any time without losing anything.
*/
class WebUIView final : public juce::Component
{
public:
    /** viewId: 1 = the editor, 2 = the full-screen window. */
    WebUIView (TidalProcessor& processor, int viewId, std::function<void (bool)> onFullscreen);
    ~WebUIView() override;

    void resized() override;
    void paint (juce::Graphics&) override;

    static juce::File getExportFolder();

private:
    using Completion = juce::WebBrowserComponent::NativeFunctionCompletion;
    using Args = juce::Array<juce::var>;

    juce::WebBrowserComponent::Options makeOptions();
    std::optional<juce::WebBrowserComponent::Resource> getResource (const juce::String& url);

    juce::MemoryBlock makeLivePacket (juce::uint64 since);
    juce::MemoryBlock makeFieldPacket (const juce::String& key);
    std::shared_ptr<CaptureStore> storeForKey (const juce::String& key) const;

    // Native functions
    void nInit (const Args&, Completion);
    void nPickFiles (const Args&, Completion);
    void nLoadAudio (const Args&, Completion);
    void nUpload (const Args&, Completion);
    void nExport (const Args&, Completion);
    void nSaveFile (const Args&, Completion);
    void nFolder (const Args&, Completion);
    void nLiveRecord (const Args&, Completion);
    void nResource (const Args&, Completion);
    void nSelfTest (const Args&, Completion);

    juce::var sourcesVar() const;
    juce::var sendsVar() const;

    /** Completes a JS promise later, only if this view still exists. */
    std::function<void (const juce::var&)> deferredCompletion (Completion completion);

    TidalProcessor& processor;
    const int viewId;
    std::function<void (bool)> onFullscreen;
    std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    std::unique_ptr<juce::WebBrowserComponent> browser;
    juce::String unavailableMessage;
    std::unique_ptr<juce::FileChooser> chooser;

    struct Upload { juce::File file; std::unique_ptr<juce::FileOutputStream> stream; juce::int64 written = 0; juce::String name; };
    std::map<int, Upload> uploads;
    struct Export { juce::File file; std::unique_ptr<juce::FileOutputStream> stream; };
    std::map<int, Export> exports;
    int nextId = 1;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (WebUIView)
};

} // namespace tidal
