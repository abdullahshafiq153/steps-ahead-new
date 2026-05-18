import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "@/components/theme-provider";
import AuthWatcher from "@/components/auth/AuthWatcher";
import "./globals.css";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider>
      {/* Added suppressHydrationWarning to ignore extension-injected code */}
      <html lang="en" suppressHydrationWarning>
        <body className="font-sans antialiased">
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <AuthWatcher />
            {children}
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
