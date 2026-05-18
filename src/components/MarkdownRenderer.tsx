"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from 'remark-gfm';
// @ts-ignore
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
// @ts-ignore
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]} // 👈 This enables the table rendering logic
      components={{
        // Headers: Set to medium weight for a cleaner look
        h1: ({ node, ...props }) => <h1 className="text-xl font-bold mb-4 text-zinc-950 dark:text-white tracking-tight" {...props} />,
        h2: ({ node, ...props }) => <h2 className="text-lg font-semibold mb-3 text-zinc-900 dark:text-zinc-100 tracking-tight" {...props} />,
        h3: ({ node, ...props }) => <h3 className="text-md font-semibold mb-2 text-zinc-900 dark:text-zinc-200" {...props} />,
        
        // Paragraphs: Switched back to normal weight for a premium feel
        p: ({ node, ...props }) => (
          <p className="mb-4 last:mb-0 leading-relaxed text-zinc-950 dark:text-zinc-200 font-normal" {...props} />
        ),

        // Lists: Normal weight with clean spacing
        ul: ({ node, ...props }) => <ul className="list-disc ml-6 mb-4 space-y-2 text-zinc-950 dark:text-zinc-300 font-normal" {...props} />,
        ol: ({ node, ...props }) => <ol className="list-decimal ml-6 mb-4 space-y-2 text-zinc-950 dark:text-zinc-300 font-normal" {...props} />,
        li: ({ node, ...props }) => <li className="leading-relaxed font-normal" {...props} />,

        // Bold text: Only bold when the AI explicitly wants it to be
        strong: ({ node, ...props }) => <strong className="font-bold text-black dark:text-white" {...props} />,
        
        // Tables: Refined and light
        table: ({ node, ...props }) => (
          <div className="overflow-x-auto my-6 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm bg-white dark:bg-zinc-900">
            <table className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-800" {...props} />
          </div>
        ),
        thead: ({ node, ...props }) => <thead className="bg-zinc-50 dark:bg-zinc-800/50" {...props} />,
        th: ({ node, ...props }) => (
          <th className="px-4 py-3 text-left text-[10px] font-black uppercase tracking-[0.15em] text-zinc-500 dark:text-zinc-400" {...props} />
        ),
        td: ({ node, ...props }) => (
          <td className="px-4 py-3 text-sm text-zinc-900 dark:text-zinc-300 font-normal border-t border-zinc-100 dark:border-zinc-800" {...props} />
        ),
        tr: ({ node, ...props }) => (
          <tr className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors" {...props} />
        ),

        code({ node, inline, className, children, ...props }: any) {
          const match = /language-(\w+)/.exec(className || "");
          return !inline && match ? (
            <div className="rounded-xl overflow-hidden my-6 border border-zinc-200 dark:border-zinc-800 shadow-lg">
              <SyntaxHighlighter
                style={vscDarkPlus}
                language={match[1]}
                PreTag="div"
                {...props}
              >
                {String(children).replace(/\n$/, "")}
              </SyntaxHighlighter>
            </div>
          ) : (
            <code className="bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded text-blue-700 dark:text-blue-400 font-mono text-[11px] font-semibold" {...props}>
              {children}
            </code>
          );
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}