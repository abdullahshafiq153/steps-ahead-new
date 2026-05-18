import { auth } from "@clerk/nextjs/server";
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";

function emptyProfile(userId: string | null, chatId: string) {
  return {
    userId,
    chatId,
    discovery: {
      favoriteSubjects: [],
      interestAreas: [],
      strengths: [],
      practicalPreference: "unknown",
      workStyle: [],
    },
    constraints: {
      cities: [],
      hostelAllowed: null,
      maxBudgetPerSemester: null,
      employmentTimeline: "unknown",
    },
    academics: {
      background: null,
      matricPercentage: null,
      fscPercentage: null,
      entryTests: {},
    },
    marketPreference: {
      localJobPriority: null,
      remoteWorkInterest: null,
      salaryPriority: "unknown",
      automationRiskTolerance: "unknown",
    },
    completeness: {
      score: 0,
      readyForRecommendation: false,
      presentFields: [],
      missingFields: [],
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function normalizeList(value: unknown) {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map(item => String(item).trim()).filter(Boolean)));
  }

  if (typeof value === "string") {
    return Array.from(new Set(value.split(",").map(item => item.trim()).filter(Boolean)));
  }

  return [];
}

function numberOrNull(value: unknown) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sanitizeProfile(input: any, userId: string | null, chatId: string) {
  const base = emptyProfile(userId, chatId);

  return calculateCompleteness({
    ...base,
    discovery: {
      ...base.discovery,
      ...(input?.discovery || {}),
      favoriteSubjects: normalizeList(input?.discovery?.favoriteSubjects),
      interestAreas: normalizeList(input?.discovery?.interestAreas),
      strengths: normalizeList(input?.discovery?.strengths),
      workStyle: normalizeList(input?.discovery?.workStyle),
      practicalPreference: input?.discovery?.practicalPreference || "unknown",
    },
    constraints: {
      ...base.constraints,
      ...(input?.constraints || {}),
      cities: normalizeList(input?.constraints?.cities),
      maxBudgetPerSemester: numberOrNull(input?.constraints?.maxBudgetPerSemester),
      hostelAllowed: typeof input?.constraints?.hostelAllowed === "boolean" ? input.constraints.hostelAllowed : null,
      employmentTimeline: input?.constraints?.employmentTimeline || "unknown",
    },
    academics: {
      ...base.academics,
      ...(input?.academics || {}),
      background: input?.academics?.background ? String(input.academics.background).trim() : null,
      matricPercentage: numberOrNull(input?.academics?.matricPercentage),
      fscPercentage: numberOrNull(input?.academics?.fscPercentage),
      entryTests: input?.academics?.entryTests || {},
    },
    marketPreference: {
      ...base.marketPreference,
      ...(input?.marketPreference || {}),
    },
    updatedAt: new Date(),
    createdAt: input?.createdAt || new Date(),
  });
}

function calculateCompleteness(profile: any) {
  const checks = [
    { key: "academic background", present: Boolean(profile.academics.background) },
    { key: "marks/metrics", present: Boolean(profile.academics.matricPercentage || profile.academics.fscPercentage) },
    { key: "subjects enjoyed", present: profile.discovery.favoriteSubjects.length > 0 },
    { key: "interest direction", present: profile.discovery.interestAreas.length > 0 || profile.discovery.strengths.length > 0 },
    { key: "city/location", present: profile.constraints.cities.length > 0 },
    { key: "budget", present: Boolean(profile.constraints.maxBudgetPerSemester) },
    { key: "practical vs theoretical preference", present: profile.discovery.practicalPreference !== "unknown" },
  ];

  const presentFields = checks.filter(check => check.present).map(check => check.key);
  const missingFields = checks.filter(check => !check.present).map(check => check.key);

  return {
    ...profile,
    completeness: {
      score: Math.round((presentFields.length / checks.length) * 100),
      readyForRecommendation: missingFields.length === 0,
      presentFields,
      missingFields,
    },
  };
}

export async function GET(req: Request) {
  const { userId } = await auth();
  const { searchParams } = new URL(req.url);
  const chatId = searchParams.get("chatId");

  if (!userId || !chatId) {
    return NextResponse.json(emptyProfile(userId, chatId || "new"));
  }

  const client = await clientPromise;
  const db = client.db("steps_ahead");
  const existing = await db.collection("student_profiles").findOne({ userId, chatId });

  return NextResponse.json(sanitizeProfile(existing || {}, userId, chatId));
}

export async function PATCH(req: Request) {
  const { userId } = await auth();
  const body = await req.json();
  const chatId = body?.chatId;

  if (!userId || !chatId) {
    return new NextResponse("Invalid profile request", { status: 400 });
  }

  const profile = sanitizeProfile(body.profile || {}, userId, chatId);
  const { createdAt, ...profileForUpdate } = profile;
  const client = await clientPromise;
  const db = client.db("steps_ahead");

  await db.collection("student_profiles").updateOne(
    { userId, chatId },
    {
      $set: profileForUpdate,
      $setOnInsert: { createdAt: createdAt || new Date() },
    },
    { upsert: true },
  );

  return NextResponse.json(profile);
}

export async function DELETE(req: Request) {
  const { userId } = await auth();
  const { searchParams } = new URL(req.url);
  const chatId = searchParams.get("chatId");
  const clearAll = searchParams.get("all") === "true";

  if (!userId || (!chatId && !clearAll)) {
    return new NextResponse("Invalid profile delete request", { status: 400 });
  }

  const client = await clientPromise;
  const db = client.db("steps_ahead");
  const result = await db.collection("student_profiles").deleteMany(
    clearAll ? { userId } : { userId, chatId },
  );

  return NextResponse.json({
    success: true,
    deleted: {
      profiles: result.deletedCount,
    },
  });
}
