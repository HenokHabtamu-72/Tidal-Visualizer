#include "PluginEditor.h"

namespace tidal
{

//==============================================================================
CinemaWindow::CinemaWindow (TidalProcessor& p, juce::Rectangle<int> screenArea, std::function<void()> closeCallback)
    : view (p, 2, [this] (bool on) { if (! on && onClose != nullptr) onClose(); }),
      onClose (std::move (closeCallback))
{
    setOpaque (true);
    setWantsKeyboardFocus (true);
    addAndMakeVisible (view);
    setBounds (screenArea);
    addToDesktop (juce::ComponentPeer::windowAppearsOnTaskbar);
    setVisible (true);
    juce::Desktop::getInstance().setKioskModeComponent (this, false);
    toFront (true);
    view.grabKeyboardFocus();
}

CinemaWindow::~CinemaWindow()
{
    if (juce::Desktop::getInstance().getKioskModeComponent() == this)
        juce::Desktop::getInstance().setKioskModeComponent (nullptr, false);
}

void CinemaWindow::resized()
{
    view.setBounds (getLocalBounds());
}

bool CinemaWindow::keyPressed (const juce::KeyPress& key)
{
    if (key == juce::KeyPress::escapeKey && onClose != nullptr)
    {
        onClose();
        return true;
    }

    return false;
}

void CinemaWindow::userTriedToCloseWindow()
{
    if (onClose != nullptr)
        onClose();
}

//==============================================================================
TidalEditor::TidalEditor (TidalProcessor& p)
    : AudioProcessorEditor (&p), proc (p)
{
    setOpaque (true);
    proc.modelChanged.addChangeListener (this);
    showMode (proc.getMode());
}

TidalEditor::~TidalEditor()
{
    proc.modelChanged.removeChangeListener (this);
    cinema.reset();
    proc.cinemaOpen = false;
    proc.cinemaReady = false;
}

void TidalEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colours::black);
}

void TidalEditor::resized()
{
    if (web != nullptr)
    {
        web->setBounds (getLocalBounds());

        // Remember the size the user chose (not the transient ones while the layout is set up).
        if (rememberSize)
        {
            proc.editorWidth = getWidth();
            proc.editorHeight = getHeight();
        }
    }

    if (send != nullptr)
        send->setBounds (getLocalBounds());
}

void TidalEditor::changeListenerCallback (juce::ChangeBroadcaster*)
{
    const auto mode = proc.getMode();
    if (! shown.has_value() || *shown != mode)
        showMode (mode);
}

void TidalEditor::showMode (TidalProcessor::Mode mode)
{
    const juce::ScopedValueSetter<bool> settingUp (rememberSize, false);
    const auto width = proc.editorWidth.load(), height = proc.editorHeight.load();
    shown = mode;
    cinema.reset();
    proc.cinemaOpen = false;
    web.reset();
    send.reset();

    if (mode == TidalProcessor::Mode::visualizer)
    {
        juce::Component::SafePointer<TidalEditor> safe (this);
        web = std::make_unique<WebUIView> (proc, 1, [safe] (bool on)
        {
            if (safe != nullptr)
                safe->setFullscreen (on);
        });
        addAndMakeVisible (*web);
        setResizable (true, true);
        setResizeLimits (760, 520, 4096, 2400);
        setSize (width, height);
    }
    else
    {
        send = std::make_unique<SendView> (proc);
        addAndMakeVisible (*send);
        setResizable (false, false);
        setSize (SendView::width, SendView::height);
    }

    resized();
}

void TidalEditor::setFullscreen (bool shouldBeFullscreen)
{
    if (shouldBeFullscreen == (cinema != nullptr))
        return;

    if (! shouldBeFullscreen)
    {
        cinema.reset();
        proc.cinemaOpen = false;
        proc.cinemaReady = false;
        return;
    }

    const auto* display = juce::Desktop::getInstance().getDisplays().getDisplayForRect (getScreenBounds());
    const auto area = display != nullptr ? display->logicalBounds.toNearestInt()
                                         : juce::Desktop::getInstance().getDisplays().getPrimaryDisplay()->logicalBounds.toNearestInt();

    juce::Component::SafePointer<TidalEditor> safe (this);
    cinema = std::make_unique<CinemaWindow> (proc, area, [safe]
    {
        // Deferred: the window may be the one calling.
        juce::MessageManager::callAsync ([safe] { if (safe != nullptr) safe->setFullscreen (false); });
    });
    proc.cinemaOpen = true;
}

} // namespace tidal
