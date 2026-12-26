import AppKit
import WebKit
import UniformTypeIdentifiers

final class Studio: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKUIDelegate, WKNavigationDelegate {
    let home = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("HallowVoice")
    lazy var worker = Worker(home: home)
    var window: NSWindow!
    var web: WKWebView!
    var target: URL?
    var staging: URL?
    var writer: FileHandle?
    var rendering = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let appMenu = NSMenu()
        menu.addItem(withTitle: "HallowVoice", action: nil, keyEquivalent: "").submenu = appMenu
        appMenu.addItem(withTitle: "About HallowVoice", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide HallowVoice", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit HallowVoice", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = NSMenu(title: "File")
        menu.addItem(withTitle: "File", action: nil, keyEquivalent: "").submenu=file
        file.addItem(withTitle: "Save WAV…", action: #selector(saveTake), keyEquivalent: "s").target=self
        file.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = NSMenu(title: "Edit")
        menu.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu=edit
        for (title, action, key) in [("Undo","undo:","z"),("Redo","redo:","Z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")] {
            edit.addItem(withTitle:title, action:Selector(action), keyEquivalent:key)
        }
        NSApp.mainMenu = menu
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "voice")
        web = WKWebView(frame:.zero, configuration:config)
        web.uiDelegate=self
        web.navigationDelegate=self
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:1050,height:745),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.contentView=web
        window.title="HallowVoice"
        window.minSize=NSSize(width:690,height:510)
        window.setFrameAutosaveName("HallowVoiceStudio")
        window.isReleasedWhenClosed=false
        if !window.setFrameUsingName("HallowVoiceStudio") { window.center() }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        do { try load() } catch {
            let alert=NSAlert()
            alert.messageText="HallowVoice needs its local engine"
            alert.informativeText="Run the setup script from the HallowVoice repository on this Mac, then reopen the app. Check that the local voice configuration is valid."
            alert.runModal()
            NSApp.terminate(nil)
        }
    }

    func load() throws {
        let fs=FileManager.default
        guard fs.isExecutableFile(atPath:home.appendingPathComponent("py/bin/python").path),
              fs.fileExists(atPath:home.appendingPathComponent("model/model.safetensors").path) else { throw StudioError.unavailable }
        func read(_ file:String) throws -> [Any] {
            let url=home.appendingPathComponent("voices/"+file)
            if !fs.fileExists(atPath:url.path) { return [] }
            guard let value=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as? [Any] else { throw StudioError.invalid }
            return value
        }
        let names=try read("profiles.json").map { obj -> String in
            guard let name=(obj as? [String:Any])?["name"] as? String else { throw StudioError.invalid }
            return name
        }
        let settings:[String:Any]=["names":names,"phrases":try read("phrases.json"),"comparison":try read("comparison.json")]
        let encoded=try JSONSerialization.data(withJSONObject:settings).base64EncodedString()
        func resource(_ file:String) throws -> String {
            try String(contentsOf:Bundle.main.resourceURL!.appendingPathComponent("Web/"+file),encoding:.utf8)
        }
        let grams=try String(contentsOf:home.appendingPathComponent("assets/grams.js"),encoding:.utf8)
        var js="const local=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('"+encoded+"'),c=>c.charCodeAt(0))));\n"+grams+"\n"
        for file in ["bridge.js","compare.js","planner.js","studio.js"] { js += try resource(file)+"\n" }
        let html=try resource("index.html").replacingOccurrences(of:"/* STYLE */",with:resource("style.css")).replacingOccurrences(of:"/* SCRIPT */",with:js)
        web.loadHTMLString(html,baseURL:nil)
    }

    @objc func saveTake() {
        web.evaluateJavaScript("if(lastBlob){saveWav(lastBlob,$('download').download)}else{message('Generate a take before saving.')}") { _,_ in }
    }
    func discard() {
        try? writer?.close()
        if let staging {try? FileManager.default.removeItem(at:staging)}
        staging=nil; target=nil; writer=nil
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame, let body=message.body as? [String:Any],let action=body["action"] as? String else { reply(nil,"Invalid request");return }
        do {
            switch action {
            case "render":
                guard !rendering else {reply(nil,"Wait for the current phrase to finish.");return}
                let data=try JSONSerialization.data(withJSONObject:body)
                rendering=true
                worker.queue.async { [self] in
                    let value=try? worker.request(data)
                    DispatchQueue.main.async { [self] in
                        rendering=false
                        if let value {reply(value,nil)} else {reply(nil,"Could not generate speech. Check your sample or try a shorter phrase.")}
                    }
                }
            case "begin":
                guard writer==nil else {throw StudioError.invalid}
                let panel=NSSavePanel()
                panel.allowedContentTypes=[.wav]
                panel.nameFieldStringValue=((body["name"] as? String ?? "HallowVoice-AI.wav") as NSString).lastPathComponent
                panel.beginSheetModal(for:window){ [self] response in
                    guard response == .OK,let dest=panel.url else {reply(false,nil);return}
                    let temp=dest.deletingLastPathComponent().appendingPathComponent("."+UUID().uuidString+".tmp")
                    do {
                        try Data().write(to:temp,options:.withoutOverwriting)
                        staging=temp;target=dest;writer=try FileHandle(forWritingTo:temp)
                        reply(true,nil)
                    } catch {discard();reply(nil,"Cannot create WAV")}
                }
            case "append":
                guard let writer,let raw=body["chunk"] as? String,let bytes=Data(base64Encoded:raw) else {throw StudioError.invalid}
                try writer.write(contentsOf:bytes);reply(true,nil)
            case "finish":
                guard let writer,let staging,let target else {throw StudioError.invalid}
                try writer.close()
                guard rename(staging.path,target.path)==0 else {throw StudioError.invalid}
                self.writer=nil;self.staging=nil;self.target=nil
                reply(true,nil)
            case "cancel": discard();reply(true,nil)
            default:throw StudioError.invalid
            }
        } catch {discard();reply(nil,"Operation failed")}
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url?.scheme=="about" ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void) {
        let a=NSAlert();a.messageText=message;a.addButton(withTitle:"Continue");a.addButton(withTitle:"Cancel")
        a.beginSheetModal(for:window){ completionHandler($0 == .alertFirstButtonReturn) }
    }
    func webView(_ webView:WKWebView,runJavaScriptAlertPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping()->Void){
        let a=NSAlert();a.messageText=message;a.beginSheetModal(for:window){_ in completionHandler()}
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void) {
        let p=NSOpenPanel();p.allowedContentTypes=[.audio];p.beginSheetModal(for:window){completionHandler($0 == .OK ? p.urls:nil)}
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){discard();worker.stop()}
}

signal(SIGPIPE,SIG_IGN)
let app=NSApplication.shared
let studio=Studio()
app.delegate=studio
app.setActivationPolicy(.regular)
app.run()
