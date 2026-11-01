#include "SendView.h"

namespace tidal
{

namespace
{
    const juce::Colour ground { 0xff000000 }, card { 0xff111111 }, raised { 0xff1a1a1a }, hairline { 0xff2b2b2b },
                       hairlineHi { 0xff3a3a3a }, text { 0xffffffff }, muted { 0xff8f8f8f }, orange { 0xffff4300 };

    juce::Font uiFont (float size, bool bold = false)
    {
        return juce::Font (juce::FontOptions (size, bold ? juce::Font::bold : juce::Font::plain));
    }

    float toMeter (float amplitude)
    {
        const auto db = juce::Decibels::gainToDecibels (amplitude, -60.0f);
        return juce::jlimit (0.0f, 1.0f, (db + 60.0f) / 60.0f);
    }
}

SendView::LookAndFeel::LookAndFeel()
{
    setColour (juce::ComboBox::backgroundColourId, raised);
    setColour (juce::ComboBox::textColourId, text);
    setColour (juce::ComboBox::outlineColourId, hairlineHi);
    setColour (juce::ComboBox::arrowColourId, muted);
    setColour (juce::PopupMenu::backgroundColourId, raised);
    setColour (juce::PopupMenu::textColourId, text);
    setColour (juce::PopupMenu::highlightedBackgroundColourId, orange);
    setColour (juce::PopupMenu::highlightedTextColourId, juce::Colours::black);
    setColour (juce::TextEditor::backgroundColourId, raised);
    setColour (juce::TextEditor::textColourId, text);
    setColour (juce::TextEditor::highlightColourId, orange.withAlpha (0.4f));
    setColour (juce::TextEditor::outlineColourId, hairlineHi);
    setColour (juce::TextEditor::focusedOutlineColourId, orange);
    setColour (juce::CaretComponent::caretColourId, orange);
    setColour (juce::TextButton::buttonColourId, raised);
    setColour (juce::TextButton::textColourOffId, text);
    setColour (juce::TextButton::textColourOnId, text);
}

void SendView::LookAndFeel::drawComboBox (juce::Graphics& g, int w, int h, bool, int, int, int, int, juce::ComboBox& box)
{
    const auto r = juce::Rectangle<float> (0.5f, 0.5f, (float) w - 1.0f, (float) h - 1.0f);
    g.setColour (raised);
    g.fillRoundedRectangle (r, 12.0f);
    g.setColour (box.hasKeyboardFocus (true) ? orange : hairlineHi);
    g.drawRoundedRectangle (r, 12.0f, 1.0f);

    juce::Path arrow;
    const auto cx = (float) w - 18.0f, cy = (float) h * 0.5f;
    arrow.startNewSubPath (cx - 4.0f, cy - 2.0f);
    arrow.lineTo (cx, cy + 2.5f);
    arrow.lineTo (cx + 4.0f, cy - 2.0f);
    g.setColour (muted);
    g.strokePath (arrow, juce::PathStrokeType (1.6f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
}

void SendView::LookAndFeel::drawButtonBackground (juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down)
{
    const auto r = b.getLocalBounds().toFloat().reduced (0.5f);
    g.setColour (down ? hairlineHi : (over ? hairline : raised));
    g.fillRoundedRectangle (r, r.getHeight() * 0.5f);
    g.setColour (hairlineHi);
    g.drawRoundedRectangle (r, r.getHeight() * 0.5f, 1.0f);
}

void SendView::LookAndFeel::fillTextEditorBackground (juce::Graphics& g, int w, int h, juce::TextEditor&)
{
    g.setColour (raised);
    g.fillRoundedRectangle (juce::Rectangle<float> (0.5f, 0.5f, (float) w - 1.0f, (float) h - 1.0f), 12.0f);
}

void SendView::LookAndFeel::drawTextEditorOutline (juce::Graphics& g, int w, int h, juce::TextEditor& editor)
{
    g.setColour (editor.hasKeyboardFocus (true) ? orange : hairlineHi);
    g.drawRoundedRectangle (juce::Rectangle<float> (0.5f, 0.5f, (float) w - 1.0f, (float) h - 1.0f), 12.0f, 1.0f);
}

juce::Font SendView::LookAndFeel::getComboBoxFont (juce::ComboBox&)          { return uiFont (14.0f); }

void SendView::LookAndFeel::positionComboBoxText (juce::ComboBox& box, juce::Label& label)
{
    // Same inset as the name field above it.
    label.setBounds (12, 1, box.getWidth() - 40, box.getHeight() - 2);
    label.setFont (getComboBoxFont (box));
}
juce::Font SendView::LookAndFeel::getTextButtonFont (juce::TextButton&, int) { return uiFont (13.0f, true); }

void SendView::LookAndFeel::drawPopupMenuBackground (juce::Graphics& g, int, int)
{
    g.fillAll (raised);
}

//==============================================================================
SendView::SendView (TidalProcessor& p) : processor (p)
{
    setOpaque (true);
    setLookAndFeel (&lookAndFeel);

    nameEditor.setFont (uiFont (14.0f));
    nameEditor.setIndents (12, 8);
    nameEditor.setInputRestrictions (40);
    nameEditor.setTextToShowWhenEmpty ("Name shown in TIDAL", muted);
    nameEditor.onReturnKey = [this] { commitName(); unfocusAllComponents(); };
    nameEditor.onFocusLost = [this] { commitName(); };
    nameEditor.onEscapeKey = [this] { nameEditor.setText (processor.getSendName(), false); unfocusAllComponents(); };
    addAndMakeVisible (nameEditor);

    layerBox.addItem ("Not shown", 1);
    for (int i = 1; i <= kNumLayers; ++i)
        layerBox.addItem ("Layer " + juce::String (i).paddedLeft ('0', 2), i + 1);
    layerBox.onChange = [this]
    {
        const auto layer = juce::jmax (0, layerBox.getSelectedId() - 1);
        if (layer != assignedLayer)
            processor.requestLayer (layer);
    };
    addAndMakeVisible (layerBox);

    visualizerButton.onClick = [this] { processor.setMode (TidalProcessor::Mode::visualizer); };
    addAndMakeVisible (visualizerButton);

    processor.modelChanged.addChangeListener (this);
    nameEditor.setText (processor.getSendName(), false);
    refresh();
    startTimerHz (20);
}

SendView::~SendView()
{
    processor.modelChanged.removeChangeListener (this);
    setLookAndFeel (nullptr);
}

void SendView::commitName()
{
    if (nameEditor.getText() != processor.getSendName())
        processor.setSendName (nameEditor.getText());
}

void SendView::changeListenerCallback (juce::ChangeBroadcaster*)
{
    if (! nameEditor.hasKeyboardFocus (true))
        nameEditor.setText (processor.getSendName(), false);
    refresh();
}

void SendView::refresh()
{
    hasVisualizer = processor.getHub().countVisualizers() > 0;
    const auto [layer, where] = processor.getAssignment();
    assignedLayer = layer;

    if (! layerBox.isPopupActive())
        layerBox.setSelectedId (layer + 1, juce::dontSendNotification);

    const auto name = processor.getSendName();

    if (! hasVisualizer)
    {
        status = "No TIDAL visualizer found";
        detail = "Put TIDAL on your master track first. This track will then appear in its layer list.";
    }
    else if (layer > 0)
    {
        status = "Showing on layer " + juce::String (layer).paddedLeft ('0', 2);
        detail = "Its sound drives that sheet as a 3D spectrum" + (where.isNotEmpty() ? " in TIDAL on " + where + "." : juce::String ("."));
    }
    else
    {
        status = "Not shown yet";
        detail = "Pick a layer above, or choose \"" + name + "\" as a layer's source in TIDAL.";
    }

    layerBox.setEnabled (hasVisualizer);
    repaint();
}

void SendView::timerCallback()
{
    auto source = processor.getMainSource();
    for (int c = 0; c < 2; ++c)
    {
        const auto target = toMeter (source->getRms (c));
        level[c] += (target - level[c]) * (target > level[c] ? 0.6f : 0.15f);
        peak[c] = toMeter (source->getPeak (c));
    }

    // Assignment and visualizer presence can change from other instances.
    const auto [layer, where] = processor.getAssignment();
    juce::ignoreUnused (where);
    const auto vis = processor.getHub().countVisualizers() > 0;
    if (layer != assignedLayer || vis != hasVisualizer)
        refresh();
    else
        repaint (getLocalBounds().withTrimmedTop (getHeight() - 140));
}

// Layout (top to bottom): header 34 · 20 · label 20 + field 36 · 14 · label 20 + field 36 · 18 ·
// status 52 · 12 · meter 20 · footer 32 (button).
void SendView::resized()
{
    auto r = getLocalBounds().reduced (28, 24);
    r.removeFromTop (34 + 20 + 20);
    nameEditor.setBounds (r.removeFromTop (36));
    r.removeFromTop (14 + 20);
    layerBox.setBounds (r.removeFromTop (36));

    auto footer = getLocalBounds().reduced (28, 24).removeFromBottom (32);
    visualizerButton.setBounds (footer.removeFromRight (150));
}

void SendView::paint (juce::Graphics& g)
{
    g.fillAll (ground);

    const auto cardArea = getLocalBounds().toFloat().reduced (10.0f);
    g.setColour (card);
    g.fillRoundedRectangle (cardArea, 20.0f);
    g.setColour (hairline);
    g.drawRoundedRectangle (cardArea, 20.0f, 1.0f);

    auto r = getLocalBounds().reduced (28, 24);

    // Header: logo, wordmark, badge.
    auto header = r.removeFromTop (34);
    const auto logo = header.removeFromLeft (30).toFloat().withSizeKeepingCentre (28.0f, 28.0f);
    g.setColour (orange);
    g.fillRoundedRectangle (logo, 8.0f);
    juce::Path waves;
    for (const auto dy : { -3.5f, 3.5f })
    {
        const auto y = logo.getCentreY() + dy;
        waves.startNewSubPath (logo.getX() + 6.0f, y + 1.5f);
        waves.cubicTo (logo.getX() + 10.0f, y - 3.0f, logo.getX() + 12.5f, y - 3.0f, logo.getCentreX(), y + 1.5f);
        waves.cubicTo (logo.getRight() - 12.5f, y + 6.0f, logo.getRight() - 10.0f, y + 6.0f, logo.getRight() - 6.0f, y + 1.5f);
    }
    g.setColour (juce::Colours::black);
    g.strokePath (waves, juce::PathStrokeType (1.8f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));

    header.removeFromLeft (10);
    g.setColour (text);
    g.setFont (uiFont (18.0f, true));
    g.drawText ("TIDAL", header.removeFromLeft (64), juce::Justification::centredLeft);

    const auto badge = header.removeFromLeft (52).toFloat().withSizeKeepingCentre (46.0f, 22.0f);
    g.setColour (hairline);
    g.fillRoundedRectangle (badge, 11.0f);
    g.setColour (text);
    g.setFont (uiFont (12.0f, true));
    g.drawText ("Send", badge, juce::Justification::centred);

    g.setColour (muted);
    g.setFont (uiFont (12.0f));
    g.drawText ("Audio passes through untouched", header, juce::Justification::centredRight);

    r.removeFromTop (20);
    g.setColour (muted);
    g.setFont (uiFont (12.0f, true));
    g.drawText ("NAME IN TIDAL", r.removeFromTop (20), juce::Justification::centredLeft);
    r.removeFromTop (36 + 14);
    g.drawText ("SHOW ON", r.removeFromTop (20), juce::Justification::centredLeft);
    r.removeFromTop (36 + 18);

    // Status
    auto statusArea = r.removeFromTop (52);
    const auto dot = statusArea.removeFromLeft (14).toFloat().withSizeKeepingCentre (8.0f, 8.0f).withY ((float) statusArea.getY() + 6.0f);
    g.setColour (assignedLayer > 0 ? orange : muted);
    g.fillEllipse (dot);
    g.setColour (text);
    g.setFont (uiFont (14.0f, true));
    g.drawText (status, statusArea.removeFromTop (20), juce::Justification::centredLeft);
    g.setColour (muted);
    g.setFont (uiFont (12.5f));
    g.drawFittedText (detail, statusArea, juce::Justification::topLeft, 2);

    // Level meter
    r.removeFromTop (12);
    auto meters = r.removeFromTop (20);
    for (int c = 0; c < 2; ++c)
    {
        auto bar = meters.removeFromTop (8).toFloat();
        meters.removeFromTop (4);
        g.setColour (hairline);
        g.fillRoundedRectangle (bar, 4.0f);
        g.setColour (orange);
        g.fillRoundedRectangle (bar.withWidth (juce::jmax (0.0f, bar.getWidth() * level[c])), 4.0f);
        g.setColour (text.withAlpha (0.8f));
        g.fillRect (juce::Rectangle<float> (bar.getX() + bar.getWidth() * peak[c] - 1.0f, bar.getY(), 2.0f, bar.getHeight()));
    }
}

} // namespace tidal
