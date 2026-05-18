"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { Send, LogIn, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ChatInput({ onSendMessage, isLoading }: { 
  onSendMessage: (msg: string) => void, 
  isLoading: boolean 
}) {
  const { isSignedIn } = useAuth();
  const [val, setVal] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.style.height = "0px";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
    textarea.style.overflowY = textarea.scrollHeight > 160 ? "auto" : "hidden";
  }, [val]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!isSignedIn) {
      // Force a hard redirect to ensure Clerk catches the route
      window.location.href = "/sign-in"; 
      return;
    }

    if (val.trim() && !isLoading) {
      onSendMessage(val);
      setVal("");
    }
  };

  return (
    <form 
      onSubmit={handleSubmit} 
      className="flex items-end gap-3 bg-white dark:bg-zinc-900 p-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl transition-all focus-within:border-blue-500/50"
    >
      <div className="flex-1 relative flex items-end">
        {!isSignedIn && (
          <Sparkles className="absolute left-3 bottom-4 w-3.5 h-3.5 text-blue-500 animate-pulse" />
        )}
        <textarea
          ref={textareaRef}
          value={val} 
          onChange={(e) => setVal(e.target.value)} 
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={1}
          placeholder={isSignedIn ? "Ask about programs or roadmap..." : "Login to start your trajectory..."} 
          className={`min-h-11 max-h-40 w-full resize-none bg-transparent px-3 py-3 text-[16px] leading-6 text-zinc-900 outline-none placeholder:text-zinc-500 dark:text-white dark:placeholder:text-zinc-400 sleek-scrollbar ${!isSignedIn ? 'pl-10' : ''}`} 
        />
      </div>
      
      <Button 
        type="submit" 
        disabled={!!isLoading || (isSignedIn && !val.trim())} 
        className={`${!isSignedIn ? 'bg-amber-500 hover:bg-amber-600' : 'bg-blue-600 hover:bg-blue-700'} w-11 h-11 rounded-xl shrink-0 transition-all shadow-lg flex items-center justify-center`}
      >
        {isSignedIn ? <Send className="h-4 w-4 text-white" /> : <LogIn className="h-4 w-4 text-white" />}
      </Button>
    </form>
  );
}
