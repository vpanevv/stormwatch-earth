import { REPO_URL, SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * The frame of StormWatch's plain reading pages (/lightning/…): header, breadcrumb, footer links. Server-rendered
 * HTML only, so search engines read every word without running the 3D app. The page scrolls in its own box because
 * the app's <body> doesn't scroll.
 */

export type Crumb = { name: string; href: string };

export function breadcrumbLd(crumbs: Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE_URL}${c.href}` })),
  };
}

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />;
}

export function SeoPage({ crumbs, liveHref = "/", liveLabel = "Open the live globe →", children }: { crumbs: Crumb[]; liveHref?: string; liveLabel?: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 overflow-y-auto bg-void text-ink">
      <header className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4 lg:px-12">
        <a href="/" className="font-serif text-[26px] leading-none">
          StormWatch<span className="text-accent">.</span>
        </a>
        <a href={liveHref} className="shrink-0 border border-accent/50 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-accent hover:bg-accent/10">
          {liveLabel}
        </a>
      </header>

      <main className="mx-auto max-w-[860px] px-6 pb-20 pt-10 text-[17px] leading-relaxed text-[#c9cfd6]">
        <nav aria-label="Breadcrumb" className="font-mono text-[11px] uppercase tracking-[0.16em] text-mute">
          {crumbs.map((c, i) =>
            i < crumbs.length - 1 ? (
              <span key={c.href}>
                <a href={c.href} className="hover:text-ink">
                  {c.name}
                </a>
                <span aria-hidden className="mx-2 text-faint">
                  /
                </span>
              </span>
            ) : (
              <span key={c.href} aria-current="page" className="text-ink/80">
                {c.name}
              </span>
            ),
          )}
        </nav>
        {children}
      </main>

      <footer className="border-t border-white/10 px-6 py-8 font-mono text-[11px] uppercase tracking-[0.16em] text-mute lg:px-12">
        <div className="mx-auto flex max-w-[860px] flex-wrap gap-x-6 gap-y-2">
          <a href="/" className="hover:text-ink">
            Live lightning map
          </a>
          <a href="/lightning" className="hover:text-ink">
            Lightning by city
          </a>
          <a href="/aurora" className="hover:text-ink">
            Aurora lights tonight
          </a>
          <a href="/how-it-works" className="hover:text-ink">
            How it works
          </a>
          <a href={REPO_URL} rel="noopener" className="hover:text-ink">
            Open source ↗
          </a>
          <span className="text-faint">
            {SITE_NAME} · Lightning: NASA LIS/OTD, NOAA GOES, Xweather · Aurora: NOAA SWPC
          </span>
        </div>
      </footer>
    </div>
  );
}

export function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mt-14 font-display text-[28px] font-semibold leading-tight text-[#ece8e0] [font-stretch:85%]">
      {children}
    </h2>
  );
}

export function Stat({ value, label }: { value: React.ReactNode; label: React.ReactNode }) {
  return (
    <div className="border border-white/10 bg-white/[0.02] px-4 py-3.5">
      <div className="font-display text-[30px] font-semibold leading-none text-[#ece8e0] [font-stretch:85%]">{value}</div>
      <div className="mt-2 font-mono text-[11px] uppercase leading-snug tracking-[0.12em] text-mute">{label}</div>
    </div>
  );
}

export function Faq({ items }: { items: [string, string][] }) {
  return (
    <dl className="mt-4 divide-y divide-white/10 border-y border-white/10">
      {items.map(([q, a]) => (
        <div key={q} className="py-4">
          <dt className="text-[18px] text-[#ece8e0]">{q}</dt>
          <dd className="mt-1.5">{a}</dd>
        </div>
      ))}
    </dl>
  );
}

export const faqLd = (items: [string, string][]) => ({
  "@type": "FAQPage",
  mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

export const linkCls = "text-[#ece8e0] underline decoration-white/25 underline-offset-4 hover:text-accent hover:decoration-accent/60";
