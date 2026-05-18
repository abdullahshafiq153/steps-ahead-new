import { auth } from "@clerk/nextjs/server";
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";

export async function PATCH(req: Request) {
  try {
    const { userId } = await auth();
    const { chatId, important } = await req.json();

    if (!userId || !chatId || typeof important !== "boolean") {
      return new NextResponse("Invalid Data", { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db("steps_ahead");

    await db.collection("messages").updateMany(
      { userId, chatId },
      {
        $set: {
          important,
          importantAt: important ? new Date() : null,
        },
      },
    );

    return NextResponse.json({ success: true, important });
  } catch (error) {
    return new NextResponse("Internal Error", { status: 500 });
  }
}
