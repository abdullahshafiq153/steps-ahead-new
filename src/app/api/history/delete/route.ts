import { auth } from "@clerk/nextjs/server";
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";

export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    const { searchParams } = new URL(req.url);
    const chatId = searchParams.get("chatId");
    const clearAll = searchParams.get("all") === "true";

    if (!userId || (!chatId && !clearAll)) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    const client = await clientPromise;
    const db = client.db("steps_ahead");

    if (clearAll) {
      const [messages, summaries] = await Promise.all([
        db.collection("messages").deleteMany({ userId }),
        db.collection("chat_summaries").deleteMany({ userId }),
      ]);

      return NextResponse.json({
        success: true,
        deleted: {
          messages: messages.deletedCount,
          summaries: summaries.deletedCount,
        },
      });
    }

    // Delete all messages belonging to this chatId and this user
    await db.collection("messages").deleteMany({ userId, chatId });

    return NextResponse.json({ success: true });
  } catch (error) {
    return new NextResponse("Internal Error", { status: 500 });
  }
}
