import { auth } from "@clerk/nextjs/server";
import clientPromise from "@/lib/mongodb";
import { NextResponse } from "next/server";
import { VertexAI } from "@google-cloud/vertexai"; 
import { GoogleGenerativeAI } from "@google/generative-ai";
import { embedTexts } from "@/lib/langchain";
import { ObjectId, type Db } from "mongodb";

const project = 'steps-ahead-489118'; 
const location = 'us-central1'; 
const VECTOR_INDEX_NAME = "vector_index";
const MAX_VECTOR_RESULTS = 60;
const MAX_CONTEXT_PARENTS = 6;
const MAX_CHUNKS_PER_SOURCE = 1;
const RECENT_EXACT_MESSAGES = 8;
const SUMMARY_TRIGGER_MESSAGES = 14;
const CHAT_MODEL_NAME = "gemini-2.0-flash";
const UNIVERSITY_ALIASES: Record<string, string[]> = {
  qau: ["qau", "quaid-i-azam", "quaid i azam", "quaid-e-azam", "quaid e azam"],
  nust: ["nust", "national university of sciences"],
  comsats: ["comsats", "comsats university", "cui"],
  lums: ["lums", "lahore university of management sciences"],
  fast: ["fast", "fast-nu", "nuces", "national university of computer"],
  giki: ["giki", "ghulam ishaq khan"],
  uet_lahore: ["uet lahore", "university of engineering and technology lahore"],
  uet_mardan: ["uet mardan", "university of engineering and technology mardan"],
  uet_taxila: ["uet taxila", "university of engineering and technology taxila"],
  uet: ["uet", "university of engineering and technology"],
  university_of_lahore: ["university of lahore", "uol"],
  university_of_karachi: ["university of karachi", "uok"],
  ned: ["ned", "ned university"],
};

type RetrievedSource = {
  content: string;
  parentContent: string;
  page: string;
  title: string;
  university: string;
  category: string;
  sourceKind?: string;
  hierarchy?: string;
  sourceUrl?: string;
  sourceId?: string;
  sourceYear?: number;
  score: number;
};

type TextGenerator = {
  generateText: (prompt: string) => Promise<string>;
};

type StudentProfile = {
  userId: string | null;
  chatId: string;
  discovery: {
    favoriteSubjects: string[];
    interestAreas: string[];
    strengths: string[];
    practicalPreference: "practical" | "theoretical" | "both" | "unknown";
    workStyle: string[];
  };
  constraints: {
    cities: string[];
    hostelAllowed: boolean | null;
    maxBudgetPerSemester: number | null;
    employmentTimeline: "immediate" | "normal" | "long_term" | "unknown";
  };
  academics: {
    background: string | null;
    matricPercentage: number | null;
    fscPercentage: number | null;
    entryTests: Record<string, number | null>;
  };
  marketPreference: {
    localJobPriority: boolean | null;
    remoteWorkInterest: boolean | null;
    salaryPriority: "high" | "medium" | "low" | "unknown";
    automationRiskTolerance: "low" | "medium" | "high" | "unknown";
  };
  completeness: {
    score: number;
    readyForRecommendation: boolean;
    presentFields: string[];
    missingFields: string[];
  };
  updatedAt: Date;
  createdAt?: Date;
};

function asLower(value: unknown) {
  return String(value || "").toLowerCase();
}

function normalizeSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function inferSourceYear(...values: unknown[]) {
  const text = values.map(value => String(value || "")).join(" ");
  const matches = Array.from(text.matchAll(/\b(20[0-3]\d)\b/g))
    .map(match => Number(match[1]))
    .filter(year => year >= 2010 && year <= 2030);

  const shortYearMatches = Array.from(text.matchAll(/\b(?:fall|spring|summer)\s*[-']?\s*(2[0-9])\b/gi))
    .map(match => 2000 + Number(match[1]))
    .filter(year => year >= 2020 && year <= 2030);

  matches.push(...shortYearMatches);

  if (matches.length === 0) return undefined;
  return Math.max(...matches);
}

function cleanRetrievedContent(content: string) {
  const noisyPhrases = [
    "QAU Alumni!",
    "CMS Faculty Login",
    "Students Login",
    "Staff login",
    "Instructions for Online Payment",
    "HMS ORIC QEC",
    "Affiliated ICT Colleges",
    "Institutes Research Repository",
    "ODL Downloads Library JOBs Contact",
    "Alumni @QAU",
    "QAU Mail",
    "Jobs @QAU",
    "QAU News",
    "QAU Events",
    "Microsoft Account",
    "International Students Welfare Society",
    "Toggle navigation",
    "Recently added item(s)",
    "All Rights Reserved",
    "Enter your e-mail address",
    "Remember Me",
    "Forgot Password?",
  ];

  let decoded = content
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

  noisyPhrases.forEach((phrase) => {
    decoded = decoded.replaceAll(phrase, " ");
  });

  const lines = decoded
    .split(/\n+/)
    .map(line => normalizeSpaces(line))
    .filter(line => line.length > 0)
    .filter(line => !/^[-–>×\s]+$/.test(line));

  return lines.join("\n").slice(0, 2600).trim();
}

function extractNumberPair(text: string, pattern: RegExp) {
  const match = text.match(pattern);
  if (!match) return undefined;
  return {
    regular: match[1],
    selfFinanceEvening: match[2],
  };
}

function buildStructuredFeeNotes(source: RetrievedSource) {
  const haystack = normalizeSpaces(source.parentContent);
  const university = asLower(source.university);
  const category = asLower(source.category);
  const title = asLower(source.title);

  if (!university.includes("qau") || (!category.includes("fee") && !title.includes("fee"))) {
    return "";
  }

  const categoryAExcept = extractNumberPair(
    haystack,
    /Total Except \(Pharm-D,\s*Comp\.\s*Sc\.,\s*IT and Law\)\s*([\d,]+)\s*\/-\s*([\d,]+)\s*\/-/i,
  );
  const categoryAComputerScience = extractNumberPair(
    haystack,
    /Total \(Law \+\s*Comp\.\s*Sc\.\s*\+\s*IT\)\s*([\d,]+)\s*\/-\s*([\d,]+)\s*\/-/i,
  );
  const categoryB = extractNumberPair(
    haystack,
    /Category B \(Per Semester\).*?Total \(b\)\s*([\d,]+)\s*\/-\s*([\d,]+)\s*\/-/i,
  );
  const totalComputerScience = extractNumberPair(
    haystack,
    /Total \(Category A \+\s*Category B\) \(Law and Computer Sciences\):\s*([\d,]+)\s*\/-\s*([\d,]+)\s*\/-/i,
  );
  const totalExcept = extractNumberPair(
    haystack,
    /Total \(Category A \+\s*Category B\) \(Except Pharmacy,\s*Law and Comp\. Sc\.\)\s*:\s*([\d,]+)\s*\/-\s*([\d,]+)\s*\/-/i,
  );

  const notes = [
    "STRUCTURED FEE FACTS EXTRACTED FROM THIS SOURCE:",
    "For QAU bachelor fees, do not use the non-CS total for Computer Science/IT/Law.",
  ];

  if (categoryAExcept) {
    notes.push(`Category A at admission, except Pharm-D/Computer Science/IT/Law: Regular Rs. ${categoryAExcept.regular}; S.F/Evening Rs. ${categoryAExcept.selfFinanceEvening}.`);
  }

  if (categoryAComputerScience) {
    notes.push(`Category A at admission for Law + Computer Science + IT: Regular Rs. ${categoryAComputerScience.regular}; S.F/Evening Rs. ${categoryAComputerScience.selfFinanceEvening}.`);
  }

  if (categoryB) {
    notes.push(`Category B per semester: Regular Rs. ${categoryB.regular}; S.F/Evening Rs. ${categoryB.selfFinanceEvening}.`);
  }

  if (totalExcept) {
    notes.push(`Total Category A + B except Pharmacy/Law/Computer Science: Regular Rs. ${totalExcept.regular}; S.F/Evening Rs. ${totalExcept.selfFinanceEvening}.`);
  }

  if (totalComputerScience) {
    notes.push(`Total Category A + B for Law and Computer Sciences: Regular Rs. ${totalComputerScience.regular}; S.F/Evening Rs. ${totalComputerScience.selfFinanceEvening}.`);
  }

  return notes.length > 2 ? notes.join("\n") : "";
}

function enforceEnglishResponse(text: string) {
  const externalHandoffPatterns = [
    /\b(?:visit|check)\s+(?:the\s+)?(?:official\s+)?(?:QAU|NUST|COMSATS|UET|LUMS|GIKI|FAST|university|admissions?)?\s*(?:website|websites|site)\b/i,
    /\b(?:visit|check|confirm|obtain)\b.*\b(?:website|websites|site|admissions?\s+office)\b/i,
    /\b(?:website|websites|site|admissions?\s+office)\b.*\b(?:visit|check|contact|confirm|reach out)\b/i,
    /\b(?:contact|reach out to|inquire with)\s+(?:the\s+)?(?:admissions?\s+office|university|department)\b/i,
    /\bconfirm\s+(?:the\s+)?(?:latest\s+)?(?:details?|information)\s+(?:directly\s+)?(?:from|with)\s+(?:QAU|NUST|COMSATS|UET|LUMS|GIKI|FAST|the university|admissions?)\b/i,
    /\bto obtain\s+(?:the\s+)?(?:most current|latest|updated|comprehensive)\b/i,
  ];

  let cleaned = text
    .replace(/[\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Arabic}]+/gu, "")
    .replace(/(?:^|\n)\s*[-*]?\s*(?:Visit|Check)\s+(?:the\s+)?(?:official\s+)?(?:university|QAU|NUST|COMSATS|UET|LUMS|GIKI|FAST|admissions?)\s+(?:website|websites|site)[^\n.]*[.。]?/gim, "")
    .replace(/(?:^|\n)\s*[-*]?\s*(?:Contact|Inquire with|Reach out to)\s+(?:the\s+)?(?:admissions?\s+office|university|department)[^\n.]*[.。]?/gim, "")
    .replace(/(?:^|\n)\s*[-*]?\s*Ask\s+(?:the\s+)?(?:admissions?\s+office|university|department)[^\n.]*[.。]?/gim, "")
    .replace(/(?:^|\n)\s*[-*]?\s*Verify\s+(?:this|these|the details?)\s+(?:on|from|with)\s+(?:the\s+)?(?:official\s+)?(?:website|admissions?\s+office)[^\n.]*[.。]?/gim, "");

  cleaned = cleaned
    .split("\n")
    .filter(line => !externalHandoffPatterns.some(pattern => pattern.test(line)))
    .join("\n")
    .replace(/[^.!?\n]*\b(?:visit|check)\s+(?:the\s+)?(?:official\s+)?(?:QAU|NUST|COMSATS|UET|LUMS|GIKI|FAST|university|admissions?)?\s*(?:website|websites|site)\b[^.!?\n]*[.!?]/gi, "")
    .replace(/[^.!?\n]*\b(?:contact|reach out to|inquire with)\s+(?:the\s+)?(?:admissions?\s+office|university|department)\b[^.!?\n]*[.!?]/gi, "")
    .replace(/[^.!?\n]*\bconfirm\s+(?:the\s+)?(?:latest\s+)?(?:details?|information)\s+(?:directly\s+)?(?:from|with)\s+(?:QAU|NUST|COMSATS|UET|LUMS|GIKI|FAST|the university|admissions?)\b[^.!?\n]*[.!?]/gi, "");

  return cleaned
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ ?\(\s*\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function detectDiscoveryCounselingIntent(message: string) {
  const text = message.toLowerCase();

  const broadHelpSignals = [
    "confused",
    "guide me",
    "step by step",
    "choose a degree",
    "choosing a degree",
    "which degree",
    "what degree",
    "career path",
    "career guidance",
    "don't know what to choose",
    "dont know what to choose",
    "help me choose",
    "recommend a degree",
    "suggest a degree",
  ];

  return broadHelpSignals.some(signal => text.includes(signal));
}

function detectFinalRecommendationIntent(message: string) {
  return /\b(final|decide|decision|choose now|recommendation now|what should i choose|what final degree|safest final choice|recommend|suggest|which degree|what degree|best option|better option)\b/i.test(message);
}

function emptyStudentProfile(userId: string | null, chatId: string): StudentProfile {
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
    updatedAt: new Date(),
    createdAt: new Date(),
  };
}

function uniqueValues(values: string[]) {
  return Array.from(new Set(values.map(value => normalizeSpaces(value)).filter(Boolean)));
}

function extractPercentageNear(text: string, labelPattern: RegExp) {
  const lower = text.toLowerCase();
  const labelMatch = lower.match(labelPattern);
  if (!labelMatch || typeof labelMatch.index !== "number") return null;

  const windowStart = Math.max(0, labelMatch.index - 55);
  const windowText = text.slice(windowStart, labelMatch.index + 95);
  const percentMatches = Array.from(
    windowText.matchAll(/\b(100|[1-9]?\d)\s?%|\b(100|[1-9]?\d)\s*(?:marks|percent|percentage)\b/gi),
  )
    .map(match => ({
      value: Number(match[1] || match[2]),
      distance: Math.abs((windowStart + (match.index || 0)) - labelMatch.index!),
    }))
    .filter(match => match.value >= 0 && match.value <= 100)
    .sort((a, b) => a.distance - b.distance);

  if (percentMatches.length === 0) return null;
  const value = percentMatches[0].value;
  return value >= 0 && value <= 100 ? value : null;
}

function extractStudentProfileUpdates(message: string): Partial<StudentProfile> {
  const lower = message.toLowerCase();
  const updates: Partial<StudentProfile> = {};

  const academics: Partial<StudentProfile["academics"]> = {};
  const backgroundMatches = [
    "pre-engineering", "pre engineering", "ics", "pre-medical", "pre medical",
    "icom", "commerce", "fsc", "a levels", "o levels", "matric",
  ].filter(item => lower.includes(item));
  if (backgroundMatches.length) {
    academics.background = uniqueValues(backgroundMatches).join(", ");
  }

  const matric = extractPercentageNear(message, /\b(matric|o[-\s]?levels?)\b/i);
  const fsc = extractPercentageNear(message, /\b(fsc|intermediate|a[-\s]?levels?)\b/i);
  if (matric !== null) academics.matricPercentage = matric;
  if (fsc !== null) academics.fscPercentage = fsc;
  if (Object.keys(academics).length) updates.academics = academics as StudentProfile["academics"];

  const discovery: Partial<StudentProfile["discovery"]> = {};
  const subjectMatches = [
    "math", "mathematics", "physics", "computer science", "programming", "coding",
    "biology", "chemistry", "economics", "business", "accounting", "design",
    "drawing", "writing", "statistics",
  ].filter(subject => lower.includes(subject));
  if (subjectMatches.length) discovery.favoriteSubjects = uniqueValues(subjectMatches);

  const interestMatches = [
    "ai", "artificial intelligence", "data science", "software", "web development",
    "cybersecurity", "cloud", "mechanical", "electrical", "mechatronics", "robotics",
    "automation", "cars", "machines", "graphic design", "video editing", "ui/ux",
    "product design", "business", "finance", "psychology",
  ].filter(interest => lower.includes(interest));
  if (interestMatches.length) discovery.interestAreas = uniqueValues(interestMatches);

  const strengthMatches = [
    "problem solving", "logic", "math", "communication", "leadership", "teamwork",
    "creativity", "research", "presentation", "coding", "building", "designing",
  ].filter(strength => lower.includes(strength));
  if (strengthMatches.length) discovery.strengths = uniqueValues(strengthMatches);

  if (/\b(practical|hands[-\s]?on|build|building|projects?|machines?|labs?)\b/i.test(message)) {
    discovery.practicalPreference = /\b(theory|theoretical|research)\b/i.test(message) ? "both" : "practical";
  } else if (/\b(theory|theoretical|research|concepts?)\b/i.test(message)) {
    discovery.practicalPreference = "theoretical";
  } else if (/\bboth\b/i.test(message)) {
    discovery.practicalPreference = "both";
  }

  const workStyles = [
    lower.includes("team") ? "team" : "",
    lower.includes("alone") || lower.includes("independent") ? "independent" : "",
    lower.includes("office") ? "office" : "",
    lower.includes("remote") || lower.includes("freelance") ? "remote/freelance" : "",
    lower.includes("field") || lower.includes("site") ? "field/site" : "",
  ].filter(Boolean);
  if (workStyles.length) discovery.workStyle = uniqueValues(workStyles);
  if (Object.keys(discovery).length) updates.discovery = discovery as StudentProfile["discovery"];

  const constraints: Partial<StudentProfile["constraints"]> = {};
  const cityMatches = [
    "lahore", "islamabad", "rawalpindi", "karachi", "peshawar", "quetta",
    "multan", "faisalabad", "gujrat", "sahiwal",
  ].filter(city => lower.includes(city));
  if (cityMatches.length) constraints.cities = uniqueValues(cityMatches.map(city => city[0].toUpperCase() + city.slice(1)));

  const budgetMatch = lower.match(/(?:budget|fee|fees|afford|affordable|per semester|semester).*?(?:rs\.?|pkr)?\s?([\d,.]+)\s?(k|lac|lakh|million|m)?/i)
    || lower.match(/(?:rs\.?|pkr)\s?([\d,.]+)\s?(k|lac|lakh|million|m)?/i)
    || lower.match(/\b([\d,.]+)\s?(k|lac|lakh)\s*(?:per semester|semester|budget|fee|fees)?/i);
  if (budgetMatch) {
    const rawAmount = Number(String(budgetMatch[1]).replace(/,/g, ""));
    const unit = budgetMatch[2]?.toLowerCase();
    let amount = rawAmount;
    if (unit === "k") amount *= 1000;
    if (unit === "lac" || unit === "lakh") amount *= 100000;
    if (unit === "million" || unit === "m") amount *= 1000000;
    if (amount > 0) constraints.maxBudgetPerSemester = Math.round(amount);
  }

  if (/\bhostel\b/i.test(message)) {
    constraints.hostelAllowed = !/\b(no hostel|not hostel|without hostel|can't hostel|cannot hostel)\b/i.test(message);
  }
  if (/\b(job quickly|earn quickly|immediate job|support family|financial need)\b/i.test(message)) {
    constraints.employmentTimeline = "immediate";
  } else if (/\b(phd|research career|long term|higher studies)\b/i.test(message)) {
    constraints.employmentTimeline = "long_term";
  }
  if (Object.keys(constraints).length) updates.constraints = constraints as StudentProfile["constraints"];

  const marketPreference: Partial<StudentProfile["marketPreference"]> = {};
  if (/\b(remote|freelance|international|global|abroad)\b/i.test(message)) marketPreference.remoteWorkInterest = true;
  if (/\b(local|pakistan|lahore|islamabad|karachi)\b/i.test(message)) marketPreference.localJobPriority = true;
  if (/\b(high salary|money|salary|earning|income|financial)\b/i.test(message)) marketPreference.salaryPriority = "high";
  if (/\b(stable|safe|job security|secure)\b/i.test(message)) marketPreference.automationRiskTolerance = "low";
  if (Object.keys(marketPreference).length) updates.marketPreference = marketPreference as StudentProfile["marketPreference"];

  return updates;
}

function mergeStudentProfile(profile: StudentProfile, updates: Partial<StudentProfile>): StudentProfile {
  const merged: StudentProfile = {
    ...profile,
    discovery: {
      ...profile.discovery,
      ...(updates.discovery || {}),
      favoriteSubjects: uniqueValues([...(profile.discovery.favoriteSubjects || []), ...(updates.discovery?.favoriteSubjects || [])]),
      interestAreas: uniqueValues([...(profile.discovery.interestAreas || []), ...(updates.discovery?.interestAreas || [])]),
      strengths: uniqueValues([...(profile.discovery.strengths || []), ...(updates.discovery?.strengths || [])]),
      workStyle: uniqueValues([...(profile.discovery.workStyle || []), ...(updates.discovery?.workStyle || [])]),
    },
    constraints: {
      ...profile.constraints,
      ...(updates.constraints || {}),
      cities: updates.constraints?.cities?.length ? updates.constraints.cities : profile.constraints.cities,
    },
    academics: {
      ...profile.academics,
      ...(updates.academics || {}),
      entryTests: {
        ...(profile.academics.entryTests || {}),
        ...(updates.academics?.entryTests || {}),
      },
    },
    marketPreference: {
      ...profile.marketPreference,
      ...(updates.marketPreference || {}),
    },
    updatedAt: new Date(),
  };

  return calculateProfileCompleteness(merged);
}

function calculateProfileCompleteness(profile: StudentProfile): StudentProfile {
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
  const score = Math.round((presentFields.length / checks.length) * 100);

  return {
    ...profile,
    completeness: {
      score,
      readyForRecommendation: missingFields.length === 0,
      presentFields,
      missingFields,
    },
  };
}

async function getActiveStudentProfile(db: Db, userId: string | null, chatId: string): Promise<StudentProfile> {
  const existing = userId
    ? await db.collection("student_profiles").findOne({ userId, chatId })
    : null;

  return calculateProfileCompleteness({
    ...emptyStudentProfile(userId, chatId),
    ...(existing || {}),
    userId,
    chatId,
    updatedAt: existing?.updatedAt || new Date(),
  } as StudentProfile);
}

async function saveStudentProfile(db: Db, profile: StudentProfile) {
  if (!profile.userId) return profile;
  const { createdAt, ...profileForUpdate } = profile;

  await db.collection("student_profiles").updateOne(
    { userId: profile.userId, chatId: profile.chatId },
    {
      $set: {
        ...profileForUpdate,
        updatedAt: new Date(),
      },
      $setOnInsert: {
        createdAt: createdAt || new Date(),
      },
    },
    { upsert: true },
  );

  return profile;
}

function formatStudentProfileForPrompt(profile: StudentProfile) {
  return [
    `Completeness: ${profile.completeness.score}%`,
    `Ready for final recommendation: ${profile.completeness.readyForRecommendation ? "yes" : "no"}`,
    `Known: ${profile.completeness.presentFields.join(", ") || "none"}`,
    `Missing: ${profile.completeness.missingFields.join(", ") || "none"}`,
    `Academics: background=${profile.academics.background || "unknown"}, matric=${profile.academics.matricPercentage ?? "unknown"}%, fsc=${profile.academics.fscPercentage ?? "unknown"}%`,
    `Discovery: subjects=${profile.discovery.favoriteSubjects.join(", ") || "unknown"}, interests=${profile.discovery.interestAreas.join(", ") || "unknown"}, strengths=${profile.discovery.strengths.join(", ") || "unknown"}, practicalPreference=${profile.discovery.practicalPreference}`,
    `Constraints: cities=${profile.constraints.cities.join(", ") || "unknown"}, budgetPerSemester=${profile.constraints.maxBudgetPerSemester ? `PKR ${profile.constraints.maxBudgetPerSemester}` : "unknown"}, hostelAllowed=${profile.constraints.hostelAllowed ?? "unknown"}, employmentTimeline=${profile.constraints.employmentTimeline}`,
    `Market preferences: localJobPriority=${profile.marketPreference.localJobPriority ?? "unknown"}, remoteWorkInterest=${profile.marketPreference.remoteWorkInterest ?? "unknown"}, salaryPriority=${profile.marketPreference.salaryPriority}, automationRiskTolerance=${profile.marketPreference.automationRiskTolerance}`,
  ].join("\n");
}

function buildProfileGateInstructions(profile: StudentProfile, wantsFinalRecommendation: boolean) {
  if (profile.completeness.readyForRecommendation) {
    return `
      ### ACTIVE STUDENT PROFILE GATE:
      The structured profile is sufficiently complete for recommendations.
      You may recommend, but still label uncertainty for any missing field: ${profile.completeness.missingFields.join(", ") || "none"}.
      Use the Safe/Target/Reach structure when making a final recommendation.
    `;
  }

  return `
      ### ACTIVE STUDENT PROFILE GATE:
      The structured student profile is NOT complete enough for final degree recommendations.
      Missing fields: ${profile.completeness.missingFields.join(", ") || "none"}.
      This gate overrides LOOP CONTROL, BE PROACTIVE, SAFE/TARGET/REACH MATRIX, and general recommendation instructions.
      If the student asks for a recommendation, do not give a final degree verdict yet.
      Do NOT use a Reach/Target/Safe matrix yet.
      Do NOT list universities as recommendations yet.
      Instead, briefly explain that you need these missing details to avoid a shallow recommendation, then ask 2-3 concise questions covering the missing fields.
      You may give a tentative direction only if clearly labeled "early direction, not final recommendation."
      Current user wants recommendation: ${wantsFinalRecommendation ? "yes" : "no"}.
    `;
}

function getKnownStudentProfileSignals(text: string) {
  const lower = text.toLowerCase();
  const signals: string[] = [];

  if (/\b(pre[-\s]?medical|pre[-\s]?engineering|ics|icom|fsc|fa|a[-\s]?levels?|intermediate|matric)\b/.test(lower)) {
    signals.push("academic background");
  }

  if (/\b\d{2,3}\s?%|\b\d{2,4}\s?(marks|aggregate|score|cgpa|gpa)\b/.test(lower)) {
    signals.push("marks/aggregate");
  }

  if (/\b(ai|artificial intelligence|computer science|cs|software engineering|se|data science|cyber|business|bba|accounting|finance|engineering|mechanical|electrical|mechatronics|robotics|automation|medical|design|psychology|economics)\b/.test(lower)) {
    signals.push("interests");
  }

  if (/\b(lahore|karachi|islamabad|rawalpindi|peshawar|quetta|multan|faisalabad|gujrat|sahiwal|near home|hostel)\b/.test(lower)) {
    signals.push("city/location");
  }

  if (/\b(budget|fee|fees|afford|affordable|scholarship|financial aid|need based|merit based|hostel cost)\b/.test(lower)) {
    signals.push("budget");
  }

  if (/\b(job|salary|market|scope|startup|abroad|freelance|government|private sector|industry)\b/.test(lower)) {
    signals.push("career outcome");
  }

  return Array.from(new Set(signals));
}

function getRecentRoleBlocks(conversationHistory: string, role: "USER" | "ASSISTANT") {
  const regex = new RegExp(`${role}:\\\\s*([\\\\s\\\\S]*?)(?=\\\\n(?:USER|ASSISTANT):|$)`, "g");
  return Array.from(conversationHistory.matchAll(regex))
    .map(match => normalizeSpaces(match[1] || ""))
    .filter(Boolean);
}

function detectCounselingLoopRisk(conversationHistory: string) {
  const assistantTurns = getRecentRoleBlocks(conversationHistory, "ASSISTANT");
  const userTurns = getRecentRoleBlocks(conversationHistory, "USER");
  const recentAssistantQuestions = assistantTurns
    .slice(-5)
    .filter(turn => /\?\s*$/.test(turn) || /\b(to help|to determine|let's consider|are you interested|do you prefer)\b/i.test(turn))
    .length;
  const shortAnswerCount = userTurns
    .slice(-5)
    .filter(turn => /^(yes|yep|yeah|no|nope|both|not sure|i don't know|i dont know)\.?$/i.test(turn))
    .length;

  return {
    recentAssistantQuestions,
    shortAnswerCount,
    shouldConclude: recentAssistantQuestions >= 3 || shortAnswerCount >= 3,
  };
}

function buildCounselingModeInstructions(message: string, conversationHistory: string) {
  const combinedProfileText = `${conversationHistory}\n${message}`;
  const knownSignals = getKnownStudentProfileSignals(combinedProfileText);
  const isDiscoveryIntent = detectDiscoveryCounselingIntent(message);
  const wantsFinalRecommendation = detectFinalRecommendationIntent(message);
  const needsDiscovery = isDiscoveryIntent && knownSignals.length < 4;
  const loopRisk = detectCounselingLoopRisk(conversationHistory);

  if (!needsDiscovery) {
    if (loopRisk.shouldConclude || knownSignals.length >= 5) {
      return `
      ### COUNSELING FLOW MODE:
      The student has provided enough context to move from intake to decision support.
      Do NOT ask another preference-discovery question in this turn.
      Do NOT continue a chain of yes/no questions about adjacent interests.
      Give a clear ranked recommendation or shortlist with tradeoffs, using official context where available.
      If evidence is incomplete, state the caveat and still provide a practical next step.
      End with a concise action checklist, not another question.
      Known profile signals: ${knownSignals.join(", ")}.
      Recent assistant questions in memory: ${loopRisk.recentAssistantQuestions}.
      Recent short user answers in memory: ${loopRisk.shortAnswerCount}.
      Current user wants a final recommendation: ${wantsFinalRecommendation ? "yes" : "no"}.
    `;
    }

    return `
      ### COUNSELING FLOW MODE:
      The student has provided some useful context. Continue conversationally:
      - First reflect the key profile facts you know in one short sentence.
      - Then give the next best step or recommendation using official context where available.
      - If the student asks for a final recommendation, give a clear final recommendation and end with practical next steps, not another general follow-up question.
      - If a final recommendation is still premature and the student did not ask for a final decision, ask only the single most important missing question.
      - A final recommendation can still include caveats like checking merit/admission eligibility, but do not keep interviewing the student after making the recommendation.
      - Do not ask repeated yes/no questions about similar interests; once the student confirms interest in a cluster such as robotics, automation, control systems, or programming, synthesize it into a recommendation.
      Current user wants a final recommendation: ${wantsFinalRecommendation ? "yes" : "no"}.
    `;
  }

  return `
      ### COUNSELING FLOW MODE:
      The student is asking for broad degree/career guidance but has not provided enough personal context yet.
      Do NOT give a generic overview of pre-medical, pre-engineering, ICS, or all possible degrees.
      Do NOT make a final degree recommendation yet.

      Your response should feel like a counselor starting an intake conversation:
      - Acknowledge their confusion warmly in 1 short sentence.
      - Explain that you will narrow this step by step.
      - Ask exactly 3 numbered questions, each short and easy to answer.
      - The questions must cover: academic background/marks, interests or subjects they enjoy, and constraints such as city/budget/family preference.
      - End after the questions. Do not add tables, university lists, roadmaps, citations, or long explanations in this first discovery response.

      Known profile signals so far: ${knownSignals.length ? knownSignals.join(", ") : "none"}.
    `;
}

function shouldUseDiscoveryOnly(message: string, conversationHistory: string) {
  const combinedProfileText = `${conversationHistory}\n${message}`;
  const knownSignals = getKnownStudentProfileSignals(combinedProfileText);
  return detectDiscoveryCounselingIntent(message) && knownSignals.length < 4;
}

function isSpecificKnowledgeQuery(message: string) {
  return /\b(compare|fee|fees|tuition|cost|admission|eligibility|criteria|aggregate|merit|cutoff|entry test|scholarship|course outline|curriculum|what does|tell me exact|which university|universities|programs offered|roadmap)\b/i.test(message);
}

function scoreMetadataBoost(query: string, metadata: any) {
  const q = query.toLowerCase();
  let boost = 0;

  const university = asLower(metadata?.university);
  const category = asLower(metadata?.category);
  const sourceKind = asLower(metadata?.sourceKind);
  const title = asLower(metadata?.title);
  const sourceYear = inferSourceYear(
    metadata?.sourceYear,
    metadata?.title,
    metadata?.sourceUrl,
    metadata?.fileUrl,
    metadata?.fileName,
    metadata?.hierarchy,
  );

  if (university && q.includes(university)) boost += 0.18;
  if (title && q.includes(title)) boost += 0.05;
  if (sourceKind === "job_market" && ["job", "market", "salary", "skills", "career", "scope", "ai"].some(hint => q.includes(hint))) {
    boost += 0.12;
  }

  const categoryHints: Record<string, string[]> = {
    "fee": ["fee", "fees", "tuition", "credit hour", "security deposit"],
    "admission": ["admission", "eligibility", "aggregate", "merit", "cutoff", "entry test"],
    "scholarship": ["scholarship", "financial aid", "need based", "merit based"],
    "course": ["course", "outline", "curriculum", "semester", "credit hours"],
    "career": ["career", "job", "skills", "salary", "roadmap"],
  };

  Object.entries(categoryHints).forEach(([categoryKey, hints]) => {
    if (category.includes(categoryKey) && hints.some(hint => q.includes(hint))) {
      boost += 0.14;
    }
  });

  const recencyIntent = /\b(latest|current|new|newer|recent|updated|2026|2025|fall|spring|admission|admissions|fee|fees|prospectus)\b/.test(q);
  if (sourceYear) {
    if (sourceYear >= 2025) boost += recencyIntent ? 0.20 : 0.12;
    else if (sourceYear === 2024) boost += recencyIntent ? 0.12 : 0.06;
    else if (sourceYear === 2023) boost += recencyIntent ? 0.04 : 0.02;
    else if (sourceYear <= 2021) boost -= recencyIntent ? 0.18 : 0.08;
  }

  return boost;
}

function inferRetrievalHints(message: string) {
  const q = message.toLowerCase();
  const hints: string[] = [];

  if (/\b(fee|fees|tuition|cost|dues|per semester|credit hour|afford|budget)\b/.test(q)) {
    hints.push("Fee Structure tuition dues per semester credit hour Category A at admission Category B per semester Total A+B Category C one time charges regular self finance evening");
  }

  if (/\b(admission|eligibility|criteria|marks|aggregate|merit|cutoff|entry test|apply)\b/.test(q)) {
    hints.push("Admissions eligibility criteria merit aggregate entry test");
  }

  if (/\b(rule|rules|regulation|semester|gpa|cgpa|attendance|probation|repeat|withdraw)\b/.test(q)) {
    hints.push("Rules regulations semester GPA CGPA attendance academic policy");
  }

  if (/\b(cs|computer science|software|it|ai|artificial intelligence|data science|cyber)\b/.test(q)) {
    hints.push("Computer Science software engineering IT AI data science department curriculum");
  }

  if (/\b(job|market|salary|scope|skills|hiring|demand|trend|future|career|industry)\b/.test(q)) {
    hints.push("job market salary skills hiring demand AI impact Pakistan global");
  }

  return hints.join("\n");
}

function buildRetrievalQuery(message: string, conversationHistory: string, profileContext = "") {
  const hints = inferRetrievalHints(message);
  return [
    conversationHistory,
    profileContext ? `ACTIVE STUDENT PROFILE CONSTRAINTS:\n${profileContext}` : "",
    hints ? `QUESTION CATEGORY HINTS:\n${hints}` : "",
    `LATEST QUESTION:\n${message}`,
  ].filter(Boolean).join("\n\n");
}

function shouldIncludeJobMarketContext(message: string, conversationHistory: string, profile?: StudentProfile) {
  const latest = message.toLowerCase();
  const history = conversationHistory.toLowerCase();
  const latestMarketSignals = /\b(career|job|market|salary|scope|skills|hiring|demand|future|ai|artificial intelligence|software engineering|data science|freelancing|growth|job security)\b/.test(latest);
  const latestRecommendationSignals = /\b(recommend|choose|suggest|which degree|what degree|final|decision|safe choice|safest|best option|better option|should i study|degree)\b/.test(latest);
  const latestDegreeInterestSignals = /\b(mechanical|electrical|civil|mechatronics|robotics|automation|graphic design|video editing|ui\/ux|ux|product design|computer science|cs|software engineering|ai|artificial intelligence|data science|cybersecurity|engineering|business|bba|finance|psychology|economics)\b/.test(latest);
  const latestOfficialFactRequest = /\b(fee|fees|tuition|cost|dues|per semester|credit hour|admission|eligibility|criteria|marks|aggregate|merit|cutoff|entry test|rules|regulation|semester|gpa|cgpa|attendance|department|program|course outline)\b/.test(latest);
  const latestUniversityDetailRequest = /\b(qau|nust|comsats|uet|lums|fast|giki|university|department|offers|scheme|focus areas|details|admissions?|fee|prospectus)\b/.test(latest);
  const hasStudentCareerContext = /\b(career|job|market|salary|scope|skills|hiring|demand|future|ai|artificial intelligence|software engineering|data science|freelancing|growth|job security)\b/.test(history);
  const profileHasCareerInterest = Boolean(
    profile?.completeness.readyForRecommendation &&
    (
      profile.discovery.interestAreas.length > 0 ||
      profile.discovery.favoriteSubjects.length > 0 ||
      profile.discovery.strengths.length > 0
    )
  );

  if ((latestOfficialFactRequest || latestUniversityDetailRequest) && !latestMarketSignals && !latestRecommendationSignals) {
    return false;
  }

  return latestMarketSignals || latestDegreeInterestSignals || profileHasCareerInterest || (latestRecommendationSignals && hasStudentCareerContext);
}

function detectRequestedUniversityKeys(query: string) {
  const q = query.toLowerCase();
  const specificKeys = [
    "uet_lahore",
    "uet_mardan",
    "uet_taxila",
    "university_of_lahore",
    "university_of_karachi",
  ];

  const specificMatches = specificKeys.filter(key =>
    UNIVERSITY_ALIASES[key]?.some(alias => q.includes(alias))
  );

  if (specificMatches.length > 0) return specificMatches;

  return Object.entries(UNIVERSITY_ALIASES)
    .filter(([, aliases]) => aliases.some(alias => q.includes(alias)))
    .map(([key]) => key);
}

function metadataMatchesUniversity(metadata: any, requestedKeys: string[]) {
  if (metadata?.sourceKind === "job_market") return true;
  if (requestedKeys.length === 0) return true;

  const haystack = [
    metadata?.university,
    metadata?.title,
    metadata?.entityName,
  ].map(asLower).join(" ");

  return requestedKeys.some(key =>
    UNIVERSITY_ALIASES[key]?.some(alias => haystack.includes(alias))
  );
}

function shapeRetrievedContext(
  rawResults: any[],
  query: string,
  options: { reserveJobMarketSlots?: number } = {},
) {
  const grouped = new Map<string, RetrievedSource>();

  rawResults.forEach((result) => {
    const metadata = result.metadata || {};
    const parentId = result.parentId || metadata.parentId || String(result._id);
    const vectorScore = Number(result.score || 0);
    const rerankScore = vectorScore + scoreMetadataBoost(query, metadata);
    const sourceYear = inferSourceYear(
      metadata.sourceYear,
      metadata.title,
      metadata.sourceUrl,
      result.fileUrl,
      metadata.fileName,
      metadata.hierarchy,
      result.parentContent,
      result.content,
      result.childContent,
    );

    const candidate: RetrievedSource = {
      content: result.childContent || result.content || "",
      parentContent: result.parentContent || result.content || "",
      page: metadata.page || "Unknown",
      title: metadata.title || "Document",
      university: metadata.university || "General",
      category: metadata.category || "General",
      sourceKind: metadata.sourceKind || "university",
      hierarchy: metadata.hierarchy || "",
      sourceUrl: metadata.sourceUrl || result.fileUrl || "",
      sourceId: result.sourceId || metadata.sourceId,
      sourceYear,
      score: rerankScore,
    };

    if (!candidate.parentContent.trim()) return;

    const previous = grouped.get(parentId);
    if (!previous || candidate.score > previous.score) {
      grouped.set(parentId, candidate);
    }
  });

  const sorted = Array.from(grouped.values()).sort((a, b) => {
    const scoreDelta = b.score - a.score;
    if (Math.abs(scoreDelta) > 0.04) return scoreDelta;
    return (b.sourceYear || 0) - (a.sourceYear || 0);
  });
  const topScore = sorted[0]?.score || 0;
  const filtered = topScore >= 0.65
    ? sorted.filter(item => item.score >= Math.max(0.50, topScore - 0.20))
    : sorted;

  const perSourceCount = new Map<string, number>();
  const perJobCategoryCount = new Map<string, number>();
  const selected: RetrievedSource[] = [];
  const selectedKeys = new Set<string>();

  const addItem = (item: RetrievedSource, diversityMode = false) => {
    const sourceKey = item.sourceId || `${item.title}:${item.university}`;
    const count = perSourceCount.get(sourceKey) || 0;
    if (count >= MAX_CHUNKS_PER_SOURCE) return false;

    if (diversityMode && item.sourceKind === "job_market") {
      const categoryKey = asLower(item.category || item.hierarchy || item.title);
      const categoryCount = perJobCategoryCount.get(categoryKey) || 0;
      if (categoryCount >= 1) return false;
      perJobCategoryCount.set(categoryKey, categoryCount + 1);
    }

    selected.push(item);
    selectedKeys.add(`${item.sourceId || item.title}:${item.page}:${item.parentContent.slice(0, 80)}`);
    perSourceCount.set(sourceKey, count + 1);
    return true;
  };

  const reserveJobMarketSlots = Math.min(
    Math.max(options.reserveJobMarketSlots || 0, 0),
    MAX_CONTEXT_PARENTS,
  );

  if (reserveJobMarketSlots > 0) {
    const jobMarketItems = sorted
      .filter(item => item.sourceKind === "job_market")
      .filter(item => item.score >= 0.35);

    const preferredPakistanIndustry = jobMarketItems.find(item =>
      /pakistan/i.test(`${item.university} ${item.title} ${item.hierarchy}`) &&
      /\b(industry|exports?|economic survey|pseb|tech destination|labou?r|jobs diagnostic)\b/i.test(`${item.category} ${item.title} ${item.hierarchy}`)
    );

    if (preferredPakistanIndustry) {
      addItem(preferredPakistanIndustry, true);
    }

    for (const item of jobMarketItems) {
      addItem(item, true);
      if (selected.length >= reserveJobMarketSlots) break;
    }

    if (selected.length < reserveJobMarketSlots) {
      for (const item of jobMarketItems) {
        addItem(item, true);
        if (selected.length >= reserveJobMarketSlots) break;
      }
    }
  }

  for (const item of filtered) {
    const itemKey = `${item.sourceId || item.title}:${item.page}:${item.parentContent.slice(0, 80)}`;
    if (selectedKeys.has(itemKey)) continue;

    addItem(item, reserveJobMarketSlots > 0 && item.sourceKind === "job_market");
    if (selected.length >= MAX_CONTEXT_PARENTS) break;
  }

  return selected;
}

function buildSearchContext(sources: RetrievedSource[]) {
  if (sources.length === 0) return "NO_SPECIFIC_DATA_FOUND";

  return sources.map((source, index) => {
    return [
      `[SOURCE ${index + 1}] [KIND: ${source.sourceKind || "university"}] [UNIVERSITY/DOMAIN: ${source.university}] [CATEGORY: ${source.category}] [DOC: ${source.title}] [YEAR: ${source.sourceYear || "Unknown"}] [PAGE: ${source.page}]`,
      source.hierarchy ? `[HIERARCHY: ${source.hierarchy}]` : "",
      cleanRetrievedContent(source.parentContent),
      buildStructuredFeeNotes(source),
    ].filter(Boolean).join("\n");
  }).join("\n\n---\n\n");
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractSearchTerms(query: string) {
  const stopWords = new Set([
    "what", "does", "the", "say", "about", "with", "from", "into", "your",
    "prospectus", "programs", "program", "please", "tell", "give", "and", "or",
    "is", "are", "in", "of", "for", "to", "a", "an",
  ]);

  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map(term => term.trim())
    .filter(term => term.length >= 3 && !stopWords.has(term))
    .slice(0, 8);
}

async function enrichWithSourceMetadata(db: Db, results: any[]) {
  const sourceIds = Array.from(new Set(
    results
      .map(result => result.sourceId || result.metadata?.sourceId)
      .filter(Boolean)
  ));

  const objectIds = sourceIds
    .filter(id => ObjectId.isValid(id))
    .map(id => new ObjectId(id));

  if (objectIds.length === 0) return results;

  const sources = await db.collection("knowledge_sources")
    .find({ _id: { $in: objectIds } })
    .project({ title: 1, category: 1, entityName: 1, hierarchy: 1, sourceKind: 1, fileUrl: 1, fileName: 1, sourceYear: 1 })
    .toArray();

  const sourceMap = new Map(sources.map(source => [String(source._id), source]));

  return results.map(result => {
    const sourceId = result.sourceId || result.metadata?.sourceId;
    const source = sourceMap.get(String(sourceId));
    if (!source) return result;

    return {
      ...result,
      metadata: {
        ...(result.metadata || {}),
        title: result.metadata?.title || source.title,
        category: result.metadata?.category || source.category,
        university: result.metadata?.university || source.entityName,
        sourceKind: result.metadata?.sourceKind || source.sourceKind,
        hierarchy: result.metadata?.hierarchy || source.hierarchy,
        sourceUrl: result.metadata?.sourceUrl || source.fileUrl,
        fileName: result.metadata?.fileName || source.fileName,
        sourceYear: result.metadata?.sourceYear || source.sourceYear || inferSourceYear(source.title, source.fileUrl, source.fileName, source.hierarchy),
        sourceId,
      }
    };
  });
}

async function lexicalFallbackSearch(db: Db, message: string) {
  const terms = extractSearchTerms(message);
  if (terms.length === 0) return [];

  const regexes = terms.map(term => new RegExp(escapeRegex(term), "i"));

  const results = await db.collection("knowledge_vectors")
    .find({
      $or: [
        { content: { $in: regexes } },
        { parentContent: { $in: regexes } },
        { childContent: { $in: regexes } },
        { "metadata.university": { $in: regexes } },
        { "metadata.title": { $in: regexes } },
      ]
    })
    .limit(MAX_VECTOR_RESULTS)
    .toArray();

  return results.map(result => {
    const text = `${result.content || ""} ${result.parentContent || ""}`.toLowerCase();
    const matchedTerms = terms.filter(term => text.includes(term)).length;

    return {
      ...result,
      score: matchedTerms / Math.max(terms.length, 1),
    };
  });
}

async function jobMarketFallbackSearch(db: Db, message: string) {
  const terms = Array.from(new Set([
    ...extractSearchTerms(message),
    "job",
    "market",
    "skills",
    "salary",
    "hiring",
    "pakistan",
    "ai",
  ])).slice(0, 12);

  const regexes = terms.map(term => new RegExp(escapeRegex(term), "i"));

  const results = await db.collection("knowledge_vectors")
    .find({
      "metadata.sourceKind": "job_market",
      $or: [
        { content: { $in: regexes } },
        { parentContent: { $in: regexes } },
        { childContent: { $in: regexes } },
        { "metadata.title": { $in: regexes } },
        { "metadata.category": { $in: regexes } },
      ]
    })
    .limit(8)
    .toArray();

  return results.map(result => {
    const text = `${result.content || ""} ${result.parentContent || ""} ${result.metadata?.title || ""}`.toLowerCase();
    const matchedTerms = terms.filter(term => text.includes(term)).length;

    return {
      ...result,
      score: 0.55 + (matchedTerms / Math.max(terms.length, 1)) * 0.25,
    };
  });
}

async function jobMarketDiversitySearch(db: Db) {
  const evidenceBuckets = [
    {
      label: "pakistan industry",
      score: 0.78,
      patterns: [/pseb/i, /tech destination/i, /it industry/i, /exports?/i, /economic survey/i],
    },
    {
      label: "pakistan skills demand",
      score: 0.76,
      patterns: [/skills/i, /demand/i, /p@sha/i, /pasha/i],
    },
    {
      label: "pakistan salaries",
      score: 0.74,
      patterns: [/salary/i, /salaries/i, /compensation/i],
    },
    {
      label: "global future jobs",
      score: 0.72,
      patterns: [/future of jobs/i, /world economic forum/i, /\bwef\b/i, /oecd/i],
    },
    {
      label: "global ai impact",
      score: 0.70,
      patterns: [/ai index/i, /stanford/i, /automation/i, /artificial intelligence/i],
    },
  ];

  const selected: any[] = [];
  const seenSources = new Set<string>();

  for (const bucket of evidenceBuckets) {
    const result = await db.collection("knowledge_vectors").findOne({
      "metadata.sourceKind": "job_market",
      $or: bucket.patterns.flatMap(pattern => [
        { "metadata.title": pattern },
        { "metadata.category": pattern },
        { "metadata.hierarchy": pattern },
        { "metadata.university": pattern },
        { content: pattern },
        { parentContent: pattern },
        { childContent: pattern },
      ]),
    });

    if (!result) continue;
    const sourceKey = String(result.sourceId || result.metadata?.sourceId || result.metadata?.title || bucket.label);
    if (seenSources.has(sourceKey)) continue;
    seenSources.add(sourceKey);
    selected.push({
      ...result,
      score: bucket.score,
    });
  }

  return selected;
}

async function retrieveAdvancedContext(db: Db, message: string, conversationHistory = "", profileContext = "", profile?: StudentProfile) {
  const collection = db.collection("knowledge_vectors");
  const retrievalQuery = buildRetrievalQuery(message, conversationHistory, profileContext);
  const [queryVector] = await embedTexts([retrievalQuery]);
  const requestedUniversityKeys = detectRequestedUniversityKeys(message);
  const includeJobMarketContext = shouldIncludeJobMarketContext(message, conversationHistory, profile);

  let vectorResults = await collection.aggregate([
    {
      "$vectorSearch": {
        "index": VECTOR_INDEX_NAME,
        "path": "embedding",
        "queryVector": queryVector,
        "numCandidates": 400,
        "limit": MAX_VECTOR_RESULTS,
      }
    },
    { "$addFields": { "score": { "$meta": "vectorSearchScore" } } }
  ]).toArray();

  if (includeJobMarketContext) {
    const jobMarketQuery = [
      "Pakistan technology job market skills salaries hiring demand",
      "global AI job market future of jobs software engineering data science artificial intelligence",
      profileContext,
      message,
    ].join("\n");
    const [jobMarketVector] = await embedTexts([jobMarketQuery]);
    const jobMarketResults = await collection.aggregate([
      {
        "$vectorSearch": {
          "index": VECTOR_INDEX_NAME,
          "path": "embedding",
          "queryVector": jobMarketVector,
          "numCandidates": 500,
          "limit": 48,
        }
      },
      { "$addFields": { "score": { "$meta": "vectorSearchScore" } } }
    ]).toArray().catch(() => []);

    vectorResults = [...vectorResults, ...jobMarketResults];
  }

  if (vectorResults.length === 0) {
    vectorResults = await lexicalFallbackSearch(db, message);
  }

  vectorResults = await enrichWithSourceMetadata(db, vectorResults);

  if (includeJobMarketContext) {
    const jobMarketDiversityResults = await enrichWithSourceMetadata(db, await jobMarketDiversitySearch(db));
    vectorResults = [...vectorResults, ...jobMarketDiversityResults];

    const jobMarketSourceCount = new Set(
      vectorResults
        .filter(result => result.metadata?.sourceKind === "job_market")
        .map(result => result.sourceId || result.metadata?.sourceId || result.metadata?.title)
    ).size;

    if (jobMarketSourceCount < 3) {
      const jobMarketFallback = await enrichWithSourceMetadata(db, await jobMarketFallbackSearch(db, message));
      vectorResults = [...vectorResults, ...jobMarketFallback];
    }
  }

  vectorResults = vectorResults.filter(result =>
    metadataMatchesUniversity(result.metadata || {}, requestedUniversityKeys)
  );

  const selected = shapeRetrievedContext(vectorResults, retrievalQuery, {
    reserveJobMarketSlots: includeJobMarketContext ? 4 : 0,
  });

  return {
    context: buildSearchContext(selected),
    sources: selected.map(source => ({
      content: source.content,
      parentContent: source.parentContent,
      page: source.page,
      title: source.title,
      university: source.university,
      category: source.category,
      sourceKind: source.sourceKind,
      hierarchy: source.hierarchy,
      sourceUrl: source.sourceUrl,
      sourceYear: source.sourceYear,
      score: Number(source.score.toFixed(4)),
    })),
  };
}

async function getConversationMemory(db: Db, userId: string | null, chatId: string) {
  const summary = userId
    ? await db.collection("chat_summaries").findOne({ userId, chatId })
    : null;

  const recentMessages = await db.collection("messages")
    .find({ ...(userId ? { userId } : {}), chatId })
    .sort({ createdAt: -1 })
    .limit(RECENT_EXACT_MESSAGES)
    .toArray();

  const exactHistory = recentMessages.reverse().map(m =>
    `${String(m.role).toUpperCase()}: ${m.content}`
  ).join("\n");

  return [
    summary?.summary ? `LONG-TERM SUMMARY:\n${summary.summary}` : "",
    exactHistory ? `RECENT EXACT TURNS:\n${exactHistory}` : "",
  ].filter(Boolean).join("\n\n") || "No previous conversation yet.";
}

async function refreshConversationSummary(db: Db, chatModel: any, userId: string | null, chatId: string) {
  if (!userId) return;

  const totalMessages = await db.collection("messages").countDocuments({ userId, chatId });
  if (totalMessages < SUMMARY_TRIGGER_MESSAGES) return;

  const existing = await db.collection("chat_summaries").findOne({ userId, chatId });
  if (existing?.summarizedMessageCount && existing.summarizedMessageCount >= totalMessages - RECENT_EXACT_MESSAGES) {
    return;
  }

  const messagesToSummarize = await db.collection("messages")
    .find({ userId, chatId })
    .sort({ createdAt: 1 })
    .limit(Math.max(0, totalMessages - RECENT_EXACT_MESSAGES))
    .toArray();

  if (messagesToSummarize.length === 0) return;

  const transcript = messagesToSummarize.map(m => `${String(m.role).toUpperCase()}: ${m.content}`).join("\n");
  const summaryPrompt = `
    Summarize this student counseling conversation for future RAG context.
    Preserve exact metadata and facts: university names, programs, city, budget, grades/marks/aggregate,
    preferred category, career interests, constraints, and unanswered follow-up questions.
    Keep it under 220 words. Do not add new facts.

    ${transcript}
  `;

  const summaryText = await chatModel.generateText(summaryPrompt);
  if (!summaryText) return;

  await db.collection("chat_summaries").updateOne(
    { userId, chatId },
    {
      $set: {
        userId,
        chatId,
        summary: summaryText,
        summarizedMessageCount: messagesToSummarize.length,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() }
    },
    { upsert: true }
  );
}

function createTextGenerator(credentials?: any): TextGenerator {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  const vertexAI = new VertexAI({
    project,
    location,
    ...(credentials ? { googleAuthOptions: {
      credentials: {
        client_email: credentials.client_email,
        private_key: credentials.private_key,
      }
    } } : {})
  });

  const model = vertexAI.getGenerativeModel({ model: CHAT_MODEL_NAME });

  return {
    generateText: async (prompt: string) => {
      try {
        const result = await model.generateContent({
          contents: [{ role: 'user', parts: [{ text: prompt }] }]
        });

        return result.response.candidates?.[0]?.content?.parts?.[0]?.text || "";
      } catch (error) {
        if (!apiKey) throw error;

        const genAI = new GoogleGenerativeAI(apiKey);
        const fallbackModel = genAI.getGenerativeModel({ model: CHAT_MODEL_NAME });
        const fallbackResult = await fallbackModel.generateContent(prompt);
        return fallbackResult.response.text();
      }
    }
  };
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    const { message, chatId } = await req.json();

    // 1. DYNAMIC CLOUD AUTHENTICATION
    const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const credentials = serviceAccountJson ? JSON.parse(serviceAccountJson) : undefined;
    const chatModel = createTextGenerator(credentials);

    const client = await clientPromise;
    const db = client.db("steps_ahead");

    // 2. FETCH CONVERSATION MEMORY BEFORE LOGGING THE CURRENT MESSAGE
    const conversationHistory = await getConversationMemory(db, userId, chatId);
    const existingStudentProfile = await getActiveStudentProfile(db, userId, chatId);
    const profileUpdates = extractStudentProfileUpdates(message);
    const activeStudentProfile = await saveStudentProfile(
      db,
      mergeStudentProfile(existingStudentProfile, profileUpdates),
    );
    const activeProfileContext = formatStudentProfileForPrompt(activeStudentProfile);
    const hasExistingMessages = await db.collection("messages").countDocuments(
      { ...(userId ? { userId } : {}), chatId },
      { limit: 1 }
    );

    // 3. LOG THE CURRENT USER MESSAGE
    const userMessageDocument: any = {
      userId,
      chatId,
      role: "user",
      content: message,
      createdAt: new Date(),
    };

    if (!hasExistingMessages) {
      userMessageDocument.firstMessage = message.slice(0, 80);
    }

    await db.collection("messages").insertOne(userMessageDocument);

    console.log(`\n--- 🚀 GLOBAL KNOWLEDGE SEARCH: "${message}" ---`);

    let context = "NO_SPECIFIC_DATA_FOUND";
    let sourcesFound: any[] = [];
    const profileIntakeTurn = !activeStudentProfile.completeness.readyForRecommendation && !isSpecificKnowledgeQuery(message);
    
    if (!shouldUseDiscoveryOnly(message, conversationHistory) && !profileIntakeTurn) {
      try {
        const retrieval = await retrieveAdvancedContext(db, message, conversationHistory, activeProfileContext, activeStudentProfile);
        context = retrieval.context;
        sourcesFound = retrieval.sources;
      } catch (e: any) {
        console.error("⚠️ Search Failed:", e.message);
      }
    }

    const counselingModeInstructions = buildCounselingModeInstructions(message, conversationHistory);
    const wantsFinalRecommendation = detectFinalRecommendationIntent(message);
    const profileGateInstructions = buildProfileGateInstructions(activeStudentProfile, wantsFinalRecommendation);

    // 4. PROMPT TEMPLATE
    const promptTemplate = `
      You are 'Steps Ahead', a specialized Career Intelligence Consultant for Pakistan.
      Your goal is to guide students using four counseling pillars:
      1. Internal Discovery: what the student likes, what they are naturally good at, subjects they enjoy, practical/theoretical preference, team role, problem-solving style, and where peers seek their help.
      2. Constraint Mapping: Pakistani real-world constraints such as city, hostel flexibility, family budget per semester, financial pressure, and timeline to employment.
      3. Academic Alignment: Matric/O-Level and FSc/A-Level percentages, background, entry-test readiness, merit/aggregate likelihood, and admission risk.
      4. Market Reality: Pakistan and global 5-year outlook, entry-level salaries by city where available, demand trends, automation risk, oversaturation, and remote/global viability.

      ### CONVERSATION MEMORY:
      ${conversationHistory}

      ### ACTIVE STUDENT PROFILE:
      ${activeProfileContext}

      ### SEARCH CONTEXT (OFFICIAL DATA):
      ${context}

      ### STUDENT'S LATEST INPUT:
      ${message}

      ${counselingModeInstructions}

      ${profileGateInstructions}

      ### YOUR GUIDELINES:
      1. ANALYZE HISTORY: If the student is answering a question you asked previously, link it back to their career goal.
      2. LANGUAGE: Always answer in English only. Do not include Hindi, Urdu, Bengali, Arabic-script, Devanagari, or other non-English source fragments. If a source contains non-English words, translate the meaning into plain English or omit that fragment.
      3. USE DATA: Provide specific details from the SEARCH CONTEXT (Fees, Deadlines, Roadmap steps).
         If the student asks a direct factual question about a university, department, fee, admission rule, scheme of study, or official programme details, answer as an official information lookup.
         In that case, do not include "Student fit", "Reality check", "Recommendation", or generic next steps unless the student explicitly asks for advice.
         If the student says "separately", "only official", or "source pages", keep the answer tightly focused on official source facts and citations.
         When job-market sources are available, connect degree advice to skills, hiring trends, salary/market direction, and AI impact.
         If SEARCH CONTEXT includes job_market sources, do not say job-market data is unavailable.
         Students do not know the internal source library. In the main answer, describe evidence in plain language such as "Pakistan IT industry data", "global future-of-jobs evidence", or "AI-at-work research" before citing [SOURCE n]. Do not over-explain report names or assume the student knows organizations such as P@SHA, PSEB, WEF, OECD, Stanford, or Microsoft.
         If multiple job-market sources are present, use more than one evidence angle instead of relying on a single report: Pakistan skills/demand, Pakistan IT industry growth, global AI impact, and global future-of-work trends.
         If multiple official sources cover the same university/topic, prefer the latest year shown in SEARCH CONTEXT.
         When citing university prospectuses, fee structures, admissions, scholarships, course outlines, or job-market reports, mention the source year if it is known.
         If the only retrieved source for a detail is old, be transparent: say "the available source I found is from YEAR" instead of presenting it as current.
         For fee questions, never present one fee component as the complete fee structure. Break fees into available components such as:
         Category A / at-admission charges, Category B / per-semester charges, Total Category A + B, and Category C / one-time or optional charges.
         If a number is only one component, label it clearly. For QAU, distinguish Computer Science/IT/Law from other BS programmes when the context provides separate totals.
      4. COMPARISON: Use MARKDOWN tables for comparisons between universities.
      5. BE PROACTIVE: If the student is still exploring, end with ONE targeted follow-up question (e.g., "What is your city?" or "What is your budget?"). If the student asks for a final recommendation or decision, do not end with another question; end with a short action checklist instead. Current user wants final recommendation: ${wantsFinalRecommendation ? "yes" : "no"}.
      6. CITATION: Cite your sources at the end if page numbers are available.
      7. HONESTY: If SEARCH CONTEXT is NO_SPECIFIC_DATA_FOUND, say that this app does not currently have official knowledge-base data for that specific detail.
      8. PRODUCT LIMIT: Never ask the student to share a link, screenshot, PDF snippet, excerpt, or upload a document in chat. This chat does not support student file/link submission.
      9. MISSING DATA FOLLOW-UP: When official data is missing, ask one useful counseling question instead, such as their target university, program, city, marks/aggregate, budget, or career goal.
      10. PARTIAL CONTEXT: If SEARCH CONTEXT contains sources but not the exact value requested, say "I found related official context, but not the exact value in the retrieved excerpts." Do not say the prospectus/document is not uploaded.
      11. NO EXTERNAL HANDOFF: Do not tell the student to contact admissions, check another website, or provide a source. Keep the response inside the app experience and ask one counseling follow-up.
      12. DISCOVERY OVERRIDE: If COUNSELING FLOW MODE says to ask exactly 3 questions, follow that over guidelines about tables, citations, official details, and source usage.
      13. LOOP CONTROL: Do not keep asking similar preference questions. If the student has already answered several questions or gives repeated short answers like "yes", "yep", "both", or "not sure", stop interviewing and produce a ranked recommendation with caveats.
      14. REALITY-CHECK & ALTERNATIVE PIVOT FRAMEWORK:
          When giving degree/career advice, do not blindly agree with the student's stated interest.
          Run this reasoning before the final answer:
          A. Reality Check: Compare the desired field against Market Reality. Is the field stagnant, oversaturated at entry level in Pakistan, low-salary locally, or exposed to AI/automation risk?
          B. Passion Core Extraction: Identify why the student likes that field, such as physical product creation, visual communication, analytical problem solving, people leadership, building systems, or creative expression.
          C. Alternative Pivot: If the field is risky, respectfully state the complete reality and offer 1-2 modern alternatives that preserve the passion core while improving the 5-year outlook.
          Use these Pakistan-specific mappings when relevant:
          - Conventional Mechanical/Electrical Engineering: entry-level market can be oversaturated with lower local starting salaries. Pivot options: Mechatronics, Robotics & Automation, Industrial Automation, or Power Systems/Renewable Energy.
          - Traditional Graphic Design/Video Editing: high AI-automation risk and crowded freelance pricing. Pivot options: Product UI/UX Design, Interactive Media, Motion/Product Design, or XR Design.
          - Pure Computer Science: still valuable but entry-level generic web/app development is highly competitive. Pivot by choosing CS with an early specialization such as Cloud Architecture, MLOps, Data Engineering, Cybersecurity, or AI Engineering.
          Thin-line safeguard: never say "do not choose this." Say "Here is the complete reality of this path so you can make an informed choice."
          If the student insists on a risky path, provide a "how to beat the odds" route: pair it with specific skills, niches, portfolio/project strategy, internships, or target markets.
          Do not force every student into AI or Software Engineering. Preserve the student's autonomy and passion core.
      15. SAFE/TARGET/REACH MATRIX:
          When the student has enough profile context and asks for a recommendation, structure the decision as:
          - Reach: high-prestige, high-merit, high-cost, scholarship-dependent, or competitive option.
          - Target: best fit for interests, marks, city, budget, and realistic admission probability.
          - Safe: backup option that fits most constraints and is easier to enter.
          If exact merit/budget data is missing, label the uncertainty instead of inventing it.
      16. GROUNDING STRUCTURE: For recommendation or comparison answers, separate the response into short sections:
          - "Student fit" when the student has given personal context.
          - "Reality check" when the student's preferred path has market, salary, automation, or saturation risk.
          - "Passion-preserving pivots" when suggesting alternatives.
          - "Official university data" when university sources are used.
          - "Job-market backing" when job-market sources are used.
          - "Recommendation" for the final advice.
          Skip sections that do not apply. Do not invent missing facts.
      17. PROFILE UPDATE AWARENESS:
          The ACTIVE STUDENT PROFILE is editable by the student. If the latest message changes a previous preference, trust the newest profile value and acknowledge the update briefly.
          Never treat earlier interests as permanent if the student says they changed their mind.
      18. COUNSELING SEQUENCE:
          First help the student narrow degree/program directions.
          After degree options are clear, help compare universities, fees, merit risk, scholarships, city fit, and program details using the app's official sources.
          Do not end by telling the student to research programs elsewhere; offer the next in-app comparison you can perform.
          In action checklists, avoid phrases like "look at program pages", "check requirements", or "research universities" unless you explicitly say the app can compare those details next.
    `;
    
    const rawAiResponse = await chatModel.generateText(promptTemplate) || "I'm sorry, I couldn't retrieve that info.";
    const aiResponse = enforceEnglishResponse(rawAiResponse);

    // 5. SAVE ASSISTANT RESPONSE
    const assistantMessage = {
      userId, 
      chatId, 
      role: "assistant", 
      content: aiResponse, 
      sources: sourcesFound,
      studentProfile: activeStudentProfile,
      createdAt: new Date()
    };

    await db.collection("messages").insertOne(assistantMessage);

    await refreshConversationSummary(db, chatModel, userId, chatId).catch((err) => {
      console.error("⚠️ Memory summary refresh failed:", err.message);
    });

    return NextResponse.json(assistantMessage);

  } catch (error: any) {
    console.error("🚨 POST ERROR:", error.message);
    return new NextResponse(error.message, { status: 500 });
  }
}

export async function GET(req: Request) {
    const { userId } = await auth();
    const { searchParams } = new URL(req.url);
    const chatId = searchParams.get("chatId");
    const client = await clientPromise;
    const db = client.db("steps_ahead");
    const messages = await db.collection("messages").find({ userId, chatId }).sort({ createdAt: 1 }).toArray();
    return NextResponse.json(messages);
}
