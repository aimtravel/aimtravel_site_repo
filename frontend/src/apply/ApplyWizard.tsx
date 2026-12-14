import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Controller, FormProvider, useForm, useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useErrorMessage } from "@/i18n/errors";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  api,
  ApiError,
  ApiValidationError,
  type ApplyConfig,
  type ContractResult,
} from "../api/api";
import { apiFieldToFormField, toApiPayload } from "../api/payload";
import { applicationSchema, step2Schema, STEP_FIELDS, type ApplicationInput, type ApplyLanguage } from "../helpers/applySchema";
import { useDebouncedCallback } from "../hooks/hooks";

import { ContractIssued } from "./ContractIssued";

import { Turnstile } from "./Turnstile";


const DRAFT_KEY = "aim.apply.draftId";
const TIMEOUT_SAVE_DRAFT = 1200;

const STEP_KEYS = ["personal", "program", "contract"] as const;

export function ApplyWizard({ config, language }: { config: ApplyConfig; language: ApplyLanguage }) {
  const { t } = useTranslation("apply");
  const genericError = useErrorMessage("apply");
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<ContractResult | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");

  /* Един ключ за целия живот на формата: retry след таймаут връща същия
     договор вместо да издава втори. Нов ключ има само нова форма. */
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);
  const draftId = useRef<string | null>(localStorage.getItem(DRAFT_KEY));

  const form = useForm<ApplicationInput>({
    resolver: zodResolver(applicationSchema(language)),
    mode: "onTouched", // не крещим, докато полето още се попълва
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      firstName: "",
      middleName: "",
      lastName: "",
      phone: "+359",

      egn: "",
      idCardNumber: "",

      programOption: "full_arranged",
      saveExchange: true,
      feeAdjustmentEur: "",
      season: config.season,

      acceptsTerms: false as never,
      declaresTruth: false as never,
      acceptsGdpr: false as never,
    },
  });

  const { clearErrors } = form;
  useEffect(() => {
    clearErrors();
    setSubmitError(null);
  }, [clearErrors, language]);

  /* Автозапис на чернова — 1.2 s след последната промяна, не при всяка клавиша. */
  const saveDraft = useDebouncedCallback((values: Partial<ApplicationInput>) => {
    api
      .saveDraft(draftId.current, values as Record<string, unknown>)
      .then(({ draft_id }) => {
        draftId.current = draft_id;
        localStorage.setItem(DRAFT_KEY, draft_id);
        setSavedAt(new Date());
      })
      // Черновата е удобство, не задължение: ако не се запише, потребителят
      // не бива да вижда грешка по средата на попълването.
      .catch(() => void 0);
  }, TIMEOUT_SAVE_DRAFT);

  useEffect(() => {
    const sub = form.watch((values) => saveDraft(values as Partial<ApplicationInput>));
    return () => sub.unsubscribe();
  }, [form, saveDraft]);

  const next = async () => {
    const ok = await form.trigger(STEP_FIELDS[step] as never, { shouldFocus: true });
    if (ok) {
      setStep((s) => Math.min(2, s + 1));
      window.scrollTo({ top: 180, behavior: "smooth" });
    }
  };
  const back = () => setStep((s) => Math.max(0, s - 1));

  const onSubmit = form.handleSubmit(
    async (values) => {
      setSubmitError(null);
      try {
        const raw = await api.submit(toApiPayload(values, turnstileToken, language), idempotencyKey);
        localStorage.removeItem(DRAFT_KEY);
        setResult({
          applicationId: (raw as never as Record<string, string>).application_id,
          contractNumber: (raw as never as Record<string, string>).contract_number,
          contractPdfUrl: (raw as never as Record<string, string>).contract_pdf_url,
          emailSentTo: (raw as never as Record<string, string>).email_sent_to,
          emailSent: (raw as unknown as {email_sent: boolean}).email_sent,
          annexPdfUrl: (raw as unknown as {annex_pdf_url: string}).annex_pdf_url,
        });
      } catch (error) {
        if (error instanceof ApiValidationError) {
          /* Бекендът валидира повторно и може да види неща, които фронтендът
             не може — застоял сезон, изтекъл Turnstile токен. Връщаме грешките
             върху конкретните полета и подкарваме потребителя към стъпката им. */
          let firstStep: number | null = null;
          for (const [apiField, messages] of Object.entries(error.fieldErrors)) {
            const field = apiFieldToFormField(apiField);
            if (!field) continue;
            form.setError(field, { message: messages[0] });
            const stepIndex = STEP_FIELDS.findIndex((fields) => fields.includes(field));
            if (stepIndex >= 0 && (firstStep === null || stepIndex < firstStep))
              firstStep = stepIndex;
          }
          if (firstStep !== null) setStep(firstStep);
          setSubmitError(genericError(error.detail, "errors.fixFieldsBelow"));
        } else if (error instanceof ApiError && error.status === 429) {
          setSubmitError(t("errors.tooManyRequests"));
        } else {
          setSubmitError(t("errors.submitFailed"));
        }
        // Токенът е за еднократна употреба — при повторен опит трябва нов.
        setTurnstileToken("");
      }
    },
    (invalid) => {
      /* onInvalid: without this, RHF silently discards the async callback when
         zod validation fails and clicking "Изпрати" looks like a dead button.
         Jump to the step of the first invalid field so the red border is on
         screen, and surface a message next to the button. */
      const firstBad = Object.keys(invalid)[0] as keyof ApplicationInput | undefined;
      if (firstBad) {
        const stepIndex = STEP_FIELDS.findIndex((fields) => fields.includes(firstBad));
        if (stepIndex >= 0) setStep(stepIndex);
      }
      setSubmitError(genericError("errors.fixFieldsBelow"));
    },
  );

  if (result) return <ContractIssued result={result} values={form.getValues()} />;

  return (
    <FormProvider {...form}>
      <Card className="relative overflow-visible rounded-[18px] shadow-lg">
        {/* Loading overlay while the browser waits for the server to render the
            contract and send the email. The submit path can take a few seconds
            in prod (LibreOffice + SMTP), so a spinner + wait message is the
            difference between "did it work?" and confidence. */}
        {form.formState.isSubmitting && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-[18px] bg-white/85 backdrop-blur-sm"
          >
            <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
            <p className="max-w-[380px] px-4 text-center text-sm font-semibold text-navy-800">
              {t("nav.submittingLong")}
            </p>
          </div>
        )}

        <Stepper step={step} onJump={(i) => i < step && setStep(i)} />

        <header className="flex flex-wrap items-baseline gap-3 px-7 pt-5">
          <h2 className="font-display text-[22px] uppercase text-navy-700">
            {t(`steps.${STEP_KEYS[step]}.title`)}
          </h2>
          <span className="font-mono text-xs tracking-wider text-muted-foreground">
            {t("stepIndicator", { current: step + 1, total: 3 })}
          </span>
        </header>

        <form onSubmit={onSubmit} noValidate className="px-7 pb-2 pt-4">
          {step === 0 && <PersonalStep />}
          {step === 1 && <ProgramStep />}
          {step === 2 && <ContractStep onEdit={setStep} />}

          {step === 2 && config.turnstileSiteKey && (
            <div className="mt-4">
              <Turnstile
                siteKey={config.turnstileSiteKey}
                language={language}
                onToken={setTurnstileToken}
                onError={() => setSubmitError(t("errors.antibot.failed"))}
              />
            </div>
          )}

          {submitError && (
            <p role="alert" className="mt-4 text-sm font-semibold text-destructive">
              {submitError}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4">
            {step > 0 && (
              <Button type="button" variant="outline" onClick={back}>
                {t("nav.back")}
              </Button>
            )}
            <div className="ml-auto flex items-center gap-4">
              {savedAt && (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Check className="h-3.5 w-3.5" /> {t("nav.draftSaved")}
                </span>
              )}
              {step < 2 ? (
                <Button key="continue" type="button" onClick={(event) => { event.preventDefault(); void next(); }}>
                  {t("nav.next")}
                </Button>
              ) : (
                <Button
                  key="submit"
                  type="submit"
                  disabled={
                    form.formState.isSubmitting ||
                    (config.turnstileSiteKey ? !turnstileToken : false)
                  }
                >
                  {form.formState.isSubmitting ? t("nav.submitting") : t("nav.submit")}
                </Button>
              )}
            </div>
          </div>
        </form>
      </Card>
    </FormProvider>
  );
}

/* ------------------------------------------------------------------ */
function Stepper({ step, onJump }: { step: number; onJump: (i: number) => void }) {
  const { t } = useTranslation("apply");
  return (
    <ol className="flex items-start px-7 pb-1 pt-6">
      {STEP_KEYS.map((key, i) => {
        const done = i < step,
          current = i === step;
        return (
          <li
            key={key}
            className={cn("flex min-w-0 flex-col gap-2", i < 2 ? "flex-1" : "flex-none")}
          >
            <div className="flex h-[34px] items-center">
              <button
                type="button"
                onClick={() => onJump(i)}
                disabled={!done}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "grid h-[34px] w-[34px] flex-none place-items-center rounded-full border-2 font-mono text-[13px] font-bold transition",
                  done || current
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground",
                  current && "ring-4 ring-primary/15",
                  done && "cursor-pointer",
                )}
              >
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </button>
              {i < 2 && <span className={cn("h-0.5 flex-1", done ? "bg-primary" : "bg-border")} />}
            </div>
            <div className="pr-3">
              <div
                className={cn(
                  "font-display text-[12.5px] font-bold uppercase tracking-wide",
                  done || current ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {t(`steps.${key}.label`)}
              </div>
              <div className="text-[11.5px] text-muted-foreground">{t(`steps.${key}.sub`)}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
function TextField({
  name,
  label,
  hint,
  placeholder,
  latin,
  inputMode,
  type = "text",
  className,
  optional,
}: {
  name: keyof ApplicationInput;
  label: string;
  hint?: string;
  placeholder?: string;
  latin?: boolean;
  inputMode?: "text" | "numeric" | "tel" | "email";
  type?: string;
  className?: string;
  optional?: boolean;
}) {
  const genericError = useErrorMessage("apply");
  const {
    register,
    formState: { errors },
  } = useFormContext<ApplicationInput>();
  const { t } = useTranslation("apply");
  const error = errors[name]?.message as string | undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={name} className="text-[13px] font-bold">
        {label} {optional ? <span className="font-normal text-muted-foreground">({t("optional")})</span> : <span className="text-primary">*</span>}
      </Label>
      <Input
        id={name}
        type={type}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={error ? `${name}-error` : hint ? `${name}-hint` : undefined}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          latin && "font-mono uppercase tracking-wide",
          error && "border-destructive focus-visible:ring-destructive/30",
        )}
        {...register(name)}
      />
      {error ? (
        <p id={`${name}-error`} role="alert" className="text-xs font-semibold text-destructive">
          {genericError(error)}
        </p>
      ) : (
        hint && (
          <p id={`${name}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function PhoneField({ className }: { className?: string }) {
  const { t } = useTranslation("apply");
  const genericError = useErrorMessage("apply");
  const {
    control,
    formState: { errors },
  } = useFormContext<ApplicationInput>();
  const error = errors.phone?.message as string | undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor="phone" className="text-[13px] font-bold">
        {t("fields.phone")} <span className="text-primary">*</span>
      </Label>
      <Controller
        control={control}
        name="phone"
        render={({ field }) => {
          const digits = (field.value || "")
            .replace(/^\+359/, "")
            .replace(/\D/g, "")
            .slice(0, 9);
          return (
            <div
              className={cn(
                "flex h-9 w-full items-stretch overflow-hidden rounded-md border border-input bg-transparent text-sm shadow-sm transition-colors",
                "focus-within:outline-none focus-within:ring-1 focus-within:ring-ring",
                error && "border-destructive focus-within:ring-destructive/30",
              )}
            >
              {/* „+359" не може да се трие, това не е input, а фиксиран етикет */}
              <span
                aria-hidden
                className="grid select-none place-items-center border-r border-input bg-muted px-3 font-mono text-muted-foreground"
              >
                +359
              </span>
              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                maxLength={9}
                placeholder="883 123 456"
                autoComplete="on"
                spellCheck={false}
                aria-invalid={!!error}
                aria-describedby={error ? "phone-error" : undefined}
                className="min-w-0 flex-1 bg-transparent px-3 font-mono outline-none placeholder:text-muted-foreground/60"
                value={digits}
                onBlur={field.onBlur}
                onChange={(e) => {
                  const next = e.target.value.replace(/\D/g, "").slice(0, 9);
                  field.onChange(`+359${next}`);
                }}
              />
            </div>
          );
        }}
      />
      {error && (
        <p id="phone-error" role="alert" className="text-xs font-semibold text-destructive">
          {genericError(error)}
        </p>
      )}
    </div>
  );
}

function PersonalStep() {
  const { t } = useTranslation("apply");
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
    <p className="md:col-span-12 text-sm">{t("personalHint")}</p>
    <TextField name="email" label={t("fields.email")} type="email" inputMode="email" hint={t("fields.emailHint")} className="md:col-span-12" />
    <TextField name="firstName" label={t("fields.firstName")} className="md:col-span-4" />
    <TextField name="middleName" label={t("fields.middleName")} optional className="md:col-span-4" />
    <TextField name="lastName" label={t("fields.lastName")} className="md:col-span-4" />
    <PhoneField className="md:col-span-12" />
    <TextField name="egn" label={t("fields.egn")} optional inputMode="numeric" placeholder={t("fields.egnPlaceholder")} hint={t("fields.egnHint")} className="md:col-span-6" />
    <TextField name="idCardNumber" label={t("fields.idCard")} inputMode="text" className="md:col-span-6" />
  </div>;
}

const SELF_ARRANGED_PRICE = 1549;
const PREMIUM_FULL_ARRANGED_PRICE = 1799;

function PriceSummary() {
  const { t } = useTranslation("apply");
  const { watch } = useFormContext<ApplicationInput>();
  const option = watch("programOption"), protection = watch("saveExchange"), value = watch("feeAdjustmentEur");
  const parsed = step2Schema.shape.feeAdjustmentEur.safeParse(value);
  const adjustment = parsed.success ? Number(parsed.data || 0) : 0;
  const price = (option === "full_arranged" ? PREMIUM_FULL_ARRANGED_PRICE : SELF_ARRANGED_PRICE) - adjustment;
  return <div aria-live="polite" className="border-t pt-4 text-sm">
    <p>{t("program.price")}: <strong>{t("program.euro", { amount: price })}</strong></p>
    {adjustment > 0 && <p>{t("program.adjustment")}: −{t("program.euro", { amount: adjustment })}</p>}
    {protection && <p>Save Exchange: {t("program.euro", { amount: 249 })} {t("program.additional")}</p>}
    <p className="mt-2">{t("program.firstPayment")}: <strong>{t("program.euro", { amount: protection ? 481 : 232 })}</strong></p>
    <p className="text-muted-foreground">{t("program.depositAndSevis")}{protection && <> + {t("program.euro", { amount: 249 })} Save Exchange</>}.</p>
    <p>{t("program.depositDeadline")}</p>
  </div>;
}

function ProgramStep() {
  const { t } = useTranslation("apply");
  const { watch, register } = useFormContext<ApplicationInput>();
  const protection = watch("saveExchange");
  return <div className="grid gap-5">
    <fieldset className="grid gap-3"><legend className="mb-3 font-bold">{t("program.choose")}</legend>
      <label className="flex gap-3 rounded-lg border p-4"><input type="radio" value="full_arranged" {...register("programOption")} /><span><b>Premium Full Arranged · {t("program.euro", { amount: PREMIUM_FULL_ARRANGED_PRICE })}{protection && " + Save Exchange"}</b><br />{t("program.fullDesc")}</span></label>
      <label className="flex gap-3 rounded-lg border p-4"><input type="radio" value="self_arranged" {...register("programOption")} /><span><b>Self Arranged · {t("program.euro", { amount: SELF_ARRANGED_PRICE })}{protection && " + Save Exchange"}</b><br />{t("program.selfDesc")}</span></label>
    </fieldset>
    <section className="rounded-lg border bg-white p-4" aria-labelledby="save-exchange-title">
      <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" {...register("saveExchange")} className="mt-1 h-5 w-5 shrink-0 accent-[#12364c]" /><span><b id="save-exchange-title" className="text-navy-800">{t("program.saveTitle")}</b><span className="ml-1 text-sm text-muted-foreground">+{t("program.euro", { amount: 249 })}</span><span className="mt-2 block text-sm leading-relaxed text-muted-foreground">{t("program.saveDescription")}</span></span></label>
    </section>
    {protection && <p className="text-sm">{t("program.saveDeadline")}</p>}
    <TextField name="feeAdjustmentEur" label={t("program.adjustment")} optional inputMode="numeric" placeholder="0" hint={t("program.adjustmentHint")} />
    <PriceSummary />
  </div>;
}

function ContractStep({ onEdit }: { onEdit: (step: number) => void }) {
  const { t, i18n } = useTranslation("apply");
  const genericError = useErrorMessage("apply");
  const {
    watch,
    register,
    formState: { errors },
  } = useFormContext<ApplicationInput>();
  const v = watch();

  const Row = ({ label, value, mono }: { label: string; value?: string; mono?: boolean }) => (
    <>
      <dt className="border-t px-4 py-2 text-[13px] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "m-0 border-t px-4 py-2 text-[13.5px] font-semibold break-words",
          mono && "font-mono",
        )}
      >
        {value || "—"}
      </dd>
    </>
  );

  const Consent = ({
    name,
    children,
  }: {
    name: "acceptsTerms" | "declaresTruth" | "acceptsGdpr";
    children: ReactNode;
  }) => {
    const err = errors[name]?.message as string | undefined;
    return (
      <div className="flex flex-col gap-1.5">
        <label
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-xl border-[1.5px] p-4 text-[13.5px] text-muted-foreground",
            err ? "border-destructive" : "border-border",
          )}
        >
          <input
            type="checkbox"
            {...register(name)}
            className="mt-0.5 h-[19px] w-[19px] accent-[#A31D1A]"
          />
          <span>{children}</span>
        </label>
        {err && (
          <p role="alert" className="pl-4 text-xs font-semibold text-destructive">
            {genericError(err)}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="overflow-hidden rounded-xl border">
        <h4 className="flex bg-muted px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {t("review.personal")}
          <button
            type="button"
            onClick={() => onEdit(0)}
            className="ml-auto text-xs font-bold normal-case text-primary"
          >
            {t("review.edit")}
          </button>
        </h4>
        <dl className="m-0 grid grid-cols-[1fr_1.3fr]">
          <Row
            label={t("fields.threeNames")}
            value={[v.firstName, v.middleName, v.lastName].filter(Boolean).join(" ")}
            mono
          />
          <Row label={t("fields.email")} value={v.email} />
          <Row label={t("fields.phone")} value={v.phone} mono />
          {/* Маскираме — на екрана няма причина да стоят пълните идентификатори */}
          <Row label={t("fields.egn")} value={v.egn && `${v.egn.slice(0, 6)}••••`} mono />
          <Row
            label={t("fields.idCard")}
            value={v.idCardNumber && `•••••${v.idCardNumber.slice(-4)}`}
            mono
          />
        </dl>
      </section>

      <section className="overflow-hidden rounded-xl border">
        <h4 className="flex bg-muted px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {t("review.education")}
          <button
            type="button"
            onClick={() => onEdit(1)}
            className="ml-auto text-xs font-bold normal-case text-primary"
          >
            {t("review.edit")}
          </button>
        </h4>
        <dl className="m-0 grid grid-cols-[1fr_1.3fr]">
          <Row label={t("fields.programOption")} value={v.programOption === "full_arranged" ? "Premium Full Arranged" : "Self Arranged"} />
          <Row label="Save Exchange" value={v.saveExchange ? `${t("program.yes")} · ${t("program.euro", { amount: 249 })}` : t("program.no")} />
          <Row label={t("program.adjustment")} value={t("program.euro", { amount: Number(v.feeAdjustmentEur || 0) })} />
          <Row label={t("fields.season")} value={v.season} />
        </dl>
      </section>

      <PriceSummary />
      {i18n.language === "en" && <p className="text-sm">{t("review.documentLanguage")}</p>}
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2 text-[13px] font-bold">
          {t("consent.legend")} <span className="text-primary">*</span>
        </legend>
        <Consent name="acceptsTerms">{t("consent.terms")}</Consent>
        <Consent name="declaresTruth">{t("consent.truth")}</Consent>
        <Consent name="acceptsGdpr">{t("consent.gdpr")}</Consent>
      </fieldset>

      <aside className="rounded-xl bg-slate-50 p-5">
        <h3 className="mb-3 font-display text-[13px] uppercase tracking-wider text-navy-700">
          {t("whatHappens.title")}
        </h3>
        <ol className="grid list-none gap-2 p-0 [counter-reset:n]">
          {(["reserve", "email", "photo", "agent", "passport"] as const).map((k) => (
            <li
              key={k}
              className="relative pl-8 text-[13.5px] [counter-increment:n]
              before:absolute before:left-0 before:top-0.5 before:grid before:h-[21px] before:w-[21px]
              before:place-items-center before:rounded-full before:bg-primary before:font-mono
              before:text-[11px] before:font-bold before:text-white before:content-[counter(n)]"
            >
              {t(`whatHappens.${k}`, {
                email: v.email,

                season: v.season,
                passportValidUntil: `30.04.${Number(v.season) + 1}`,
              })}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
