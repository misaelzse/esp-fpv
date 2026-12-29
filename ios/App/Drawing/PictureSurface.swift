import Metal
import SwiftUI

/// Shows the picture of a session. Draws at most once for each refresh of the screen, and only if rows have come.
struct PictureSurface: UIViewRepresentable {
    let session: ViewerSession
    let inColor: Bool

    func makeUIView(context: Context) -> PictureLayerView {
        PictureLayerView(session: session)
    }

    func updateUIView(_ view: PictureLayerView, context: Context) {
        view.inColor = inColor
    }
}

final class PictureLayerView: UIView {
    /// Faster screens gain nothing: the board sends fewer pictures than this.
    private static let refreshRate = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    /// Refreshes without a new row before the drawing goes to sleep, about half a second.
    private static let idleRefreshes = 30

    override static var layerClass: AnyClass { CAMetalLayer.self }

    var inColor = true {
        didSet {
            guard inColor != oldValue else { return }
            needsDrawing = true
            wake()
        }
    }

    private let session: ViewerSession
    private var renderer: PictureRenderer?
    private var refreshes: CADisplayLink?
    private var needsDrawing = false
    private var idle = 0

    private var metalLayer: CAMetalLayer { layer as! CAMetalLayer }

    init(session: ViewerSession) {
        self.session = session
        super.init(frame: .zero)
        metalLayer.pixelFormat = PictureRenderer.pixelFormat
        metalLayer.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        // The layer holds one pixel for each pixel of the board, and the system enlarges it smoothly.
        metalLayer.contentsGravity = .resize
        metalLayer.magnificationFilter = .linear
        isAccessibilityElement = false
        Task { [weak self] in
            let renderer = try? await PictureRenderer()
            self?.begin(with: renderer)
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("This view is only made in code")
    }

    /// The display link keeps its target alive, so it exists only while the view is on the screen.
    override func didMoveToWindow() {
        super.didMoveToWindow()
        refreshes?.invalidate()
        refreshes = nil
        session.onNewRows = nil
        guard window != nil else { return }
        let refreshes = CADisplayLink(target: self, selector: #selector(refresh))
        refreshes.preferredFrameRateRange = Self.refreshRate
        refreshes.add(to: .main, forMode: .common)
        self.refreshes = refreshes
        session.onNewRows = { [weak self] in self?.wake() }
    }

    private func begin(with renderer: PictureRenderer?) {
        metalLayer.device = renderer?.device
        self.renderer = renderer
    }

    private func wake() {
        idle = 0
        refreshes?.isPaused = false
    }

    @objc private func refresh() {
        let hasNewRows = session.picture.changedRows != nil
        guard hasNewRows || needsDrawing, !session.picture.isEmpty else {
            idle += 1
            if idle > Self.idleRefreshes { refreshes?.isPaused = true }
            return
        }
        guard let renderer else { return }
        let size = CGSize(width: session.picture.width, height: session.picture.height)
        if metalLayer.drawableSize != size { metalLayer.drawableSize = size }
        guard let drawable = metalLayer.nextDrawable() else { return }
        renderer.take(session.picture)
        renderer.draw(into: drawable.texture, inColor: inColor) { $0.present(drawable) }
        needsDrawing = false
        if hasNewRows { session.source.reportSeen() }
    }
}
