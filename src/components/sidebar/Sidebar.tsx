import { Button } from "@/components/ui/button";
import { PlusCircle, Sparkles, X, Edit2, Trash2, Check, Bookmark } from "lucide-react";
import { UserButton } from "@clerk/nextjs";

export function Sidebar({ 
  history, currentId, onNewChat, onOpenChat, onRename, onDelete, onToggleImportant,
  isMobileOpen, setIsMobileOpen, editingId, setEditingId, newTitle, setNewTitle 
}: any) {
  
  // Explicitly close sidebar after action
  const handleAction = (action: () => void) => {
    action();
    setIsMobileOpen(false);
  };

  return (
    <aside className={`fixed lg:relative inset-y-0 left-0 w-80 shrink-0 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 transform transition-all duration-300 z-[70] ${isMobileOpen ? "translate-x-0 shadow-2xl lg:ml-0 lg:shadow-none" : "-translate-x-full lg:-ml-80"}`}>
      <div className="flex flex-col h-full p-4">
        <div className="flex items-center justify-between mb-8 px-2">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shadow-lg shadow-blue-500/20"><Sparkles className="w-4 h-4 text-white" /></div>
            <h1 className="text-lg font-black tracking-tighter italic uppercase text-zinc-900 dark:text-white">Steps Ahead</h1>
          </div>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setIsMobileOpen(false)}><X className="w-4 h-4" /></Button>
        </div>

        <Button onClick={() => handleAction(onNewChat)} className="mb-6 justify-start gap-3 bg-zinc-900 dark:bg-white text-white dark:text-black py-6 rounded-xl shadow-sm">
          <PlusCircle className="w-4 h-4" /> New Consultation
        </Button>

        <div className="flex-1 overflow-y-auto pr-2 space-y-1 sleek-scrollbar">
          <p className="text-[10px] text-zinc-400 uppercase font-bold tracking-widest px-2 mb-4">Past Roadmap</p>
          {history.map((chat: any) => (
            <div key={chat._id} className={`group relative p-3 rounded-lg cursor-pointer border transition-all ${currentId === chat._id ? "bg-white dark:bg-zinc-800 border-zinc-200 shadow-sm text-zinc-900 dark:text-white" : "text-zinc-500 border-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800/50"}`} onClick={() => handleAction(() => onOpenChat(chat._id))}>
              {editingId === chat._id ? (
                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <input 
                    autoFocus 
                    className="bg-white dark:bg-zinc-800 text-xs p-1 rounded border border-blue-500 outline-none w-full" 
                    value={newTitle} 
                    onChange={(e) => setNewTitle(e.target.value)} 
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        onRename(chat._id, newTitle);
                        setEditingId(null);
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingId(null);
                      }
                    }} 
                  />
                  <button
                    type="button"
                    aria-label="Done"
                    className="group/action relative p-1 text-emerald-500 hover:text-emerald-600"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRename(chat._id, newTitle);
                      setEditingId(null);
                    }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <InstantTooltip label="Done" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="pr-16 truncate text-sm font-medium">{chat.displayTitle}</div>
                  <div className="absolute right-2 top-1/2 flex -translate-y-1/2 gap-1">
                    <button
                      type="button"
                      aria-label="Rename conversation"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(chat._id);
                        setNewTitle(chat.displayTitle);
                      }}
                      className="group/action relative p-1 opacity-100 transition-opacity hover:text-blue-500 lg:opacity-0 lg:group-hover:opacity-100"
                    >
                      <Edit2 className="w-3 h-3" />
                      <InstantTooltip label="Rename conversation" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={(e) => onDelete(e, chat._id)}
                      className="group/action relative p-1 opacity-100 transition-opacity hover:text-red-500 lg:opacity-0 lg:group-hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" />
                      <InstantTooltip label="Delete conversation" />
                    </button>
                    <button
                      type="button"
                      aria-label={chat.important ? "Unmark important" : "Mark important"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleImportant(chat._id, !chat.important);
                      }}
                      className={`group/action relative p-1 transition-all ${chat.important ? "text-blue-600 opacity-100 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300" : "opacity-100 hover:text-blue-500 lg:opacity-0 lg:group-hover:opacity-100"}`}
                    >
                      <Bookmark className={`w-3 h-3 ${chat.important ? "fill-current" : ""}`} />
                      <InstantTooltip label={chat.important ? "Unmark important" : "Mark important"} />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between px-2">
          <UserButton />
        </div>
      </div>
    </aside>
  );
}

function InstantTooltip({ label }: { label: string }) {
  return (
    <span className="pointer-events-none absolute bottom-full right-0 z-50 mb-2 whitespace-nowrap rounded-md bg-zinc-950 px-2 py-1 text-[10px] font-bold text-white opacity-0 shadow-lg transition-opacity duration-75 group-hover/action:opacity-100 dark:bg-white dark:text-zinc-950">
      {label}
    </span>
  );
}
