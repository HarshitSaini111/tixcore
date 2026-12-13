import { useEffect, useState } from "react";
import QRCode from "qrcode";

// The ticket's QR code, drawn as SVG in the browser (the code never leaves for a third-party QR service).
export default function TicketQR({ code, used }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(code, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#07070a", light: "#ffffff" } }).then(setSvg);
  }, [code]);

  return (
    <div className="mx-auto w-full max-w-xs">
      <div className="relative rounded-[28px] bg-white p-5 shadow-[0_0_80px_rgba(255,92,138,0.25)]">
        {/* qrcode's output is generated locally from our own code string, so this is safe to inject */}
        <div role="img" aria-label={`Ticket QR code ${code}`} className={used ? "opacity-20" : ""} dangerouslySetInnerHTML={{ __html: svg }} />
        {used && (
          <p className="absolute inset-0 flex items-center justify-center font-display text-4xl uppercase text-ink">Used</p>
        )}
      </div>
      <p className="mt-3 break-all text-center font-mono text-[11px] text-mute">{code}</p>
      <p className="mt-1 text-center text-xs text-mute">{used ? "Checked in at the door." : "Show this at the entrance. Screenshots work too."}</p>
    </div>
  );
}
