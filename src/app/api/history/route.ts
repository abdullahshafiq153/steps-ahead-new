import { auth } from "@clerk/nextjs/server";
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) return new NextResponse("Unauthorized", { status: 401 });

    const client = await clientPromise;
    const db = client.db("steps_ahead");

    const history = await db.collection("messages").aggregate([
      { $match: { userId } },
      { $sort: { createdAt: -1 } }, // Sort to find the latest interaction time
      {
        $group: {
          _id: "$chatId",
          // 1. If a customTitle exists anywhere in the chat, use it.
          // 2. Otherwise, look for the firstMessage field we saved.
          // 3. Fallback to a generic title if both are missing.
          displayTitle: { $max: { $ifNull: ["$customTitle", "$firstMessage"] } },
          lastInteracted: { $max: "$createdAt" },
          important: { $max: { $ifNull: ["$important", false] } },
          importantAt: { $max: "$importantAt" },
        }
      },
      { $sort: { important: -1, importantAt: -1, lastInteracted: -1 } }
    ]).toArray();

    return NextResponse.json(history);
  } catch (error) {
    return new NextResponse("Internal Error", { status: 500 });
  }
}
