// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "CapacitorAppleTts",
    platforms: [.iOS(.v14)],
    products: [
        .library(name: "CapacitorAppleTts", targets: ["AppleTTSPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "7.0.0")
    ],
    targets: [
        .target(
            name: "AppleTTSPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/AppleTTSPlugin"
            // FoundationModels and ImagePlayground are weak-linked by the App target's
            // OTHER_LDFLAGS (scripts/ios-voiceclone.sh); unsafe flags aren't allowed in packages.
        )
    ]
)
