"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { House, Loader2, LogOut, Phone, Save, ShieldCheck, Siren } from "lucide-react";
import { toast } from "sonner";
import { setSafetyStatus, updateProfile } from "@/app/citizen/actions";
import { signOut } from "@/app/auth/actions";
import { forgetMissionNotices } from "@/lib/utilities/mission-notices";
import { MySosList } from "@/components/sos/my-sos-list";
import { PhoneSetupCard } from "@/components/native/phone-setup-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/i18n/i18n-provider";
import { EMERGENCY_CONTACTS } from "@/lib/demo/scenario";
import { homeForRole } from "@/lib/auth/roles";
import { formatPhone } from "@/lib/utilities/format";
import { cn } from "@/lib/utils";
import { profileSchema, type ProfileInput } from "@/lib/validation/schemas";
import type { Profile, SafetyStatus } from "@/types/domain";

const STATUSES: { key: SafetyStatus; label: "safe" | "evacuated" | "needHelp"; icon: typeof ShieldCheck; on: string }[] = [
  { key: "safe", label: "safe", icon: ShieldCheck, on: "border-safe-strong bg-safe-strong text-white" },
  { key: "evacuated", label: "evacuated", icon: House, on: "border-info-ink bg-info-ink text-white" },
  { key: "need_help", label: "needHelp", icon: Siren, on: "border-danger bg-danger text-white" },
];

const TIPS = ["t1", "t2", "t3", "t4", "t5", "t6"] as const;

export function ProfileView({ profile, email }: { profile: Profile | null; email: string | null }) {
  const [status, setStatus] = useState<SafetyStatus>(profile?.safety_status ?? "unknown");
  const [pending, startTransition] = useTransition();
  const { t, tv, timeAgo, locale } = useI18n();

  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: profile?.full_name ?? "",
      district: profile?.district ?? "",
      municipality: profile?.municipality ?? "",
      ward: profile?.ward ?? undefined,
      emergencyContact: profile?.emergency_contact?.replace(/^\+977/, "") ?? "",
    },
  });
  const errors = form.formState.errors;

  function chooseStatus(next: SafetyStatus) {
    const prev = status;
    setStatus(next);
    startTransition(async () => {
      const res = await setSafetyStatus(next);
      if (res.ok) toast.success(t("account.profile.statusSet", { status: t(`common.safety.${next}`) }));
      else {
        setStatus(prev);
        toast.error(tv(res.error) ?? res.error);
      }
    });
  }

  const onSubmit = form.handleSubmit(async (values) => {
    const res = await updateProfile(values);
    if (res.ok) toast.success(locale === "en" ? res.message : t("account.profile.saved"));
    else toast.error(tv(res.error) ?? res.error);
  });

  return (
    <div className="grid gap-5">
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
          {(profile?.full_name ?? "U").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{profile?.full_name ?? t("account.profile.yours")}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {formatPhone(profile?.phone) !== "—" ? formatPhone(profile?.phone) : email} · {t(`account.profile.role.${profile?.role ?? "citizen"}`)}
          </p>
        </div>
      </div>

      {profile && profile.role !== "citizen" && (
        <Button asChild variant="outline"><Link href={homeForRole(profile.role)}>{t("account.profile.workspace", { role: t(`account.profile.role.${profile.role}`) })}</Link></Button>
      )}

      <section aria-labelledby="safety-title" className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h2 id="safety-title" className="text-sm font-semibold">{t("account.profile.safetyTitle")}</h2>
          {profile?.safety_updated_at && <span className="text-xs text-muted-foreground">{t("account.profile.updated", { ago: timeAgo(profile.safety_updated_at) })}</span>}
        </div>
        <div className="grid gap-2" role="radiogroup" aria-label={t("account.profile.safetyTitle")}>
          {STATUSES.map((s) => (
            <button
              key={s.key}
              type="button"
              role="radio"
              aria-checked={status === s.key}
              disabled={pending}
              onClick={() => chooseStatus(s.key)}
              className={cn(
                "flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 bg-card px-4 text-left transition",
                status === s.key ? s.on : "hover:bg-accent",
              )}
            >
              <s.icon className="size-6 shrink-0" aria-hidden />
              <span>
                <span className="block text-base font-extrabold tracking-wide">{t(`account.profile.${s.label}`)}</span>
                <span className={cn("block text-xs", status === s.key ? "text-white" : "text-muted-foreground")}>{t(`account.profile.${s.label}Desc`)}</span>
              </span>
            </button>
          ))}
        </div>
        {status === "need_help" && (
          <Button asChild variant="destructive" size="lg"><Link href="/citizen/sos"><Siren /> {t("account.profile.sendSos")}</Link></Button>
        )}
      </section>

      <MySosList />

      <form onSubmit={onSubmit} className="grid gap-3 rounded-2xl border bg-card p-4" noValidate>
        <h2 className="text-sm font-semibold">{t("account.profile.details")}</h2>
        <div className="grid gap-1.5">
          <Label htmlFor="p-name">{t("account.profile.fullName")}</Label>
          <Input id="p-name" autoComplete="name" aria-invalid={Boolean(errors.fullName)} {...form.register("fullName")} />
          {errors.fullName && <p className="text-xs text-danger-ink">{tv(errors.fullName.message)}</p>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="p-district">{t("account.profile.district")}</Label>
            <Input id="p-district" {...form.register("district")} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-ward">{t("account.profile.ward")}</Label>
            <Input id="p-ward" type="number" inputMode="numeric" min={1} max={40} {...form.register("ward", { setValueAs: (v) => (v === "" || v === null ? undefined : Number(v)) })} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-muni">{t("account.profile.municipality")}</Label>
          <Input id="p-muni" {...form.register("municipality")} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-contact">{t("account.profile.contact")}</Label>
          <Input id="p-contact" type="tel" inputMode="tel" placeholder="98XXXXXXXX" aria-invalid={Boolean(errors.emergencyContact)} {...form.register("emergencyContact")} />
          {errors.emergencyContact && <p className="text-xs text-danger-ink">{tv(errors.emergencyContact.message)}</p>}
        </div>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="animate-spin" /> : <Save />} {t("account.profile.save")}
        </Button>
      </form>

      <PhoneSetupCard />

      <section className="grid gap-2 rounded-2xl border bg-card p-4">
        <h2 className="text-sm font-semibold">{t("account.profile.numbers")}</h2>
        <div className="grid grid-cols-3 gap-2">
          {EMERGENCY_CONTACTS.map((c) => (
            <Button key={c.number} asChild variant="outline" className="h-auto flex-col py-2">
              <a href={`tel:${c.number}`}>
                <span className="flex items-center gap-1 font-bold"><Phone className="size-3.5" aria-hidden />{c.number}</span>
                <span className="text-[11px] font-normal text-muted-foreground">{t(`common.contacts.${c.number as "100" | "101" | "102"}`)}</span>
              </a>
            </Button>
          ))}
        </div>
        <h3 className="mt-2 text-sm font-semibold">{t("account.profile.safety")}</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-foreground/85">
          {TIPS.map((k) => <li key={k}>{t(`sos.tips.${k}`)}</li>)}
        </ul>
      </section>

      <form
        action={async () => {
          await forgetMissionNotices();
          await signOut();
        }}
      >
        <Button type="submit" variant="ghost" className="w-full"><LogOut /> {t("account.profile.signOut")}</Button>
      </form>
    </div>
  );
}
