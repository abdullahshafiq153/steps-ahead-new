import { SignUp } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-zinc-950 font-sans">
      <div className="p-8 bg-zinc-900 border border-zinc-800 rounded-[2.5rem] shadow-2xl">
        <SignUp 
          appearance={{
            elements: {
              formButtonPrimary: "bg-blue-600 hover:bg-blue-700 text-sm normal-case",
              card: "bg-transparent shadow-none border-none",
              headerTitle: "text-white font-black italic uppercase tracking-tighter",
              headerSubtitle: "text-zinc-400",
            }
          }}
        />
      </div>
    </div>
  );
}