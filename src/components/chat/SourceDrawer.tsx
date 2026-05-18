import { ExternalLink, X } from "lucide-react";
import { useEffect } from "react";

interface Source {
  content: string;
  parentContent?: string;
  page: string;
  title?: string;
  university?: string;
  category?: string;
  sourceKind?: string;
  hierarchy?: string;
  sourceUrl?: string;
  sourceYear?: number;
  score?: number;
}

interface SourceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sources: Source[];
}

function decodeHtml(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function cleanExcerpt(value: string) {
  const noisyPhrases = [
    "QAU Alumni!",
    "CMS Faculty Login",
    "Students Login",
    "Staff login",
    "Instructions for Online Payment",
    "HMS ORIC QEC",
    "Affiliated ICT Colleges",
    "Institutes Research Repository",
    "ODL Downloads Library JOBs Contact",
    "Alumni @QAU",
    "QAU Mail",
    "Jobs @QAU",
    "QAU News",
    "QAU Events",
    "Microsoft Account",
    "International Students Welfare Society",
    "Toggle navigation",
    "Recently added item(s)",
    "All Rights Reserved",
    "Enter your e-mail address",
    "Remember Me",
    "Forgot Password?",
  ];

  let cleaned = decodeHtml(value || "");
  noisyPhrases.forEach((phrase) => {
    cleaned = cleaned.replaceAll(phrase, " ");
  });

  return cleaned
    .split(/\n+/)
    .map(line => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter(line => !/^[-–>×\s]+$/.test(line))
    .join("\n\n")
    .slice(0, 1200);
}

function getSourceLabel(sourceKind?: string) {
  if (sourceKind === "job_market") return "Job-market evidence";
  if (sourceKind === "career") return "Career roadmap";
  if (sourceKind === "university") return "University document";
  return "Source document";
}

function getOpenSourceLabel(sourceUrl?: string) {
  if (!sourceUrl) return "Open Source";
  if (/ufs\.sh|uploadthing/i.test(sourceUrl)) return "Open Uploaded File";
  return "View Official Resource";
}

function hasUsablePage(page?: string) {
  const normalized = String(page || "").trim().toLowerCase();
  return normalized.length > 0 && normalized !== "unknown" && normalized !== "n/a";
}

function isPdfSource(sourceUrl?: string) {
  return /\.pdf($|[?#])/i.test(String(sourceUrl || ""));
}

function isUploadedSource(sourceUrl?: string) {
  return /ufs\.sh|uploadthing/i.test(String(sourceUrl || ""));
}

function getVerificationText(source: Source) {
  const pageText = hasUsablePage(source.page) ? `page ${source.page}` : "";
  const title = source.title || getSourceLabel(source.sourceKind).toLowerCase();
  const category = source.category ? source.category.toLowerCase() : "the relevant section";

  if (!source.sourceUrl) {
    return pageText
      ? `This older record has no stored link. Use the source title "${title}" and check ${pageText}.`
      : `This older record has no stored link. Use the source title "${title}" to verify it in the original material.`;
  }

  if (source.sourceKind === "job_market") {
    return pageText
      ? `Open the job-market report and check ${pageText} for the cited evidence.`
      : `Open the job-market report and check the relevant section for the cited evidence.`;
  }

  if (isUploadedSource(source.sourceUrl)) {
    return pageText
      ? `Open the uploaded file and check ${pageText} for "${title}".`
      : `Open the uploaded file and search for "${title}" or the ${category} section.`;
  }

  if (isPdfSource(source.sourceUrl)) {
    return pageText
      ? `Open the official PDF and check ${pageText} for "${title}".`
      : `Open the official PDF and search for "${title}" or the ${category} section.`;
  }

  return `Open the official webpage and search for "${title}" or the ${category} section.`;
}

export function SourceDrawer({ isOpen, onClose, sources }: SourceDrawerProps) {
  // Prevent scrolling when drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => { document.body.style.overflow = "unset"; };
  }, [isOpen]);

  return (
    <>
      {/* Overlay Backdrop */}
      <div 
        className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-50 transition-opacity duration-300 
        ${isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={onClose}
      />

      {/* Drawer Panel */}
      <div className={`fixed right-0 top-0 h-full w-full sm:w-[640px] bg-white dark:bg-zinc-950 z-[60] shadow-2xl 
        transform transition-transform duration-500 ease-in-out border-l border-zinc-200 dark:border-zinc-800
        ${isOpen ? "translate-x-0" : "translate-x-full"}`}>
        
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-zinc-100 dark:border-zinc-900">
          <div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Verified Sources</h2>
            <p className="text-sm text-zinc-500 mt-1">Open each source and verify it using the guidance below.</p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-900 rounded-full transition-colors"
          >
            <X size={24} className="text-zinc-500" />
          </button>
        </div>

        {/* Content Area */}
        <div className="p-6 overflow-y-auto h-[calc(100%-100px)] space-y-5 pb-20">
          {sources.map((source, i) => {
            const excerpt = cleanExcerpt(source.parentContent || source.content || "");

            return (
            <div 
              key={i} 
              className="group overflow-hidden rounded-2xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-100 dark:border-zinc-800 hover:border-blue-200 dark:hover:border-blue-900/50 transition-all"
            >
              <div className="flex justify-between items-start gap-4 p-5 border-b border-zinc-200/70 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-sm font-black tracking-tight text-zinc-900 dark:text-zinc-100">
                      {source.title || "Document Excerpt"}
                    </h3>
                    {source.hierarchy && (
                      <p className="mt-1 text-[11px] font-mono text-zinc-500 break-all">
                        {source.hierarchy}
                      </p>
                    )}
                  </div>
                </div>
                <span className="shrink-0 text-[10px] bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 px-3 py-1 rounded-full font-bold border border-blue-100 dark:border-blue-900/30">
                  PAGE {source.page}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 p-5 text-xs">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Origin</p>
                  <p className="mt-1 font-semibold text-zinc-700 dark:text-zinc-300">{source.university || "General"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Category</p>
                  <p className="mt-1 font-semibold text-blue-600 dark:text-blue-400">{source.category || "General"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Kind</p>
                  <p className="mt-1 font-semibold text-amber-700 dark:text-amber-400">{source.sourceKind || "source"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Year</p>
                  <p className="mt-1 font-semibold text-indigo-600 dark:text-indigo-400">{source.sourceYear || "Unknown"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Match</p>
                  <p className="mt-1 font-semibold text-emerald-600">{typeof source.score === "number" ? source.score : "N/A"}</p>
                </div>
              </div>
              <div className="mx-5 mb-5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">How to verify</p>
                <p className="mt-2 text-sm leading-6 text-zinc-700 dark:text-zinc-300">
                  {getVerificationText(source)}
                </p>
                {source.sourceUrl ? (
                  <a
                    href={source.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-black uppercase tracking-widest text-white transition-colors hover:bg-blue-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {getOpenSourceLabel(source.sourceUrl)}
                  </a>
                ) : (
                  <p className="mt-4 text-xs font-semibold text-zinc-500">
                    No source link was stored for this older record.
                  </p>
                )}
                {excerpt && (
                  <details className="mt-4">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200">
                      Preview extracted text
                    </summary>
                    <p className="mt-3 whitespace-pre-line text-[13px] leading-6 text-zinc-600 dark:text-zinc-400">
                      {excerpt}
                    </p>
                  </details>
                )}
              </div>
            </div>
          )})}

          {sources.length === 0 && (
            <div className="text-center py-20">
              <p className="text-zinc-500 italic">No specific snippets were found for this query.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
