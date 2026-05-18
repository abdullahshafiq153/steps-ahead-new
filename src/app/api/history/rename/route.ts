import { auth } from "@clerk/nextjs/server";
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";

export async function PATCH(req: Request) {
  try {
    const { userId } = await auth();
    const { chatId, newTitle } = await req.json();

    if (!userId || !chatId || !newTitle) return new NextResponse("Invalid Data", { status: 400 });

    const client = await clientPromise;
    const db = client.db("steps_ahead");

    // Update the title for the conversation grouping
    await db.collection("messages").updateMany(
      { userId, chatId },
      { $set: { customTitle: newTitle } }
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return new NextResponse("Internal Error", { status: 500 });
  }
}