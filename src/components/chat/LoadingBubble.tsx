export function LoadingBubble() {
  return (
    <div className="flex justify-start animate-in fade-in duration-300">
      <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 p-5 rounded-3xl rounded-bl-none shadow-sm flex items-center gap-3">
        <div className="flex gap-1.5">
          <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
          <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
          <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
        </div>
        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Strategizing...</span>
      </div>
    </div>
  );
}