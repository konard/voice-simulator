import AVFoundation
import Capacitor
import UIKit

@objc(HeadScanViewController)
class HeadScanViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HeadScanPlugin())
    }
}

@objc(HeadScanPlugin)
public class HeadScanPlugin: CAPPlugin, CAPBridgedPlugin,
    AVCaptureDepthDataOutputDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
    public let identifier = "HeadScanPlugin"
    public let jsName = "HeadScan"
    public let pluginMethods: [CAPPluginMethod] = ["sensors", "capture", "discard", "share"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }

    private typealias Failure = ScanData.ScanError
    private let queue = DispatchQueue(label: "HeadScan.capture", autoreleaseFrequency: .workItem)
    private var pending: CAPPluginCall?
    private var session: AVCaptureSession?
    private var packets = ScanData()
    private var result: Data?
    private var observer: NSObjectProtocol?

    private func camera(_ sensor: String) -> AVCaptureDevice? {
        if sensor == "trueDepth" {
            return AVCaptureDevice.default(.builtInTrueDepthCamera, for: .video, position: .front)
        }
        if #available(iOS 15.4, *), sensor == "lidar" {
            return AVCaptureDevice.default(.builtInLiDARDepthCamera, for: .video, position: .back)
        }
        return nil
    }

    @objc func sensors(_ call: CAPPluginCall) {
        queue.async {
            call.resolve(["sensors": ["trueDepth", "lidar"].filter { self.camera($0) != nil }])
        }
    }

    @objc func capture(_ call: CAPPluginCall) {
        queue.async {
            guard self.pending == nil, let sensor = call.getString("sensor"),
                  let device = self.camera(sensor), call.getBool("consent") == true
            else { call.reject("Select an available sensor and confirm consent."); return }
            self.pending = call
            self.result = nil
            self.observer = NotificationCenter.default.addObserver(
                forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil
            ) { [weak self] _ in
                self?.cancelCapture()
            }
            self.authorize(.video, call: call) {
                self.authorize(.audio, call: call) {
                    do {
                        try self.start(device)
                        self.notifyListeners("recording", data: [:])
                        self.queue.asyncAfter(deadline: .now() + 5) {
                            guard self.pending === call else { return }
                            self.finish(sensor: sensor)
                        }
                    } catch { self.fail(error) }
                }
            }
        }
    }

    private func authorize(_ kind: AVMediaType, call: CAPPluginCall, next: @escaping () -> Void) {
        AVCaptureDevice.requestAccess(for: kind) { allowed in
            self.queue.async {
                guard self.pending === call else { return }
                if allowed { next() } else { self.fail(Failure.denied) }
            }
        }
    }

    private func start(_ device: AVCaptureDevice) throws {
        guard let mic = AVCaptureDevice.default(for: .audio) else { throw Failure.unsupported }
        let capture = AVCaptureSession()
        session = capture
        for device in [device, mic] {
            let input = try AVCaptureDeviceInput(device: device)
            guard capture.canAddInput(input) else { throw Failure.unsupported }
            capture.addInput(input)
        }
        // Select a video format that supports metric depth, without recording RGB.
        let pairs = device.formats.flatMap { video in
            video.supportedDepthDataFormats.compactMap { depth -> (AVCaptureDevice.Format, AVCaptureDevice.Format)? in
                let type = CMFormatDescriptionGetMediaSubType(depth.formatDescription)
                guard type == kCVPixelFormatType_DepthFloat16 || type == kCVPixelFormatType_DepthFloat32
                else { return nil }
                return (video, depth)
            }
        }
        func width(_ format: AVCaptureDevice.Format) -> Int32 {
            CMVideoFormatDescriptionGetDimensions(format.formatDescription).width
        }
        guard let (video, depth) = pairs.max(by: {
            width($0.1) == width($1.1) ? width($0.0) > width($1.0) : width($0.1) < width($1.1)
        }) else { throw Failure.unsupported }
        try device.lockForConfiguration()
        device.activeFormat = video
        device.activeDepthDataFormat = depth
        device.unlockForConfiguration()

        let maps = AVCaptureDepthDataOutput()
        let audio = AVCaptureAudioDataOutput()
        guard capture.canAddOutput(maps) else { throw Failure.unsupported }
        capture.addOutput(maps)
        maps.isFilteringEnabled = false
        maps.setDelegate(self, callbackQueue: queue)
        guard let connection = maps.connection(with: .depthData), capture.canAddOutput(audio)
        else { throw Failure.unsupported }
        connection.isEnabled = true
        capture.addOutput(audio)
        audio.setSampleBufferDelegate(self, queue: queue)
        capture.startRunning()
        guard capture.isRunning else { throw Failure.unsupported }
    }

    public func depthDataOutput(_ output: AVCaptureDepthDataOutput, didOutput data: AVDepthData,
                                timestamp: CMTime, connection: AVCaptureConnection) {
        guard session?.outputs.contains(output) == true, timestamp.isNumeric,
              timestamp.seconds - (packets.depth.last?.time ?? -.infinity) >= 0.065,
              let calibration = data.cameraCalibrationData else { return }
        let map = data.converting(toDepthDataType: kCVPixelFormatType_DepthFloat32).depthDataMap
        guard CVPixelBufferLockBaseAddress(map, .readOnly) == kCVReturnSuccess else { return }
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(map) else { return }
        let width = CVPixelBufferGetWidth(map), height = CVPixelBufferGetHeight(map)
        let step = max(1, (width + 255) / 256)
        let pitch = CVPixelBufferGetBytesPerRow(map)
        var distances = [UInt16]()
        var valid = 0
        for y in stride(from: 0, to: height, by: step) {
            let row = base.advanced(by: y * pitch).assumingMemoryBound(to: Float.self)
            for x in stride(from: 0, to: width, by: step) {
                // Limit background capture. Zero indicates a missing or out-of-range reading.
                let z = row[x]
                if z >= 0.1 && z <= 1.2 {
                    distances.append(UInt16((z * 1000).rounded()).littleEndian)
                    valid += 1
                } else { distances.append(0) }
            }
        }
        guard valid > 0 else { return }
        let k = calibration.intrinsicMatrix
        let size = calibration.intrinsicMatrixReferenceDimensions
        var fields: [String: Any] = [
            "width": width, "height": height, "step": step,
            "absolute": data.depthDataAccuracy == .absolute, "highQuality": data.depthDataQuality == .high,
            "referenceWidth": size.width, "referenceHeight": size.height,
            "fx": k.columns.0.x, "fy": k.columns.1.y, "cx": k.columns.2.x, "cy": k.columns.2.y,
            "distortionCenter": [calibration.lensDistortionCenter.x, calibration.lensDistortionCenter.y],
            "millimetersLE": distances.withUnsafeBytes { Data($0).base64EncodedString() }
        ]
        fields["lensDistortion"] = calibration.lensDistortionLookupTable?.base64EncodedString()
        packets.depth.append(.init(time: timestamp.seconds, fields: fields))
    }

    public func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer,
                              from connection: AVCaptureConnection) {
        let timestamp = CMSampleBufferGetPresentationTimeStamp(sample)
        guard session?.outputs.contains(output) == true, timestamp.isNumeric,
              let description = CMSampleBufferGetFormatDescription(sample),
              let format = CMAudioFormatDescriptionGetStreamBasicDescription(description)?.pointee,
              format.mFormatID == kAudioFormatLinearPCM,
              let block = CMSampleBufferGetDataBuffer(sample) else { return }
        let length = CMBlockBufferGetDataLength(block)
        guard length > 0 else { return }
        var bytes = Data(count: length)
        let status = bytes.withUnsafeMutableBytes {
            CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: $0.baseAddress!)
        }
        guard status == noErr else { return }
        packets.audio.append(.init(time: timestamp.seconds, fields: [
            "sampleRate": format.mSampleRate, "channels": format.mChannelsPerFrame,
            "bits": format.mBitsPerChannel, "flags": format.mFormatFlags,
            "bytesPerFrame": format.mBytesPerFrame, "frames": CMSampleBufferGetNumSamples(sample),
            "pcm": bytes.base64EncodedString()
        ]))
    }

    private func stop() {
        if let observer = observer { NotificationCenter.default.removeObserver(observer) }
        observer = nil
        session?.stopRunning()
        session = nil
        pending = nil
    }

    private func finish(sensor: String) {
        let call = pending
        stop()
        defer { packets = ScanData() }
        do {
            result = try packets.encode(sensor: sensor)
            call?.resolve(["frames": packets.depth.count, "buffers": packets.audio.count])
        } catch { call?.reject(error.localizedDescription) }
    }

    private func fail(_ error: Error) {
        let call = pending
        stop()
        packets = ScanData()
        call?.reject(error.localizedDescription)
    }

    private func cancelCapture() {
        queue.async { self.fail(Failure.cancelled) }
    }

    @objc func discard(_ call: CAPPluginCall) {
        queue.async {
            self.fail(Failure.cancelled)
            self.result = nil
            call.resolve()
        }
    }

    @objc func share(_ call: CAPPluginCall) {
        queue.async {
            guard let data = self.result else { call.reject("No scan"); return }
            let url = FileManager.default.temporaryDirectory
                .appendingPathComponent("head-scan-\(UUID().uuidString).json")
            do { try data.write(to: url, options: [.atomic, .completeFileProtection]) }
            catch { call.reject(error.localizedDescription); return }
            DispatchQueue.main.async {
                guard let presenter = self.bridge?.viewController, presenter.presentedViewController == nil
                else {
                    try? FileManager.default.removeItem(at: url)
                    call.reject("Cannot present share sheet")
                    return
                }
                let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = presenter.view
                sheet.popoverPresentationController?.sourceRect = presenter.view.bounds
                sheet.completionWithItemsHandler = { _, _, _, error in
                    try? FileManager.default.removeItem(at: url)
                    if let error = error { call.reject(error.localizedDescription) }
                    else { call.resolve() }
                }
                presenter.present(sheet, animated: true)
            }
        }
    }
}
