// Draws the app icon: the four-square mark from the web UI header (web/src/app/globals.css,
// `.mark`), teal on white. Run from ios/:  swift scripts/make-icon.swift
import AppKit

let size = 1024
let mark: CGFloat = 560, gap: CGFloat = 56
let square = (mark - gap) / 2
let origin = (CGFloat(size) - mark) / 2
let space = CGColorSpaceCreateDeviceRGB()
let context = CGContext(
    data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space,
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
)!
context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
context.fill(CGRect(x: 0, y: 0, width: size, height: size))
// Top-left and bottom-right are the accent at 45% on white; the other two are solid.
let solid = CGColor(red: 15 / 255, green: 143 / 255, blue: 176 / 255, alpha: 1)
let pale = CGColor(red: 147 / 255, green: 205 / 255, blue: 219 / 255, alpha: 1)
for (column, row, color) in [(0, 1, pale), (1, 1, solid), (0, 0, solid), (1, 0, pale)] {
    let rect = CGRect(
        x: origin + CGFloat(column) * (square + gap), y: origin + CGFloat(row) * (square + gap),
        width: square, height: square
    )
    context.addPath(CGPath(roundedRect: rect, cornerWidth: 18, cornerHeight: 18, transform: nil))
    context.setFillColor(color)
    context.fillPath()
}
let image = NSBitmapImageRep(cgImage: context.makeImage()!)
let out = URL(fileURLWithPath: "ClinicTwin/Assets.xcassets/AppIcon.appiconset/icon-1024.png")
try image.representation(using: .png, properties: [:])!.write(to: out)
print("wrote \(out.path)")
