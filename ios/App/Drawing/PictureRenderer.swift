import Metal

/// Copies new rows into textures and draws them, one pixel for each pixel of the board.
@MainActor
final class PictureRenderer {
    static let pixelFormat = MTLPixelFormat.bgra8Unorm

    let device: MTLDevice
    private let queue: MTLCommandQueue
    private let pipeline: MTLRenderPipelineState
    private var grey: MTLTexture?
    private var color: MTLTexture?

    /// Compiles the shader without holding up the screen, which can take a moment on the first start.
    init() async throws {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else {
            throw RendererError.noGraphics
        }
        let library = try await device.makeLibrary(source: PictureShader.source, options: nil)
        let description = MTLRenderPipelineDescriptor()
        description.vertexFunction = library.makeFunction(name: PictureShader.corner)
        description.fragmentFunction = library.makeFunction(name: PictureShader.color)
        description.colorAttachments[0].pixelFormat = Self.pixelFormat
        pipeline = try await device.makeRenderPipelineState(descriptor: description)
        self.device = device
        self.queue = queue
    }

    /// Takes over what is new in the picture. Rows may change while the last drawing still reads them:
    /// the board sends rows of different pictures anyway, so there is no whole picture to protect.
    func take(_ picture: Picture) {
        guard !picture.isEmpty else { return }
        if grey?.width != picture.width || grey?.height != picture.height {
            grey = texture(.r8Unorm, width: picture.width, height: picture.height)
            color = texture(.rg8Unorm, width: ColorRows.cells, height: picture.height)
        }
        if picture.color.hasChanged {
            fill(color, rows: 0..<picture.height, with: picture.takeColorPlane(), bytesPerRow: 2 * ColorRows.cells)
        }
        if let rows = picture.changedRows {
            fill(grey, rows: rows, with: picture.grey, bytesPerRow: picture.width)
        }
        picture.markDrawn()
    }

    /// - Parameter show: what to do with the target once it is drawn, such as bringing it to the screen.
    @discardableResult
    func draw(into target: MTLTexture, inColor: Bool, show: (MTLCommandBuffer) -> Void = { _ in }) -> MTLCommandBuffer? {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        guard let grey, let color, let commands = queue.makeCommandBuffer(),
              let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return nil }
        var strength: Float = inColor ? 1 : 0
        encoder.setRenderPipelineState(pipeline)
        encoder.setFragmentTexture(grey, index: 0)
        encoder.setFragmentTexture(color, index: 1)
        encoder.setFragmentBytes(&strength, length: MemoryLayout<Float>.size, index: 0)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        show(commands)
        commands.commit()
        return commands
    }

    private func texture(_ format: MTLPixelFormat, width: Int, height: Int) -> MTLTexture? {
        let description = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: width, height: height, mipmapped: false)
        description.usage = .shaderRead
        return device.makeTexture(descriptor: description)
    }

    /// `bytes` holds every row of the texture, and only `rows` of them are copied.
    private func fill(_ texture: MTLTexture?, rows: Range<Int>, with bytes: [UInt8], bytesPerRow: Int) {
        guard let texture else { return }
        bytes.withUnsafeBytes { bytes in
            texture.replace(region: MTLRegionMake2D(0, rows.lowerBound, texture.width, rows.count), mipmapLevel: 0,
                            withBytes: bytes.baseAddress! + rows.lowerBound * bytesPerRow, bytesPerRow: bytesPerRow)
        }
    }
}

enum RendererError: Error {
    case noGraphics
}
