"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Check, Save, Trash2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type StudentProfilePanelProps = {
  isOpen: boolean;
  onClose: () => void;
  profile: any;
  onSave: (profile: any) => Promise<void>;
  onClear: () => Promise<void>;
  isSaving: boolean;
};

const listToText = (value: unknown) => Array.isArray(value) ? value.join(", ") : "";
const textToList = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);

export function StudentProfilePanel({ isOpen, onClose, profile, onSave, onClear, isSaving }: StudentProfilePanelProps) {
  const [draft, setDraft] = useState<any>(profile);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);

  useEffect(() => {
    setDraft(profile);
    setIsConfirmingClear(false);
  }, [profile, isOpen]);

  if (!isOpen || !draft) return null;

  const update = (path: string[], value: any) => {
    setDraft((current: any) => {
      const next = structuredClone(current);
      let target = next;
      path.slice(0, -1).forEach(key => {
        target[key] = target[key] || {};
        target = target[key];
      });
      target[path[path.length - 1]] = value;
      return next;
    });
  };

  const save = async () => {
    await onSave(draft);
    onClose();
  };

  const clear = async () => {
    if (!isConfirmingClear) {
      setIsConfirmingClear(true);
      return;
    }

    await onClear();
    setIsConfirmingClear(false);
  };

  const missing = draft.completeness?.missingFields || [];
  const score = draft.completeness?.score || 0;

  return (
    <div className="fixed inset-0 z-[80] bg-black/30 backdrop-blur-sm" onClick={onClose}>
      <aside
        className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto bg-white shadow-2xl dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 p-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-blue-600 text-white">
                <UserRound className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-black uppercase tracking-tight text-zinc-950 dark:text-white">Student Profile</h2>
                <p className="text-xs text-zinc-500">Review and correct what Steps Ahead knows about you.</p>
              </div>
            </div>
            <Button type="button" variant="ghost" size="icon" className="rounded-xl" onClick={onClose}>
              <X className="size-5" />
            </Button>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-zinc-500">
              <span>Profile completeness</span>
              <span>{score}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-full rounded-full bg-blue-600" style={{ width: `${score}%` }} />
            </div>
          </div>
        </div>

        <div className="space-y-6 p-4 lg:p-6">
          {missing.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
              <p className="text-xs font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">Still needed before strong recommendations</p>
              <p className="mt-2 text-sm leading-6 text-amber-900 dark:text-amber-100">{missing.join(", ")}</p>
            </section>
          )}

          <Section title="Academic Alignment">
            <Field label="Academic background">
              <input value={draft.academics?.background || ""} onChange={(e) => update(["academics", "background"], e.target.value)} className="profile-input" placeholder="ICS, pre-engineering, A-Levels..." />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Matric / O-Level %">
                <input type="number" value={draft.academics?.matricPercentage ?? ""} onChange={(e) => update(["academics", "matricPercentage"], e.target.value ? Number(e.target.value) : null)} className="profile-input" />
              </Field>
              <Field label="FSc / A-Level %">
                <input type="number" value={draft.academics?.fscPercentage ?? ""} onChange={(e) => update(["academics", "fscPercentage"], e.target.value ? Number(e.target.value) : null)} className="profile-input" />
              </Field>
            </div>
          </Section>

          <Section title="Internal Discovery">
            <Field label="Favorite subjects">
              <input value={listToText(draft.discovery?.favoriteSubjects)} onChange={(e) => update(["discovery", "favoriteSubjects"], textToList(e.target.value))} className="profile-input" placeholder="Math, programming, physics" />
            </Field>
            <Field label="Interest areas">
              <input value={listToText(draft.discovery?.interestAreas)} onChange={(e) => update(["discovery", "interestAreas"], textToList(e.target.value))} className="profile-input" placeholder="AI, robotics, design, business" />
            </Field>
            <Field label="Strengths">
              <input value={listToText(draft.discovery?.strengths)} onChange={(e) => update(["discovery", "strengths"], textToList(e.target.value))} className="profile-input" placeholder="Problem solving, creativity, communication" />
            </Field>
            <Field label="Practical vs theoretical">
              <select value={draft.discovery?.practicalPreference || "unknown"} onChange={(e) => update(["discovery", "practicalPreference"], e.target.value)} className="profile-input">
                <option value="unknown">Unknown</option>
                <option value="practical">Practical</option>
                <option value="theoretical">Theoretical</option>
                <option value="both">Both</option>
              </select>
            </Field>
          </Section>

          <Section title="Constraints">
            <Field label="Preferred cities">
              <input value={listToText(draft.constraints?.cities)} onChange={(e) => update(["constraints", "cities"], textToList(e.target.value))} className="profile-input" placeholder="Lahore, Islamabad" />
            </Field>
            <Field label="Maximum budget per semester">
              <input type="number" value={draft.constraints?.maxBudgetPerSemester ?? ""} onChange={(e) => update(["constraints", "maxBudgetPerSemester"], e.target.value ? Number(e.target.value) : null)} className="profile-input" placeholder="150000" />
            </Field>
            <Field label="Hostel flexibility">
              <select value={String(draft.constraints?.hostelAllowed ?? "unknown")} onChange={(e) => update(["constraints", "hostelAllowed"], e.target.value === "unknown" ? null : e.target.value === "true")} className="profile-input">
                <option value="unknown">Unknown</option>
                <option value="true">Hostel allowed</option>
                <option value="false">No hostel</option>
              </select>
            </Field>
          </Section>

          <Section title="Market Reality Preference">
            <Field label="Remote/global work interest">
              <select value={String(draft.marketPreference?.remoteWorkInterest ?? "unknown")} onChange={(e) => update(["marketPreference", "remoteWorkInterest"], e.target.value === "unknown" ? null : e.target.value === "true")} className="profile-input">
                <option value="unknown">Unknown</option>
                <option value="true">Interested</option>
                <option value="false">Not a priority</option>
              </select>
            </Field>
            <Field label="Salary priority">
              <select value={draft.marketPreference?.salaryPriority || "unknown"} onChange={(e) => update(["marketPreference", "salaryPriority"], e.target.value)} className="profile-input">
                <option value="unknown">Unknown</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </Field>
          </Section>

          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              disabled={isSaving}
              className="justify-center rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/30 dark:hover:text-red-300"
              onClick={clear}
            >
              <Trash2 className="mr-2 size-4" />
              {isConfirmingClear ? "Click again to clear" : "Clear Profile"}
            </Button>

            <div className="flex items-center justify-end gap-3">
              <Button type="button" variant="ghost" className="rounded-xl" onClick={onClose}>Cancel</Button>
              <Button type="button" disabled={isSaving} className="rounded-xl bg-blue-600 hover:bg-blue-700" onClick={save}>
                {isSaving ? <Check className="mr-2 size-4" /> : <Save className="mr-2 size-4" />}
                {isSaving ? "Saving" : "Save Profile"}
              </Button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-black uppercase tracking-widest text-zinc-500">{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-bold text-zinc-500">{label}</span>
      {children}
    </label>
  );
}
