"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";

export default function AuthWatcher() {
  const { isSignedIn, isLoaded } = useAuth();
  const [wasSignedIn, setWasSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    if (isLoaded) {
      // If we were signed in, and now we aren't...
      if (wasSignedIn === true && !isSignedIn) {
        // Force a hard reload to clear all React states and cache
        window.location.href = "/"; 
      }
      setWasSignedIn(isSignedIn);
    }
  }, [isSignedIn, isLoaded, wasSignedIn]);

  return null; // This component renders nothing
}