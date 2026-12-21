# Build TIDAL

To use TIDAL in a DAW, start with the [prebuilt plug-ins and installation guide](README.md#1-download-and-install). The steps below are for working on the source.

## Interface

The plug-in embeds a single HTML file built from the [TypeScript interface](ui/). Use Node.js 22 and npm. From the repository root, run the following commands.

```sh
cd ui
npm ci
npm test
npm run build:portable
cd ..
```

The result is `ui/dist-portable/index.html`. Rebuild it before compiling the plug-in whenever you change the interface. For browser development, run `npm run dev` in `ui/`.

## Native plug-in

Use CMake 3.22 or newer, Git and a C++17 toolchain. The [CMake project](plugin/CMakeLists.txt) fetches JUCE 8.0.15 by default. To use a local copy, add `-DJUCE_DIR="/path/to/JUCE"` when configuring.

### Windows x64

Install Visual Studio 2022 with the C++ desktop tools. Set `WEBVIEW2_DIR` to the extracted Microsoft.Web.WebView2 NuGet package directory. The [build workflow](.github/workflows/build.yml) uses version 1.0.3485.44.

```powershell
cmake -S plugin -B build -G "Visual Studio 17 2022" -A x64 -DTIDAL_BUILD_TESTS=ON -DJUCE_WEBVIEW2_PACKAGE_LOCATION="$env:WEBVIEW2_DIR"
cmake --build build --config Release --target TIDAL_VST3 tidal_core_tests tidal_host_test --parallel 4
```

### macOS

With Xcode and its command line tools installed, build a universal VST3 and Audio Unit.

```sh
cmake -S plugin -B build -G "Unix Makefiles" -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES="arm64;x86_64" -DTIDAL_BUILD_TESTS=ON
cmake --build build --config Release --target TIDAL_VST3 TIDAL_AU tidal_core_tests tidal_host_test --parallel 4
```

## Verify the build

The plug-in bundles appear under `build/TIDAL_artefacts/Release/` in the `VST3` and, on macOS, `AU` folders. The core tests run independently. The host test takes the path to the VST3 bundle and exercises the plug-in with its embedded interface.

See the [workflow](.github/workflows/build.yml) for the exact signing, test and packaging steps. It runs on changes to `plugin/`, `ui/` or the workflow on `main`, and can also run manually.
