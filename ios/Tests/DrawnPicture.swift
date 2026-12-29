@testable import EspFpv
import Metal
import XCTest

/// What the renderer draws, read back from the graphics chip.
@MainActor
struct DrawnPicture {
    private let width: Int
    private var pixels: [UInt8]

    init(_ renderer: PictureRenderer, width: Int, height: Int, inColor: Bool = true) throws {
        let description = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: PictureRenderer.pixelFormat, width: width,
                                                                   height: height, mipmapped: false)
        description.usage = .renderTarget
        description.storageMode = .shared
        let target = try XCTUnwrap(renderer.device.makeTexture(descriptor: description))
        try XCTUnwrap(renderer.draw(into: target, inColor: inColor)).waitUntilCompleted()
        self.width = width
        pixels = [UInt8](repeating: 0, count: 4 * width * height)
        pixels.withUnsafeMutableBytes {
            target.getBytes($0.baseAddress!, bytesPerRow: 4 * width, from: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0)
        }
    }

    /// Red, green and blue.
    func color(x: Int, y: Int) -> [UInt8] {
        let at = 4 * (y * width + x)
        return [pixels[at + 2], pixels[at + 1], pixels[at]]
    }
}
