import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { useState } from "react";
import { Check, Copy, FileText } from "lucide-react";
import { SourceDrawer } from "./SourceDrawer"; // We will create this next

interface ChatBubbleProps {
  role: string;
  content: string;
  sources?: {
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
  }[];
}

export function ChatBubble({ role, content, sources }: ChatBubbleProps) {
  const isAssistant = role === "assistant";
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      console.error("Copy failed:", error);
    }
  };
  
  return (
    <div className={`group/message flex flex-col ${isAssistant ? "items-start" : "items-end"} gap-2 mb-4`}>
      <div className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
        <div className={`p-5 lg:p-7 rounded-3xl max-w-[95%] lg:max-w-[88%] shadow-sm 
          ${isAssistant ? "animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-100 dark:border-zinc-800 rounded-bl-none" 
          : "bg-blue-600 text-white rounded-br-none font-medium shadow-blue-500/10"}`}>
          <div className="text-[16px] lg:text-[17px] leading-relaxed">
            {isAssistant ? <MarkdownRenderer content={content} /> : content}
          </div>
        </div>
      </div>

      {isAssistant ? (
        <div className="ml-4 mt-1 flex flex-wrap items-center gap-3">
          <CopyButton copied={copied} onCopy={copyMessage} label={copied ? "Copied" : "Copy response"} />
          {sources && sources.length > 0 && (
            <button
              onClick={() => setIsDrawerOpen(true)}
              className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 transition-colors hover:text-blue-600"
            >
              <FileText size={14} />
              View Sources ({sources.length})
            </button>
          )}
        </div>
      ) : (
        <div className="mr-2 opacity-0 transition-opacity group-hover/message:opacity-100">
          <CopyButton copied={copied} onCopy={copyMessage} label={copied ? "Copied" : "Copy prompt"} />
        </div>
      )}

      {/* THE DRAWER */}
      {isAssistant && sources && sources.length > 0 && (
        <SourceDrawer 
          isOpen={isDrawerOpen} 
          onClose={() => setIsDrawerOpen(false)} 
          sources={sources} 
        />
      )}
    </div>
  );
}

function CopyButton({ copied, onCopy, label }: { copied: boolean; onCopy: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onCopy}
      className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 transition-colors hover:text-blue-600"
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {label}
    </button>
  );
}
