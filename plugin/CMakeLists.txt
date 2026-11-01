cmake_minimum_required (VERSION 3.22)

# Universal macOS binaries (Apple silicon + Intel), static MSVC runtime (no redistributable needed).
set (CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS version")
set (CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

project (TIDAL VERSION 1.1.0 LANGUAGES C CXX)

set (CMAKE_CXX_STANDARD 17)
set (CMAKE_CXX_STANDARD_REQUIRED ON)

option (TIDAL_BUILD_TESTS "Build the test programs" OFF)
option (TIDAL_STANDALONE "Also build the standalone app (used for UI self-tests)" OFF)

# JUCE: an existing checkout (-DJUCE_DIR=...) or a pinned download.
set (JUCE_DIR "" CACHE PATH "Path to a JUCE checkout")
if (JUCE_DIR)
    add_subdirectory ("${JUCE_DIR}" JUCE)
else ()
    include (FetchContent)
    FetchContent_Declare (JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.15 GIT_SHALLOW TRUE)
    FetchContent_MakeAvailable (JUCE)
endif ()

# The web interface, built by `npm run build:portable` in ../ui (one self-contained HTML file).
set (TIDAL_UI_HTML "${CMAKE_CURRENT_LIST_DIR}/../ui/dist-portable/index.html" CACHE FILEPATH "Built web UI")
if (NOT EXISTS "${TIDAL_UI_HTML}")
    message (FATAL_ERROR "Web UI not found at ${TIDAL_UI_HTML}. Run `npm ci && npm run build:portable` in ui/ first.")
endif ()

juce_add_binary_data (TidalUIData
    NAMESPACE TidalUIData
    HEADER_NAME TidalUIData.h
    SOURCES "${TIDAL_UI_HTML}")

set (TIDAL_FORMATS VST3)
if (APPLE)
    list (APPEND TIDAL_FORMATS AU)
endif ()
if (TIDAL_STANDALONE)
    list (APPEND TIDAL_FORMATS Standalone)
endif ()

juce_add_plugin (TIDAL
    VERSION 1.1.0
    PRODUCT_NAME "TIDAL"
    COMPANY_NAME "Henok Habtamu"
    COMPANY_WEBSITE "https://github.com/HenokHabtamu-72/Tidal-Visualizer"
    BUNDLE_ID "com.henokhabtamu.tidal"
    DESCRIPTION "Cinematic 3D terrain visualizer for your mix"
    PLUGIN_MANUFACTURER_CODE Hnkh
    PLUGIN_CODE Tdl5
    FORMATS ${TIDAL_FORMATS}
    IS_SYNTH FALSE
    NEEDS_MIDI_INPUT FALSE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    VST3_CATEGORIES Fx Analyzer
    AU_MAIN_TYPE kAudioUnitType_Effect
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
    NEEDS_CURL FALSE
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "TIDAL visualizes the audio it receives.")

set (TIDAL_CORE_SOURCES
    Source/SpectralAnalyzer.cpp
    Source/CaptureStore.cpp
    Source/Hub.cpp
    Source/AudioFileAnalysis.cpp)

target_sources (TIDAL PRIVATE
    ${TIDAL_CORE_SOURCES}
    Source/GlobalSettings.cpp
    Source/PluginProcessor.cpp
    Source/PluginEditor.cpp
    Source/SendView.cpp
    Source/WebUIView.cpp)

target_compile_definitions (TIDAL PUBLIC
    JUCE_WEB_BROWSER=1
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
    JUCE_USE_WIN_WEBVIEW2=1
    JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
    JUCE_USE_MP3AUDIOFORMAT=1
    JUCE_USE_FLAC=1
    JUCE_USE_OGGVORBIS=1
    JUCE_USE_WINDOWS_MEDIA_FORMAT=1
    JUCE_DISPLAY_SPLASH_SCREEN=0
    JUCE_MODAL_LOOPS_PERMITTED=0
    JUCE_STRICT_REFCOUNTEDPOINTER=1
    DONT_SET_USING_JUCE_NAMESPACE=1)

target_link_libraries (TIDAL
    PRIVATE
        TidalUIData
        juce::juce_audio_utils
        juce::juce_audio_formats
        juce::juce_cryptography
        juce::juce_dsp
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_warning_flags)

#==============================================================================
if (TIDAL_BUILD_TESTS)
    # Unit tests for the analysis core (no plug-in wrapper involved).
    juce_add_console_app (tidal_core_tests PRODUCT_NAME "tidal_core_tests")
    target_sources (tidal_core_tests PRIVATE tests/CoreTests.cpp ${TIDAL_CORE_SOURCES})
    target_include_directories (tidal_core_tests PRIVATE Source)
    target_compile_definitions (tidal_core_tests PRIVATE JUCE_USE_MP3AUDIOFORMAT=1 JUCE_USE_CURL=0 JUCE_WEB_BROWSER=0
                                                         DONT_SET_USING_JUCE_NAMESPACE=1)
    target_link_libraries (tidal_core_tests PRIVATE juce::juce_audio_formats juce::juce_dsp juce::juce_events juce::juce_graphics
                                                    juce::juce_recommended_config_flags)

    # Loads the built VST3 the way a DAW does and checks it end to end.
    juce_add_console_app (tidal_host_test PRODUCT_NAME "tidal_host_test")
    target_sources (tidal_host_test PRIVATE tests/HostTest.cpp)
    target_compile_definitions (tidal_host_test PRIVATE JUCE_PLUGINHOST_VST3=1 JUCE_USE_CURL=0 JUCE_WEB_BROWSER=0
                                                        JUCE_MODAL_LOOPS_PERMITTED=1 DONT_SET_USING_JUCE_NAMESPACE=1)
    target_link_libraries (tidal_host_test PRIVATE juce::juce_audio_processors juce::juce_audio_utils juce::juce_gui_extra
                                                   juce::juce_recommended_config_flags)

    # Writes analysis fields for audio files (used to check how audio becomes terrain).
    juce_add_console_app (tidal_analyse PRODUCT_NAME "tidal_analyse")
    target_sources (tidal_analyse PRIVATE tests/AnalyseTool.cpp ${TIDAL_CORE_SOURCES})
    target_include_directories (tidal_analyse PRIVATE Source)
    target_compile_definitions (tidal_analyse PRIVATE JUCE_USE_MP3AUDIOFORMAT=1 JUCE_USE_CURL=0 JUCE_WEB_BROWSER=0
                                                      DONT_SET_USING_JUCE_NAMESPACE=1)
    target_link_libraries (tidal_analyse PRIVATE juce::juce_audio_formats juce::juce_dsp juce::juce_events juce::juce_graphics
                                                 juce::juce_recommended_config_flags)
endif ()

if (TIDAL_BUILD_TESTS AND CMAKE_SYSTEM_NAME STREQUAL "Linux")
    # Renders the native Send panel for the documentation (links the plug-in's classes directly).
    juce_add_console_app (tidal_snapshots PRODUCT_NAME "tidal_snapshots" NEEDS_WEB_BROWSER TRUE NEEDS_WEBVIEW2 TRUE)
    target_sources (tidal_snapshots PRIVATE tests/Snapshots.cpp ${TIDAL_CORE_SOURCES}
        Source/GlobalSettings.cpp Source/PluginProcessor.cpp Source/PluginEditor.cpp Source/SendView.cpp Source/WebUIView.cpp)
    target_include_directories (tidal_snapshots PRIVATE Source)
    target_compile_definitions (tidal_snapshots PRIVATE
        JucePlugin_Name="TIDAL" JucePlugin_VersionString="1.0.0"
        JUCE_WEB_BROWSER=1 JUCE_USE_CURL=0 JUCE_MODAL_LOOPS_PERMITTED=1 JUCE_USE_MP3AUDIOFORMAT=1
        JUCE_USE_WIN_WEBVIEW2=1 JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1 DONT_SET_USING_JUCE_NAMESPACE=1)
    target_link_libraries (tidal_snapshots PRIVATE TidalUIData juce::juce_audio_utils juce::juce_audio_formats
        juce::juce_cryptography juce::juce_dsp juce::juce_gui_extra juce::juce_recommended_config_flags)
endif ()
