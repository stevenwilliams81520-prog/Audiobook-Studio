// swift-tools-version: 5.10
import PackageDescription

// speech-swift (OmniVoice + Chatterbox) needs iOS 18.
let package = Package(
    name: "CapacitorVoiceClone",
    platforms: [.iOS("18.0")],
    products: [
        .library(name: "CapacitorVoiceClone", targets: ["VoiceClonePlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "7.0.0"),
        // Pinned to the commit tested in Voice Cloner (OmniVoice, Chatterbox and the public voice-conversion parts).
        .package(url: "https://github.com/soniqo/speech-swift", revision: "e2fbb6d3de66ab5cb60440608ce1567e12778e87")
    ],
    targets: [
        .target(
            name: "VoiceClonePlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "ChatterboxTTS", package: "speech-swift"),
                .product(name: "OmniVoiceTTS", package: "speech-swift"),
                .product(name: "AudioCommon", package: "speech-swift")
            ],
            path: "ios/Sources/VoiceClonePlugin"
        )
    ]
)
