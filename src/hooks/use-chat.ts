import { useState, useEffect, useRef } from "react";

const generateId = () => Math.random().toString(36).substring(2, 15);

// Define Message type to support RAG sources
interface Message {
  role: string;
  content: string;
  sources?: any[];
}

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [studentProfile, setStudentProfile] = useState<any>(null);
  const [isProfileSaving, setIsProfileSaving] = useState(false);
  const [currentChatId, setCurrentChatId] = useState<string>(generateId());
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    fetchHistory();
  }, []);

  useEffect(() => {
    fetchStudentProfile(currentChatId);
  }, [currentChatId]);

  const fetchHistory = async () => {
    try {
      const res = await fetch("/api/history");
      if (res.ok) {
        const data = await res.json();
        const formattedData = data.map((chat: any) => ({
          ...chat,
          displayTitle: chat.displayTitle && chat.displayTitle.length > 2 
            ? chat.displayTitle 
            : "New Consultation"
        }));
        setHistory(formattedData);
      }
    } catch (err) { console.error(err); }
  };

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    setShowScrollButton(scrollHeight - scrollTop - clientHeight > 300);
  };

  const startNewChat = () => {
    setMessages([]);
    setCurrentChatId(generateId());
  };

  const fetchStudentProfile = async (chatId: string) => {
    try {
      const res = await fetch(`/api/profile?chatId=${chatId}`);
      if (res.ok) {
        setStudentProfile(await res.json());
      }
    } catch (err) { console.error(err); }
  };

  const loadChat = async (chatId: string) => {
    if (isLoading) return;
    setIsLoading(true);
    setCurrentChatId(chatId);
    try {
      const res = await fetch(`/api/chat?chatId=${chatId}`);
      if (res.ok) {
        const data = await res.json();
        setMessages(data);
      }
    } finally { setIsLoading(false); }
  };

  const executeChat = async (text: string) => {
    if (!text.trim() || isLoading) return;
    const userMsg = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, chatId: currentChatId }),
      });
      const data = await response.json();
      
      // data now contains { role, content, sources }
      setMessages((prev) => [...prev, data]);
      if (data.studentProfile) setStudentProfile(data.studentProfile);
      fetchHistory(); 
    } catch (err) {
      console.error("Chat Execution Error:", err);
    } finally { 
      setIsLoading(false); 
    }
  };

  const handleRename = async (chatId: string, newTitle: string) => {
    try {
      await fetch("/api/history/rename", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, newTitle }),
      });
      fetchHistory();
    } catch (err) { console.error(err); }
  };

  const handleFinalDelete = async (chatId: string | null) => {
    if (!chatId) return;
    try {
      const res = await fetch(`/api/history/delete?chatId=${chatId}`, { method: "DELETE" });
      if (res.ok) {
        fetchHistory();
        if (currentChatId === chatId) startNewChat();
      }
    } catch (err) { console.error(err); }
  };

  const toggleImportant = async (chatId: string, important: boolean) => {
    setHistory((prev) => {
      const next = prev.map((chat) => chat._id === chatId ? { ...chat, important } : chat);
      return next.sort((a, b) => {
        if (Boolean(a.important) !== Boolean(b.important)) return Number(Boolean(b.important)) - Number(Boolean(a.important));
        return new Date(b.lastInteracted || 0).getTime() - new Date(a.lastInteracted || 0).getTime();
      });
    });

    try {
      const res = await fetch("/api/history/important", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, important }),
      });

      if (!res.ok) {
        fetchHistory();
      }
    } catch (err) {
      console.error("Important Toggle Error:", err);
      fetchHistory();
    }
  };

  const saveStudentProfile = async (profile: any) => {
    setIsProfileSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: currentChatId, profile }),
      });

      if (res.ok) {
        setStudentProfile(await res.json());
      }
    } catch (err) {
      console.error("Profile Save Error:", err);
    } finally {
      setIsProfileSaving(false);
    }
  };

  const clearStudentProfile = async () => {
    setIsProfileSaving(true);
    try {
      const res = await fetch(`/api/profile?chatId=${currentChatId}`, {
        method: "DELETE",
      });

      if (res.ok) {
        await fetchStudentProfile(currentChatId);
      }
    } catch (err) {
      console.error("Profile Clear Error:", err);
    } finally {
      setIsProfileSaving(false);
    }
  };

  return {
    messages, history, currentChatId, input, setInput, isLoading,
    scrollRef, showScrollButton, startNewChat, loadChat, executeChat,
    handleScroll, scrollToBottom, handleRename, handleFinalDelete,
    toggleImportant, studentProfile, setStudentProfile, saveStudentProfile,
    clearStudentProfile, isProfileSaving
  };
}
