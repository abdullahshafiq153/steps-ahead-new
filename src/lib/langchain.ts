import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

const PROJECT_ID = 'steps-ahead-489118';
const LOCATION = 'us-central1';
const MODEL_NAME = "text-embedding-004";
const API_KEY_EMBEDDING_MODEL = process.env.GOOGLE_EMBEDDING_MODEL || "embedding-001";
const PARENT_CHUNK_SIZE = 2000;
const PARENT_CHUNK_OVERLAP = 250;
const CHILD_CHUNK_SIZE = 400;
const CHILD_CHUNK_OVERLAP = 80;
const EMBEDDING_BATCH_SIZE = 100;

interface VectorizedChunk {
  sourceId: string;
  parentId?: string;
  content: string;
  childContent?: string;
  parentContent?: string;
  chunkingVersion?: string;
  metadata: {
    page: string;
    university?: string;
    category?: string;
    title?: string;
    sourceKind?: string;
    sourceId?: string;
    parentId?: string;
    chunkingVersion?: string;
    parentIndex?: number;
    childIndex?: number;
    [key: string]: any;
  };
  embedding: number[];
  createdAt: Date;
}

type SourceMetadata = {
  university?: string;
  category?: string;
  title?: string;
  hierarchy?: string;
  sourceType?: "pdf" | "webpage" | "text";
  sourceKind?: "university" | "job_market" | "career" | "general";
  sourceUrl?: string;
};

function cleanPageContent(content: string) {
  return content
    .replace(/(.)\1{4,}/g, "")
    .replace(/Announcements?\s*:\s*/gi, "\n")
    .replace(/(QAU Alumni|CMS Faculty Login|Students Login|Staff login|Toggle navigation|Recently added item\\(s\\)|Microsoft Account|QAU Mail|Jobs @QAU)/gi, "\n")
    .replace(/(Enter your e-mail address|Remember Me|Forgot Password|All Rights Reserved)/gi, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function htmlToReadableText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+\n/g, "\n")
    .replace(/\n\s+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getPageNumber(metadata: any) {
  return String(metadata?.loc?.pageNumber || metadata?.page || "1");
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const { GoogleAuth } = require('google-auth-library');

  const credentials = serviceAccountJson ? JSON.parse(serviceAccountJson) : undefined;
  const auth = new GoogleAuth({
    ...(credentials ? { credentials } : {}),
    scopes: 'https://www.googleapis.com/auth/cloud-platform'
  });

  const client = await auth.getClient();
  const tokenResponse = await client.getAccessToken();
  const token = tokenResponse.token;

  const endpoint = `https://${LOCATION}-aiplatform.googleapis.com/v1/projects/${PROJECT_ID}/locations/${LOCATION}/publishers/google/models/${MODEL_NAME}:predict`;
  const embeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        instances: batch.map(content => ({ content }))
      })
    });

    const data = await response.json();

    if (!response.ok || !data.predictions) {
      throw new Error(data.error?.message || "Vertex embedding request failed");
    }

    data.predictions.forEach((prediction: any) => {
      embeddings.push(prediction.embeddings.values);
    });
  }

  if (embeddings.length > 0) return embeddings;

  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) {
    throw new Error("Vertex embedding failed and GOOGLE_GENERATIVE_AI_API_KEY fallback is not configured");
  }

  const fallbackEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${API_KEY_EMBEDDING_MODEL}:batchEmbedContents?key=${apiKey}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: batch.map(text => ({
          model: `models/${API_KEY_EMBEDDING_MODEL}`,
          content: { parts: [{ text }] }
        }))
      })
    });

    const data = await response.json();

    if (!response.ok || !data.embeddings) {
      throw new Error(data.error?.message || "Google embedding fallback request failed");
    }

    data.embeddings.forEach((embedding: any) => {
      fallbackEmbeddings.push(embedding.values);
    });
  }

  return fallbackEmbeddings;
}

/**
 * 1. PROCESS PDF
 * Creates parent chunks. Children are created during vectorization so old callers
 * can keep using the same processPDF -> vectorizeChunks flow.
 */
export async function processPDF(url: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch PDF: ${response.statusText}`);

    const contentType = response.headers.get("content-type") || "";
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!contentType.includes("pdf") && !url.toLowerCase().includes(".pdf")) {
      const rawText = buffer.toString("utf-8");
      const text = cleanPageContent(
        contentType.includes("html") || /<\/?[a-z][\s\S]*>/i.test(rawText)
          ? htmlToReadableText(rawText)
          : rawText
      );
      if (!text) return [];

      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: PARENT_CHUNK_SIZE,
        chunkOverlap: PARENT_CHUNK_OVERLAP,
      });

      return await splitter.createDocuments([text], [{ loc: { pageNumber: 1 } }]);
    }

    // ✅ DYNAMIC IMPORT: Forces the use of the fs-based PDFLoader 
    // which is now compatible because you installed pdf-parse v1.
    const { PDFLoader } = await import("@langchain/community/document_loaders/fs/pdf");
    
    const loader = new PDFLoader(new Blob([buffer]), {
      splitPages: true,
    });
    
    const docs = await loader.load();
    console.log(`✅ Extracted ${docs.length} pages via PDFLoader`);

    if (docs.length === 0) return [];

    const cleanedDocs = docs.map(doc => ({
      ...doc,
      pageContent: cleanPageContent(doc.pageContent)
    })).filter(doc => doc.pageContent.length > 5);

    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: PARENT_CHUNK_SIZE,
      chunkOverlap: PARENT_CHUNK_OVERLAP,
    });

    return await splitter.splitDocuments(cleanedDocs);
  } catch (error) {
    console.error("PDF Processing Failed:", error);
    throw error;
  }
}

/**
 * 2. VECTORIZE CHUNKS
 * Parent-child RAG: embed dense child chunks, store the parent chunk alongside
 * each child so retrieval can preserve complete context for Gemini.
 */
export async function vectorizeChunks(
  chunks: any[], 
  sourceId: string, 
  extraMetadata: SourceMetadata
): Promise<VectorizedChunk[]> {
  const childSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: CHILD_CHUNK_SIZE,
    chunkOverlap: CHILD_CHUNK_OVERLAP,
  });

  const childRecords: Array<{
    parentId: string;
    parentContent: string;
    childContent: string;
    parentIndex: number;
    childIndex: number;
    page: string;
    rawMetadata: any;
  }> = [];

  for (let parentIndex = 0; parentIndex < chunks.length; parentIndex++) {
    const parent = chunks[parentIndex];
    const parentContent = cleanPageContent(parent.pageContent || "");
    if (!parentContent) continue;

    const parentId = `${sourceId}:parent:${parentIndex}`;
    const childDocs = await childSplitter.createDocuments([parentContent]);

    childDocs.forEach((childDoc, childIndex) => {
      const childContent = cleanPageContent(childDoc.pageContent || "");
      if (!childContent) return;

      childRecords.push({
        parentId,
        parentContent,
        childContent,
        parentIndex,
        childIndex,
        page: getPageNumber(parent.metadata),
        rawMetadata: parent.metadata || {},
      });
    });
  }

  const vectors: VectorizedChunk[] = [];
  const totalBatches = Math.ceil(childRecords.length / EMBEDDING_BATCH_SIZE);

  for (let i = 0; i < childRecords.length; i += EMBEDDING_BATCH_SIZE) {
    console.log(`📡 Vectorizing Child Batch ${Math.floor(i / EMBEDDING_BATCH_SIZE) + 1} of ${totalBatches}...`);
    const batch = childRecords.slice(i, i + EMBEDDING_BATCH_SIZE);
    
    try {
      const embeddings = await embedTexts(batch.map(c => c.childContent));

      embeddings.forEach((embedding, index) => {
        const record = batch[index];
        vectors.push({
          sourceId,
          parentId: record.parentId,
          content: record.childContent,
          childContent: record.childContent,
          parentContent: record.parentContent,
          chunkingVersion: "parent-child-v1",
          metadata: {
            ...record.rawMetadata,
            page: record.page,
            university: extraMetadata.university || "General",
            category: extraMetadata.category || "General",
            title: extraMetadata.title || "Unknown Document",
            sourceKind: extraMetadata.sourceKind || "university",
            hierarchy: extraMetadata.hierarchy || "",
            sourceType: extraMetadata.sourceType || "pdf",
            sourceUrl: extraMetadata.sourceUrl || "",
            sourceId,
            parentId: record.parentId,
            chunkingVersion: "parent-child-v1",
            parentIndex: record.parentIndex,
            childIndex: record.childIndex,
          },
          embedding,
          createdAt: new Date()
        });
      });
    } catch (err) {
      console.error(`❌ Batch error at ${i}:`, err);
    }
  }

  return vectors;
}
