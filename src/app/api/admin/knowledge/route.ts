import { NextResponse } from "next/server";
import { processPDF, vectorizeChunks } from "@/lib/langchain"; 
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { UTApi } from "uploadthing/server";

const utapi = new UTApi();

// 💡 Force Vercel to allow this function to run for up to 60 seconds
export const maxDuration = 60; 

function inferSourceType(
  fileUrl?: string,
  fileName?: string,
  providedType?: "pdf" | "webpage" | "text",
): "pdf" | "webpage" | "text" {
  if (providedType) return providedType;
  const probe = `${fileName || ""} ${fileUrl || ""}`.toLowerCase();
  if (probe.includes(".pdf")) return "pdf";
  if (probe.includes(".txt") || probe.includes(".md")) return "text";
  return "webpage";
}

/**
 * 1. CREATE SOURCE & VECTORIZE
 */
export async function POST(req: Request) {
  try {
    const {
      title,
      category,
      entityName,
      fileUrl,
      fileName,
      fileKey,
      hierarchy,
      sourceType,
      sourceKind,
      sourceOrigin,
    } = await req.json();

    const client = await clientPromise;
    const db = client.db("steps_ahead");

    const resolvedSourceType = inferSourceType(fileUrl, fileName, sourceType);

    // Save initial record
    const result = await db.collection("knowledge_sources").insertOne({
      title,      
      category,   
      entityName, 
      fileUrl,
      fileName,
      fileKey: fileKey || "",
      hierarchy: hierarchy || "",
      sourceType: resolvedSourceType,
      sourceKind: sourceKind || "university",
      sourceOrigin: sourceOrigin || (fileKey ? "uploadthing" : "official_url"),
      status: "processing",
      chunkCount: 0,
      createdAt: new Date(),
    });

    const sourceId = result.insertedId;

    // We do NOT "await" this here, but we start the chain
    // This allows us to return a response to the UI immediately
    (async () => {
      try {
        const chunks = await processPDF(fileUrl);
        console.log(`📄 Chunks extracted (${chunks.length}). Starting vectorization...`);
        
        const vectorizedData = await vectorizeChunks(chunks, sourceId.toString(), {
          university: entityName,
          category: category,
          title: title,
          hierarchy: hierarchy || "",
          sourceType: resolvedSourceType,
          sourceKind: sourceKind || "university",
          sourceUrl: fileUrl,
        });

        if (vectorizedData && vectorizedData.length > 0) {
          await db.collection("knowledge_vectors").insertMany(vectorizedData);

          await db.collection("knowledge_sources").updateOne(
            { _id: sourceId },
            {
              $set: {
                chunkCount: vectorizedData.length,
                parentChunkCount: chunks.length,
                childChunkCount: vectorizedData.length,
                chunkingVersion: "parent-child-v1",
                status: "ready"
              }
            }
          );
          console.log(`🚀 RAG Brain Updated for ${entityName}.`);
        }
      } catch (err) {
        console.error(`❌ Background RAG Pipeline failed:`, err);
        await db.collection("knowledge_sources").updateOne(
          { _id: sourceId },
          { $set: { status: "error" } }
        );
      }
    })();

    return NextResponse.json({ 
      success: true, 
      message: "Intelligence processing started in background." 
    });

  } catch (error: any) {
    console.error("❌ POST Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * 2. FETCH ALL SOURCES
 */
export async function GET() {
  try {
    const client = await clientPromise;
    const db = client.db("steps_ahead");
    const docs = await db.collection("knowledge_sources")
      .find({})
      .sort({ createdAt: -1 })
      .toArray();
    return NextResponse.json(docs);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch" }, { status: 500 });
  }
}

/**
 * 3. SECURE DELETE
 */
export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const fileKey = searchParams.get("fileKey");

  if (!id) return NextResponse.json({ error: "Missing ID" }, { status: 400 });

  try {
    const client = await clientPromise;
    const db = client.db("steps_ahead");

    await db.collection("knowledge_sources").deleteOne({ _id: new ObjectId(id) });
    await db.collection("knowledge_vectors").deleteMany({ sourceId: id });

    if (fileKey) {
      await utapi.deleteFiles(fileKey);
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
