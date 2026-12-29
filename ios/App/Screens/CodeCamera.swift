// The system says that a capture session may be started from any queue, but its type does not.
@preconcurrency import AVFoundation
import Combine

/// Reads QR codes with the camera. No picture is kept.
@MainActor
final class CodeCamera: NSObject, ObservableObject {
    enum State {
        case starting, ready, denied, missing
    }

    @Published private(set) var state = State.starting
    /// The content of the last code, whatever it is for.
    @Published private(set) var code: String?

    let session = AVCaptureSession()
    /// Starting and stopping the camera blocks the thread that asks for it.
    private let queue = DispatchQueue(label: "camera")

    func start() async {
        guard await AVCaptureDevice.requestAccess(for: .video) else {
            state = .denied
            return
        }
        guard prepare() else {
            state = .missing
            return
        }
        state = .ready
        queue.async { [session] in session.startRunning() }
    }

    func stop() {
        queue.async { [session] in session.stopRunning() }
    }

    private func prepare() -> Bool {
        guard session.inputs.isEmpty else { return true }
        let output = AVCaptureMetadataOutput()
        guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera),
              session.canAddInput(input), session.canAddOutput(output) else { return false }
        session.addInput(input)
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]
        return true
    }
}

extension CodeCamera: AVCaptureMetadataOutputObjectsDelegate {
    nonisolated func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject],
                                    from connection: AVCaptureConnection) {
        let read = objects.lazy.compactMap { ($0 as? AVMetadataMachineReadableCodeObject)?.stringValue }.first
        MainActor.assumeIsolated {
            if let read, read != code { code = read }
        }
    }
}
