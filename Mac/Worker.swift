import Foundation

enum StudioError: Error { case unavailable, generation, invalid }

final class Worker {
    let home: URL
    let queue = DispatchQueue(label: "voice.worker", qos: .userInitiated)
    private var child: Process?
    private var input: FileHandle?
    private var output: FileHandle?

    init(home: URL) { self.home = home }

    private func start() throws {
        if child?.isRunning == true { return }
        let task = Process()
        let writer = Pipe(), reader = Pipe()
        task.executableURL = home.appendingPathComponent("py/bin/python")
        let path = Bundle.main.resourceURL!.appendingPathComponent("Engine/worker.py").path
        task.arguments = ["-B", "-u", path]
        task.currentDirectoryURL = home
        task.environment = [
            "HALLOW_HOME":home.path, "HOME":NSHomeDirectory(), "TMPDIR":NSTemporaryDirectory(),
            "LANG":"en_US.UTF-8", "PATH":"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin",
            "PYTHONNOUSERSITE":"1", "HF_HUB_DISABLE_PROGRESS_BARS":"1"
        ]
        task.standardInput = writer
        task.standardOutput = reader
        task.standardError = FileHandle.nullDevice
        try task.run()
        child = task
        input = writer.fileHandleForWriting
        output = reader.fileHandleForReading
    }

    func request(_ message: Data) throws -> String {
        try start()
        guard let input, let output else { throw StudioError.unavailable }
        try input.write(contentsOf: message + Data([10]))
        var line = Data()
        while line.last != 10 {
            let bytes = output.availableData
            if bytes.isEmpty || line.count > 6_000_000 { throw StudioError.unavailable }
            line.append(bytes)
        }
        let response = String(decoding: line.dropLast(), as: UTF8.self)
        guard response.hasPrefix("UklG") else { throw StudioError.generation }
        return response
    }

    func stop() {
        try? input?.close()
        if child?.isRunning == true { child?.terminate() }
    }
}
