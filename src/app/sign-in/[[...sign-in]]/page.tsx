import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-zinc-950 font-sans">
      <div className="p-8 bg-zinc-900 border border-zinc-800 rounded-[2.5rem] shadow-2xl">
        <SignIn 
          appearance={{
            elements: {
              formButtonPrimary: "bg-blue-600 hover:bg-blue-700 text-sm normal-case",
              card: "bg-transparent shadow-none border-none",
              headerTitle: "text-white font-black italic uppercase tracking-tighter",
              headerSubtitle: "text-zinc-400",
              socialButtonsBlockButton: "bg-zinc-800 border-zinc-700 text-white hover:bg-zinc-700",
              dividerLine: "bg-zinc-800",
              dividerText: "text-zinc-500",
              formFieldLabel: "text-zinc-400",
              formFieldInput: "bg-zinc-800 border-zinc-700 text-white focus:border-blue-500",
              footerActionText: "text-zinc-500",
              footerActionLink: "text-blue-500 hover:text-blue-400"
            }
          }}
        />
      </div>
    </div>
  );
}