import { NextResponse } from "next/server";
import { processPDF, vectorizeChunks } from "@/lib/langchain";
import clientPromise from "@/lib/mongodb";

export const maxDuration = 300;

type BulkSource = {
  title: string;
  category: string;
  entityName: string;
  fileUrl: string;
  fileName?: string;
  hierarchy?: string;
  sourceType?: "pdf" | "webpage" | "text";
  sourceKind?: "university" | "job_market" | "career" | "general";
};

function normalizeSource(input: any): BulkSource {
  const fileUrl = String(input.fileUrl || input.url || "").trim();
  const title = String(input.title || input.name || fileUrl.split("/").pop() || "Untitled Source").trim();
  const entityName = String(input.entityName || input.university || "QAU").trim();
  const category = String(input.category || "General").trim();
  const hierarchy = String(input.hierarchy || "").trim();
  const fileName = String(input.fileName || fileUrl.split("/").pop() || title).trim();
  const sourceType = input.sourceType || (fileUrl.toLowerCase().includes(".pdf") ? "pdf" : "webpage");
  const sourceKind = input.sourceKind || "university";

  if (!fileUrl) throw new Error("Every bulk source needs a fileUrl or url.");
  if (!title) throw new Error(`Missing title for ${fileUrl}`);

  return { title, category, entityName, fileUrl, fileName, hierarchy, sourceType, sourceKind };
}

async function ingestOne(source: BulkSource) {
  const client = await clientPromise;
  const db = client.db("steps_ahead");

  const existing = await db.collection("knowledge_sources").findOne({
    fileUrl: source.fileUrl,
    entityName: source.entityName,
  });

  if (existing) {
    return { status: "skipped_existing", id: String(existing._id), title: source.title };
  }

  const result = await db.collection("knowledge_sources").insertOne({
    title: source.title,
    category: source.category,
    entityName: source.entityName,
    fileUrl: source.fileUrl,
    fileName: source.fileName,
    hierarchy: source.hierarchy || "",
    sourceType: source.sourceType,
    sourceKind: source.sourceKind,
    status: "processing",
    chunkCount: 0,
    createdAt: new Date(),
  });

  const sourceId = result.insertedId;

  try {
    const chunks = await processPDF(source.fileUrl);
    const vectorizedData = await vectorizeChunks(chunks, sourceId.toString(), {
      university: source.entityName,
      category: source.category,
      title: source.title,
      hierarchy: source.hierarchy || "",
      sourceType: source.sourceType,
      sourceKind: source.sourceKind,
      sourceUrl: source.fileUrl,
    });

    if (vectorizedData.length > 0) {
      await db.collection("knowledge_vectors").insertMany(vectorizedData);
    }

    await db.collection("knowledge_sources").updateOne(
      { _id: sourceId },
      {
        $set: {
          chunkCount: vectorizedData.length,
          parentChunkCount: chunks.length,
          childChunkCount: vectorizedData.length,
          chunkingVersion: "parent-child-v1",
          status: "ready",
        },
      }
    );

    return {
      status: "ready",
      id: String(sourceId),
      title: source.title,
      chunks: vectorizedData.length,
    };
  } catch (error: any) {
    await db.collection("knowledge_sources").updateOne(
      { _id: sourceId },
      { $set: { status: "error", error: error.message } }
    );

    return {
      status: "error",
      id: String(sourceId),
      title: source.title,
      error: error.message,
    };
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sources = (Array.isArray(body) ? body : body.sources || [])
      .slice(0, Number(body.limit || 100))
      .map(normalizeSource);

    if (sources.length === 0) {
      return NextResponse.json({ error: "No sources provided." }, { status: 400 });
    }

    const results = [];
    for (const source of sources) {
      results.push(await ingestOne(source));
    }

    return NextResponse.json({
      success: true,
      total: sources.length,
      results,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
