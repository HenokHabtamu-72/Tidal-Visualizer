#pragma once

#include <juce_core/juce_core.h>

namespace tidal
{

/** Files shared by every TIDAL instance on this computer (in the user's app-data folder). */
struct GlobalSettings
{
    /** The web UI's last-used looks (applied to new instances) and its saved presets. */
    static juce::String readText (const juce::String& fileName);
    static void writeText (const juce::String& fileName, const juce::String& text);

    /** Where screenshots and videos go (default: Documents/TIDAL). */
    static juce::File getExportFolder();
    static void setExportFolder (const juce::File& folder);

    /** Dropped audio files are kept here so projects can find them again. */
    static juce::File getMediaFolder();

    static void log (const juce::String& message);
};

} // namespace tidal
