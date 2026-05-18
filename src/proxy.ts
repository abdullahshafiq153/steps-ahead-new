import { clerkMiddleware, createRouteMatcher, clerkClient } from "@clerk/nextjs/server"; // Added clerkClient
import { NextResponse } from "next/server";

const isPublicRoute = createRouteMatcher([
  '/', 
  '/sign-in(.*)', 
  '/sign-up(.*)',
  '/api/uploadthing(.*)'
]);

const isAdminRoute = createRouteMatcher(['/admin(.*)']);
const ADMIN_EMAIL = "abdullah.work153@gmail.com"; 

export default clerkMiddleware(async (auth, request) => {
  const { userId } = await auth(); // We just need the userId

  // 1. Protect all non-public routes
  if (!isPublicRoute(request)) {
    await auth.protect();
  }

  // 2. Admin Guard Logic
  if (isAdminRoute(request)) {
    if (!userId) return NextResponse.redirect(new URL("/sign-in", request.url));

    // Fetch the full user to get the email reliably
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    const userEmail = user.emailAddresses[0]?.emailAddress;
    
    if (userEmail !== ADMIN_EMAIL) {
      console.log(`Blocked unauthorized access attempt from: ${userEmail}`);
      return NextResponse.redirect(new URL("/", request.url));
    }
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};