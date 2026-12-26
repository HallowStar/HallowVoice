import AppKit

let dir = URL(fileURLWithPath: CommandLine.arguments[1])
for pointSize in [16,32,128,256,512] {
    for scale in [1,2] {
        let pixels = pointSize * scale
        let rep = NSBitmapImageRep(bitmapDataPlanes:nil, pixelsWide:pixels, pixelsHigh:pixels,
             bitsPerSample:8, samplesPerPixel:4, hasAlpha:true, isPlanar:false,
             colorSpaceName:.deviceRGB, bytesPerRow:0, bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        let context = NSGraphicsContext(bitmapImageRep:rep)!
        NSGraphicsContext.current = context
        let factor = CGFloat(pixels) / 1024
        context.cgContext.scaleBy(x:factor,y:factor)
        let tile = NSBezierPath(roundedRect:NSRect(x:96,y:96,width:832,height:832),xRadius:196,yRadius:196)
        NSGraphicsContext.saveGraphicsState()
        let shadow = NSShadow()
        shadow.shadowBlurRadius = 26 * factor
        shadow.shadowOffset = NSSize(width:0,height:-14 * factor)
        shadow.shadowColor = .black.withAlphaComponent(0.35)
        shadow.set()
        NSColor.black.setFill()
        tile.fill()
        NSGraphicsContext.restoreGraphicsState()
        NSGradient(starting:NSColor(srgbRed:0.03,green:0.67,blue:0.55,alpha:1),
                   ending:NSColor(srgbRed:0,green:0.24,blue:0.23,alpha:1))!.draw(in:tile, angle:-74)
        for (i,h) in [166,486,258,108,258,486,166].enumerated() {
            let rect = NSRect(x:211+90*i,y:512-h/2,width:62,height:h)
            (i == 3 ? NSColor(srgbRed:1,green:0.78,blue:0.4,alpha:1) : NSColor.white).setFill()
            NSBezierPath(roundedRect:rect,xRadius:31,yRadius:31).fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 1 ? "" : "@2x"
        let name = "icon_\(pointSize)x\(pointSize)\(suffix).png"
        try rep.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(name))
    }
}
