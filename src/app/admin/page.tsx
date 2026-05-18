"use client";

import { useEffect, useMemo, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { UploadButton } from "@/utils/uploadthing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DeleteModal } from "@/components/DeleteModal";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Filter,
  Globe2,
  GraduationCap,
  HardDrive,
  LibraryBig,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  University,
  UploadCloud,
  X,
} from "lucide-react";

type KnowledgeSource = {
  _id: string;
  title?: string;
  category?: string;
  entityName?: string;
  sourceKind?: string;
  sourceOrigin?: string;
  sourceType?: string;
  hierarchy?: string;
  fileUrl?: string;
  fileName?: string;
  fileKey?: string;
  status?: string;
  chunkCount?: number;
  createdAt?: string;
};

const defaultCategories = ["University", "Career Path", "Scholarship", "Admission Policy"];
const sourceKindOptions = [
  { value: "university", label: "University Data" },
  { value: "job_market", label: "Job Market Data" },
  { value: "career", label: "Career Roadmap" },
  { value: "general", label: "General Evidence" },
];

export default function AdminDashboard() {
  const router = useRouter();
  const [docs, setDocs] = useState<KnowledgeSource[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [categories, setCategories] = useState(defaultCategories);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [sourceToDelete, setSourceToDelete] = useState<{ id: string; fileKey?: string; title?: string } | null>(null);
  const [formData, setFormData] = useState({
    title: "",
    category: "University",
    entityName: "",
    sourceKind: "university",
    hierarchy: "",
    fileUrl: "",
  });

  useEffect(() => {
    fetchDocs();
    const interval = setInterval(fetchDocs, 5000);
    return () => clearInterval(interval);
  }, []);

  const fetchDocs = async () => {
    const res = await fetch("/api/admin/knowledge");
    if (res.ok) setDocs(await res.json());
  };

  const stats = useMemo(() => {
    const ready = docs.filter((doc) => doc.status === "ready").length;
    const processing = docs.filter((doc) => doc.status === "processing").length;
    const vectors = docs.reduce((sum, doc) => sum + Number(doc.chunkCount || 0), 0);
    return { ready, processing, vectors };
  }, [docs]);

  const filteredDocs = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return docs.filter((doc) => {
      const searchable = [
        doc.title,
        doc.category,
        doc.entityName,
        doc.sourceKind,
        doc.hierarchy,
        doc.fileName,
        doc.fileUrl,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesQuery = !normalizedQuery || searchable.includes(normalizedQuery);
      const matchesKind = kindFilter === "all" || doc.sourceKind === kindFilter;
      return matchesQuery && matchesKind;
    });
  }, [docs, kindFilter, query]);

  const isFormValid = formData.title.trim().length > 3 && formData.entityName.trim().length > 1;
  const isUrlFormValid = isFormValid && /^https?:\/\//i.test(formData.fileUrl.trim());

  const addCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed || categories.includes(trimmed)) return;
    setCategories([...categories, trimmed]);
    setFormData({ ...formData, category: trimmed });
    setNewCategoryName("");
    setShowAddCategory(false);
  };

  const deleteCategory = (event: React.MouseEvent, categoryToDelete: string) => {
    event.stopPropagation();
    if (defaultCategories.includes(categoryToDelete)) return;

    const updatedCategories = categories.filter((category) => category !== categoryToDelete);
    setCategories(updatedCategories);
    if (formData.category === categoryToDelete) {
      setFormData({ ...formData, category: "University" });
    }
  };

  const getResourceOrigin = (doc: KnowledgeSource) => {
    if (doc.sourceOrigin === "uploadthing" || doc.fileKey || /ufs\.sh|uploadthing/i.test(String(doc.fileUrl || ""))) {
      return {
        label: "Uploaded file",
        icon: UploadCloud,
        tone: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/30 dark:text-violet-300",
      };
    }

    return {
      label: "Official URL",
      icon: Globe2,
      tone: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300",
    };
  };

  const resetForm = () => {
    setFormData({
      title: "",
      category: "University",
      entityName: "",
      sourceKind: "university",
      hierarchy: "",
      fileUrl: "",
    });
  };

  const saveToMongo = async (fileUrl: string, fileName: string, fileKey = "", sourceOrigin = "official_url") => {
    setIsLoading(true);
    try {
      await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, fileUrl, fileName, fileKey, sourceOrigin }),
      });
      resetForm();
      setIsUploadOpen(false);
      fetchDocs();
    } finally {
      setIsLoading(false);
    }
  };

  const saveUrlToMongo = async () => {
    if (!isUrlFormValid) return;
    const url = formData.fileUrl.trim();
    await saveToMongo(url, url.split("/").pop() || formData.title, "", "official_url");
  };

  const handleDelete = (id: string, fileKey?: string, title?: string) => {
    setSourceToDelete({ id, fileKey, title });
  };

  const confirmSourceDelete = async () => {
    if (!sourceToDelete) return;
    const { id, fileKey } = sourceToDelete;
    const params = new URLSearchParams({ id });
    if (fileKey) params.set("fileKey", fileKey);
    const res = await fetch(`/api/admin/knowledge?${params.toString()}`, { method: "DELETE" });
    if (res.ok) {
      setSourceToDelete(null);
      fetchDocs();
    }
  };

  const renderSourceForm = (compact = false) => (
    <div className={compact ? "space-y-5" : "rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"}>
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-blue-600">Knowledge Source</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">Register source</h2>
        </div>
        <div className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/40">
          <Plus className="size-5" />
        </div>
      </div>

      <div className="space-y-4">
        <FieldLabel label="Document label" />
        <Input
          placeholder="e.g. NUST Admissions 2026"
          value={formData.title}
          onChange={(event) => setFormData({ ...formData, title: event.target.value })}
          className="h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950"
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <FieldLabel label="Category" />
            <button
              type="button"
              onClick={() => setShowAddCategory(!showAddCategory)}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              {showAddCategory ? "Cancel" : "Custom"}
            </button>
          </div>

          {showAddCategory ? (
            <div className="flex gap-2">
              <Input
                placeholder="Category name"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                className="h-10 rounded-xl bg-zinc-50 dark:bg-zinc-950"
              />
              <Button type="button" onClick={addCategory} className="h-10 rounded-xl">
                Add
              </Button>
            </div>
          ) : (
            <Select value={formData.category} onValueChange={(value) => setFormData({ ...formData, category: value })}>
              <SelectTrigger className="h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((category) => (
                  <div key={category} className="group relative flex items-center">
                    <SelectItem value={category}>{category}</SelectItem>
                    {!defaultCategories.includes(category) && (
                      <button
                        type="button"
                        onClick={(event) => deleteCategory(event, category)}
                        className="absolute right-2 rounded-md p-1 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:text-red-500"
                        aria-label={`Delete ${category}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <FieldLabel label="Source kind" />
            <Select value={formData.sourceKind} onValueChange={(value) => setFormData({ ...formData, sourceKind: value })}>
              <SelectTrigger className="h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sourceKindOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <FieldLabel label={formData.sourceKind === "job_market" ? "Market / domain" : "University / domain"} />
            <Input
              placeholder={formData.sourceKind === "job_market" ? "Pakistan Tech Market" : "e.g. QAU, NUST, FAST"}
              value={formData.entityName}
              onChange={(event) => setFormData({ ...formData, entityName: event.target.value })}
              className="h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950"
            />
          </div>
        </div>

        <div className="space-y-2">
          <FieldLabel label="Document hierarchy" />
          <Input
            placeholder="qau/departments/cs or nust/admissions/fee"
            value={formData.hierarchy}
            onChange={(event) => setFormData({ ...formData, hierarchy: event.target.value })}
            className="h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950"
          />
        </div>

        <div className="space-y-2">
          <FieldLabel label="Website / PDF URL" />
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <Input
              placeholder="https://university.edu.pk/prospectus.pdf"
              value={formData.fileUrl}
              onChange={(event) => setFormData({ ...formData, fileUrl: event.target.value })}
              className="h-11 min-w-0 rounded-xl bg-zinc-50 dark:bg-zinc-950"
            />
            <Button
              type="button"
              disabled={!isUrlFormValid || isLoading}
              onClick={saveUrlToMongo}
              className="h-11 rounded-xl px-4"
            >
              <Globe2 className="size-4" />
              Add URL
            </Button>
          </div>
        </div>

        <div className="pt-2">
          {!isFormValid ? (
            <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-3 text-center text-xs font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
              Add a title and university/domain to enable file upload.
            </div>
          ) : (
            <UploadButton
              endpoint="knowledgeUploader"
              onClientUploadComplete={(res) => {
                if (res) saveToMongo(res[0].ufsUrl || res[0].url, res[0].name, res[0].key, "uploadthing");
              }}
              appearance={{
                button:
                  "w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold uppercase tracking-[0.18em] shadow-lg shadow-blue-600/15",
                allowedContent: "text-[11px] text-zinc-400 mt-2",
              }}
            />
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Button variant="ghost" size="sm" onClick={() => router.push("/")} className="h-9 rounded-xl px-2 sm:px-3">
              <ArrowLeft className="size-4" />
              <span className="hidden text-xs font-semibold sm:inline">Back to chat</span>
            </Button>
            <div className="hidden h-6 w-px bg-zinc-200 dark:bg-zinc-800 sm:block" />
            <div className="flex min-w-0 items-center gap-2">
              <ShieldCheck className="size-4 shrink-0 text-blue-600" />
              <span className="truncate text-xs font-bold uppercase tracking-[0.2em] text-zinc-600 dark:text-zinc-300">
                Admin Console
              </span>
            </div>
          </div>
          <UserButton afterSignOutUrl="/" />
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section className="mb-6 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="min-w-0">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300">
              <HardDrive className="size-3.5" />
              Core Intelligence
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Knowledge Base</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              Manage official university, career, and job-market sources used by the counseling engine.
            </p>
          </div>

          <Button onClick={() => setIsUploadOpen(true)} className="h-11 rounded-xl lg:hidden">
            <Plus className="size-4" />
            Add New Source
          </Button>
        </section>

        <section className="mb-6 grid gap-3 sm:grid-cols-3">
          <StatCard icon={LibraryBig} label="Sources" value={docs.length.toLocaleString()} />
          <StatCard icon={CheckCircle2} label="Ready" value={stats.ready.toLocaleString()} />
          <StatCard icon={FileText} label="Vectors" value={stats.vectors.toLocaleString()} detail={stats.processing ? `${stats.processing} processing` : "Indexed chunks"} />
        </section>

        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              {renderSourceForm()}
            </div>
          </aside>

          <section className="min-w-0">
            <div className="mb-4 rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="grid gap-3 md:grid-cols-[1fr_220px_auto]">
                <div className="relative min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search by university, category, title, hierarchy, or URL"
                    className="h-11 rounded-xl bg-zinc-50 pl-10 dark:bg-zinc-950"
                  />
                </div>
                <Select value={kindFilter} onValueChange={setKindFilter}>
                  <SelectTrigger className="h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                    <Filter className="mr-2 size-4 text-zinc-400" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All source kinds</SelectItem>
                    {sourceKindOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setKindFilter("all");
                  }}
                  className="h-11 rounded-xl"
                >
                  Clear
                </Button>
              </div>
            </div>

            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.16em] text-zinc-500">
                <BookOpen className="size-4" />
                Stored Assets
              </h2>
              <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                {filteredDocs.length} shown
              </span>
            </div>

            <div className="space-y-3">
              {filteredDocs.map((doc) => (
                <SourceCard key={doc._id} doc={doc} getResourceOrigin={getResourceOrigin} onDelete={handleDelete} />
              ))}

              {filteredDocs.length === 0 && (
                <div className="rounded-2xl border border-dashed border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
                  <Search className="mx-auto mb-3 size-8 text-zinc-300" />
                  <p className="font-semibold">No matching sources found.</p>
                  <p className="mt-1 text-sm text-zinc-500">Try a university name, category, hierarchy, or source kind.</p>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {isUploadOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-zinc-950/60 p-3 backdrop-blur-sm sm:items-center sm:justify-center">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl dark:bg-zinc-900 sm:max-w-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Add New Source</p>
                <h2 className="text-xl font-bold tracking-tight">Upload or link a document</h2>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setIsUploadOpen(false)} className="rounded-xl">
                <X className="size-5" />
              </Button>
            </div>
            {renderSourceForm(true)}
          </div>
        </div>
      )}

      <DeleteModal
        isOpen={!!sourceToDelete}
        onOpenChange={(open) => {
          if (!open) setSourceToDelete(null);
        }}
        onConfirm={confirmSourceDelete}
        title="Delete Source?"
        description={`This will permanently remove ${sourceToDelete?.title ? `"${sourceToDelete.title}"` : "this knowledge source"} and its vectors from the knowledge base. This action cannot be undone.`}
      />
    </div>
  );
}

function FieldLabel({ label }: { label: string }) {
  return <label className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500">{label}</label>;
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
          {detail && <p className="mt-1 text-xs text-zinc-500">{detail}</p>}
        </div>
        <div className="flex size-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          <Icon className="size-5" />
        </div>
      </div>
    </div>
  );
}

function SourceCard({
  doc,
  getResourceOrigin,
  onDelete,
}: {
  doc: KnowledgeSource;
  getResourceOrigin: (doc: KnowledgeSource) => { label: string; icon: React.ElementType; tone: string };
  onDelete: (id: string, fileKey?: string, title?: string) => void;
}) {
  const origin = getResourceOrigin(doc);
  const OriginIcon = origin.icon;
  const SourceIcon = doc.sourceKind === "job_market" || doc.category === "Career Path" ? Briefcase : GraduationCap;
  const title = doc.title || "Untitled source";

  return (
    <article className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-blue-200 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-blue-900/70">
      <div className="flex gap-3 sm:gap-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-300">
          <SourceIcon className="size-5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="line-clamp-2 text-sm font-bold leading-5 tracking-tight sm:text-base">{title}</h3>
              {doc.fileUrl && (
                <p className="mt-1 truncate text-xs text-zinc-500">{doc.fileUrl}</p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {doc.fileUrl && (
                <a
                  href={doc.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex size-9 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/30"
                  title={origin.label}
                >
                  <ExternalLink className="size-4" />
                </a>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onDelete(doc._id, doc.fileKey, title)}
                className="size-9 rounded-xl text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Badge icon={University}>{doc.entityName || "General"}</Badge>
            <Badge>{doc.category || "Uncategorized"}</Badge>
            {doc.sourceKind && <Badge>{doc.sourceKind}</Badge>}
            {doc.hierarchy && <Badge>{doc.hierarchy}</Badge>}
            <Badge className={origin.tone} icon={OriginIcon}>
              {origin.label}
            </Badge>
            {doc.status === "processing" ? (
              <Badge className="border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300" icon={Clock}>
                Processing
              </Badge>
            ) : (
              <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300" icon={CheckCircle2}>
                {Number(doc.chunkCount || 0).toLocaleString()} vectors
              </Badge>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function Badge({
  children,
  className = "",
  icon: Icon,
}: {
  children: React.ReactNode;
  className?: string;
  icon?: React.ElementType;
}) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 ${className}`}
    >
      {Icon && <Icon className="size-3 shrink-0" />}
      <span className="truncate">{children}</span>
    </span>
  );
}
