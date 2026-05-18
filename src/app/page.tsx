"use client";

import { useState, useEffect } from "react";
import { useTheme } from "next-themes";
import { useAuth, useUser } from "@clerk/nextjs";
import { useChat } from "@/hooks/use-chat";

// Atomic Components
import { Sidebar } from "@/components/sidebar/Sidebar";
import { ChatBubble } from "@/components/chat/ChatBubble";
import { LoadingBubble } from "@/components/chat/LoadingBubble";
import ChatInput from "@/components/chat/ChatInput";
import { StudentProfilePanel } from "@/components/chat/StudentProfilePanel";

// UI Components
import { Button } from "@/components/ui/button";
import { DeleteModal } from "@/components/DeleteModal";
import { 
  Moon, Sun, LayoutDashboard,
  Menu, ChevronDown, Compass, GraduationCap, WalletCards, BriefcaseBusiness, UserRound, FileText
} from "lucide-react";

const starterPrompts = [
  {
    icon: Compass,
    label: "Guide me step by step",
    prompt: "Hi, I am confused about choosing a degree. Can you guide me step by step?",
  },
  {
    icon: GraduationCap,
    label: "Recommend a degree",
    prompt: "My background is pre-engineering and I like programming, math, and AI. Which degree should I choose?",
  },
  {
    icon: WalletCards,
    label: "Compare fees",
    prompt: "Compare the fee structure and affordability of QAU, COMSATS, NUST, and UET Lahore for computing programs.",
  },
  {
    icon: BriefcaseBusiness,
    label: "Job-market advice",
    prompt: "Which computing degree has better job-market scope in Pakistan and globally: CS, Software Engineering, AI, or Data Science?",
  },
];

export default function Home() {
  const { theme, setTheme } = useTheme();
  const { isSignedIn } = useAuth();
  const { user } = useUser();
  const [mounted, setMounted] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isProfilePanelOpen, setIsProfilePanelOpen] = useState(false);
  
  const chat = useChat();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [chatIdToDelete, setChatIdToDelete] = useState<string | null>(null);

  useEffect(() => { setMounted(true); }, []);

  const handleSendMessage = (message: string) => {
    chat.executeChat(message);
    chat.setInput("");
  };

  const handleStarterPrompt = (prompt: string) => {
    if (!isSignedIn) {
      window.location.href = "/sign-in";
      return;
    }

    handleSendMessage(prompt);
  };

  const exportConversation = () => {
    if (chat.messages.length === 0) return;

    const exportedAt = new Date();
    const userLabel = user?.fullName || user?.username || user?.primaryEmailAddress?.emailAddress || "User";
    const body = chat.messages
      .map((message, index) => {
        const role = message.role === "assistant" ? "Steps Ahead" : userLabel;
        return `## ${index + 1}. ${role}\n\n${message.content.trim()}`;
      })
      .join("\n\n---\n\n");

    const markdown = [
      "# Steps Ahead Conversation Export",
      "",
      `Exported: ${exportedAt.toLocaleString()}`,
      `Participant: ${userLabel}`,
      `Chat ID: ${chat.currentChatId}`,
      "",
      "---",
      "",
      body,
      "",
    ].join("\n");

    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `steps-ahead-chat-${chat.currentChatId}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (!mounted) return null;

  return (
    <div className="flex h-screen w-full bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden font-sans">
      <Sidebar 
        history={chat.history} 
        currentId={chat.currentChatId} 
        onNewChat={chat.startNewChat}
        onOpenChat={chat.loadChat}
        isMobileOpen={isSidebarOpen}
        setIsMobileOpen={setIsSidebarOpen}
        editingId={editingId}
        setEditingId={setEditingId}
        newTitle={newTitle}
        setNewTitle={setNewTitle}
        onRename={(id: string, title: string) => chat.handleRename(id, title)}
        onToggleImportant={chat.toggleImportant}
        onDelete={(e: any, id: string) => {
          e.stopPropagation();
          setChatIdToDelete(id);
          setIsDeleteModalOpen(true);
        }}
      />

      <main 
        onClick={() => {
          if (isSidebarOpen && window.innerWidth < 1024) {
            setIsSidebarOpen(false);
          }
        }}
        className="flex-1 flex flex-col relative bg-white dark:bg-zinc-950 transition-all duration-300"
      >
        <header className="h-14 border-b border-zinc-100 dark:border-white/5 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-xl flex items-center justify-between px-4 lg:px-8 shrink-0 z-50">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label={isSidebarOpen ? "Hide chat history" : "Show chat history"}
              className="ml-10 rounded-xl"
              onClick={(e) => {
                e.stopPropagation();
                setIsSidebarOpen(!isSidebarOpen);
              }}
            >
              <Menu className="w-5 h-5" />
            </Button>
            <div className="flex items-center gap-2">
              <LayoutDashboard className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Counselor Mode</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              disabled={chat.messages.length === 0}
              className="h-9 rounded-xl px-3 text-xs font-bold uppercase tracking-widest text-zinc-500 disabled:opacity-40"
              onClick={exportConversation}
            >
              <FileText className="mr-2 size-4" />
              Export MD
            </Button>
            <Button
              variant="ghost"
              className="h-9 rounded-xl px-3 text-xs font-bold uppercase tracking-widest text-zinc-500"
              onClick={() => setIsProfilePanelOpen(true)}
            >
              <UserRound className="mr-2 size-4" />
              Profile
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="rounded-full w-8 h-8">
              {theme === "dark" ? <Sun className="w-4 h-4 text-zinc-400" /> : <Moon className="w-4 h-4 text-zinc-500" />}
            </Button>
          </div>
        </header>

        <div 
          ref={chat.scrollRef}
          onScroll={chat.handleScroll}
          className="flex-1 overflow-y-auto p-4 lg:p-10 sleek-scrollbar scroll-smooth"
        >
          <div className="max-w-3xl mx-auto space-y-8 pb-32">
            {chat.messages.length === 0 && (
              <div className="py-8 lg:py-16 animate-in fade-in slide-in-from-bottom-5 duration-700">
                <div className="text-center">
                  <h2 className="text-5xl lg:text-8xl font-black mb-4 tracking-tighter text-zinc-900 dark:text-white leading-none uppercase italic text-balance">Steps Ahead</h2>
                  <p className="text-zinc-400 font-medium text-sm lg:text-lg uppercase tracking-widest italic text-center">Personalized Career Intelligence</p>
                </div>

                <div className="mt-10 grid gap-3 sm:grid-cols-2">
                  {starterPrompts.map((item) => {
                    const Icon = item.icon;

                    return (
                      <button
                        key={item.label}
                        type="button"
                        disabled={chat.isLoading}
                        onClick={() => handleStarterPrompt(item.prompt)}
                        className="group min-h-[104px] rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:bg-white hover:shadow-lg hover:shadow-blue-600/5 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-blue-900/70 dark:hover:bg-zinc-900"
                      >
                        <div className="mb-3 flex items-center gap-3">
                          <span className="flex size-9 items-center justify-center rounded-xl bg-white text-blue-600 shadow-sm ring-1 ring-zinc-200 transition-colors group-hover:bg-blue-600 group-hover:text-white dark:bg-zinc-950 dark:ring-zinc-800">
                            <Icon className="size-4" />
                          </span>
                          <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{item.label}</span>
                        </div>
                        <p className="line-clamp-2 text-sm leading-6 text-zinc-500 dark:text-zinc-400">
                          {item.prompt}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            
            {chat.messages.map((m, i) => (
              <ChatBubble 
                key={i} 
                role={m.role} 
                content={m.content} 
                sources={m.sources} // 👈 Correctly passing sources to the bubble
              />
            ))}

            {chat.isLoading && <LoadingBubble />}
          </div>
        </div>

        {chat.showScrollButton && (
          <Button
            onClick={chat.scrollToBottom}
            size="icon"
            className="fixed bottom-32 right-8 rounded-full shadow-2xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-500 z-50 animate-in fade-in"
          >
            <ChevronDown className="w-5 h-5" />
          </Button>
        )}

        <div 
          onClick={(e) => e.stopPropagation()} 
          className="absolute bottom-0 left-0 right-0 p-4 lg:p-10 bg-gradient-to-t from-white dark:from-zinc-950 via-white dark:via-zinc-950 to-transparent pointer-events-none"
        >
          <div className="max-w-3xl mx-auto pointer-events-auto">
            <ChatInput 
              onSendMessage={handleSendMessage} 
              isLoading={chat.isLoading} 
            />
          </div>
        </div>
      </main>

      <DeleteModal 
        isOpen={isDeleteModalOpen} 
        onOpenChange={setIsDeleteModalOpen} 
        onConfirm={async () => {
          await chat.handleFinalDelete(chatIdToDelete);
          setIsDeleteModalOpen(false);
        }} 
      />

      <StudentProfilePanel
        isOpen={isProfilePanelOpen}
        onClose={() => setIsProfilePanelOpen(false)}
        profile={chat.studentProfile}
        onSave={chat.saveStudentProfile}
        onClear={chat.clearStudentProfile}
        isSaving={chat.isProfileSaving}
      />
    </div>
  );
}
