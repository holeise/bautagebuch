// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "HausbauSync",
    platforms: [.macOS(.v14)],
    products: [.executable(name: "HausbauSync", targets: ["HausbauSync"])],
    targets: [.executableTarget(name: "HausbauSync")]
)
