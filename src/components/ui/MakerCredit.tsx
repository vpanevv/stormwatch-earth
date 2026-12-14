"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { MAKER, SUPPORT_URL } from "@/lib/site";

const LINK = "transition-colors hover:text-accent";

/**
 * Under the landing's chips: the maker's credit, then the Buy Me a Coffee link, on one mono caps line (after Watched's
 * landing foot). The credit always shows. The line never wraps, so it is measured: where the whole ask doesn't fit
 * beside the credit, its short form does ("Help keep this free :)"), and where that doesn't either (a phone), the whole
 * ask takes a line of its own under the credit: StormWatch has no other place that carries it. The forms not shown stay
 * laid out (absolute, hidden), and only widths are measured, so the answer never flips back and forth.
 */
export function MakerCredit({ className = "" }: { className?: string }) {
  const footRef = useRef<HTMLDivElement>(null);
  const creditRef = useRef<HTMLAnchorElement>(null);
  const sepRef = useRef<HTMLSpanElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const fullRef = useRef<HTMLSpanElement>(null);
  const shortRef = useRef<HTMLSpanElement>(null);
  const [ask, setAsk] = useState<"full" | "short" | "stack">("full");

  useLayoutEffect(() => {
    const foot = footRef.current;
    if (!foot) return;
    const outer = (el: HTMLElement | null) => {
      if (!el) return 0;
      const cs = getComputedStyle(el);
      return el.offsetWidth + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight);
    };
    const fit = () => {
      const link = linkRef.current, full = fullRef.current, short = shortRef.current;
      if (!link || !full || !short) return;
      // The arrow and gap: what the link has beyond the form it shows.
      const shown = link.dataset.ask === "short" ? short : full;
      const base = outer(creditRef.current) + outer(sepRef.current) + (link.offsetWidth - shown.offsetWidth);
      const room = foot.clientWidth + 0.5;
      setAsk(base + full.offsetWidth <= room ? "full" : base + short.offsetWidth <= room ? "short" : "stack");
    };
    fit();
    const ro = new ResizeObserver(fit);
    for (const el of [foot, creditRef.current, fullRef.current, shortRef.current]) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hidden = "absolute invisible pointer-events-none";
  // Tall hit areas on one line; when stacked, short enough that the two rows' areas don't overlap.
  const pad = ask === "stack" ? "-my-2 py-2" : "-my-3 py-3";
  return (
    <div
      ref={footRef}
      className={`relative flex items-baseline whitespace-nowrap ${ask === "stack" ? "flex-wrap gap-y-2.5" : ""} font-mono text-[11px] uppercase tracking-[0.12em] text-mute sm:text-[12px] sm:tracking-[0.16em] ${className}`}
    >
      <a ref={creditRef} href={MAKER.url} target="_blank" rel="noopener noreferrer" className={`flex-none ${pad} ${LINK}`}>
        Built by {MAKER.handle}
      </a>
      <span className={`inline-flex flex-none items-baseline ${ask === "stack" ? "basis-full" : ""}`}>
        <span ref={sepRef} aria-hidden className={`mx-[0.7em] text-faint ${ask === "stack" ? hidden : ""}`}>
          ·
        </span>
        <a
          ref={linkRef}
          href={SUPPORT_URL}
          target="_blank"
          rel="noopener"
          data-umami-event="Buy me a coffee"
          data-umami-event-from="landing"
          data-ask={ask === "short" ? "short" : "full"}
          className={`inline-flex items-baseline gap-1.5 ${pad} ${LINK}`}
        >
          <span ref={fullRef} className={ask === "short" ? hidden : ""}>
            Help keep StormWatch free :)
          </span>
          <span ref={shortRef} className={ask === "short" ? "" : hidden}>
            Help keep this free :)
          </span>
          <span aria-hidden>↗</span>
        </a>
      </span>
    </div>
  );
}
