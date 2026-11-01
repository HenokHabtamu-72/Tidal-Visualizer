#include "GlobalSettings.h"
#include "PluginProcessor.h"

namespace tidal
{

namespace
{
    juce::CriticalSection& fileLock()
    {
        static juce::CriticalSection lock;
        return lock;
    }

    juce::File settingsFile()   { return TidalProcessor::getAppDataFolder().getChildFile ("settings.json"); }

    juce::var readSettings()
    {
        return juce::JSON::parse (settingsFile());
    }
}

juce::String GlobalSettings::readText (const juce::String& fileName)
{
    const juce::ScopedLock sl (fileLock());
    const auto f = TidalProcessor::getAppDataFolder().getChildFile (juce::File::createLegalFileName (fileName));
    return f.existsAsFile() ? f.loadFileAsString() : juce::String();
}

void GlobalSettings::writeText (const juce::String& fileName, const juce::String& text)
{
    const juce::ScopedLock sl (fileLock());
    const auto f = TidalProcessor::getAppDataFolder().getChildFile (juce::File::createLegalFileName (fileName));
    juce::TemporaryFile temp (f);

    if (temp.getFile().replaceWithText (text, false, false, "\n"))
        temp.overwriteTargetFileWithTemporary();
}

juce::File GlobalSettings::getExportFolder()
{
    juce::String path;
    {
        const juce::ScopedLock sl (fileLock());
        path = readSettings().getProperty ("exportFolder", "").toString();
    }

    juce::File folder;
    if (path.isNotEmpty() && juce::File::isAbsolutePath (path))
        folder = juce::File (path);
    else
        folder = juce::File::getSpecialLocation (juce::File::userDocumentsDirectory).getChildFile ("TIDAL");

    folder.createDirectory();
    return folder;
}

void GlobalSettings::setExportFolder (const juce::File& folder)
{
    const juce::ScopedLock sl (fileLock());
    auto settings = readSettings();
    auto* obj = settings.getDynamicObject();

    if (obj == nullptr)
    {
        settings = juce::var (new juce::DynamicObject());
        obj = settings.getDynamicObject();
    }

    obj->setProperty ("exportFolder", folder.getFullPathName());
    settingsFile().replaceWithText (juce::JSON::toString (settings));
}

juce::File GlobalSettings::getMediaFolder()
{
    auto folder = TidalProcessor::getAppDataFolder().getChildFile ("Media");
    folder.createDirectory();
    return folder;
}

void GlobalSettings::log (const juce::String& message)
{
    const juce::ScopedLock sl (fileLock());
    const auto f = TidalProcessor::getAppDataFolder().getChildFile ("log.txt");

    if (f.getSize() > 512 * 1024)
        f.deleteFile();

    f.appendText (juce::Time::getCurrentTime().toISO8601 (true) + "  " + message + "\n", false, false, "\n");
}

} // namespace tidal
