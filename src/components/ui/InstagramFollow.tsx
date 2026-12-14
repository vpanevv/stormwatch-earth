import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/site";

/**
 * "Give an orbit follow on Instagram", and the account next to it: a mono line under the landing's nav. On phones
 * the handle folds into the icon so the line fits.
 */
export function InstagramFollow({ className = "" }: { className?: string }) {
  return (
    <p className={`flex items-center gap-2.5 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] text-mute sm:gap-3 sm:text-[12px] sm:tracking-[0.16em] ${className}`}>
      <span>Give an orbit follow on Instagram</span>
      <a
        href={INSTAGRAM_URL}
        data-umami-event="Instagram"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`StormWatch on Instagram, ${INSTAGRAM_HANDLE} (opens in a new tab)`}
        className="-mx-2 -my-3 flex items-center gap-1.5 px-2 py-3 text-accent transition-colors hover:text-accent-soft"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
        </svg>
        <span className="hidden normal-case sm:inline">{INSTAGRAM_HANDLE}</span>
        <span aria-hidden>↗</span>
      </a>
    </p>
  );
}
