import { useId, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  LifeBuoy,
  Mail,
  MessageSquarePlus,
  PhoneCall,
  RotateCcw,
  UserCog,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { DisplayHeading } from '../ui/Typography';

export interface ContactCategoryOption {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

/**
 * Single configurable source for verified project contact details.
 * Leave fields as `null` until real, owner-verified details are supplied —
 * never populate with fabricated addresses, phone numbers, or SLAs.
 */
export const CONTACT_CONFIG: {
  email: string | null;
  phone: string | null;
  address: string | null;
  officeHours: string | null;
} = {
  email: 'lifelinegridsupport@gmail.com',
  phone: null,
  address: null,
  officeHours: null,
};

export const CONTACT_CATEGORIES: ReadonlyArray<ContactCategoryOption> = [
  {
    id: 'general',
    label: 'General Enquiries',
    description: 'Questions about the Lifeline Grid prototype and mission workflow.',
    icon: HelpCircle,
  },
  {
    id: 'technical',
    label: 'Technical Support',
    description: 'API integration, real-time sync, or synthetic dataset questions.',
    icon: LifeBuoy,
  },
  {
    id: 'account',
    label: 'Platform & Account Assistance',
    description: 'Workspace access, role permissions, or demo session help.',
    icon: UserCog,
  },
  {
    id: 'partnership',
    label: 'Partnership & Institutional Enquiries',
    description: 'Supervised pilot evaluation with hospitals, fleets, or authorities.',
    icon: Building2,
  },
  {
    id: 'feedback',
    label: 'Feedback & Suggestions',
    description: 'Usability notes, accessibility findings, or feature ideas.',
    icon: MessageSquarePlus,
  },
];

interface ContactFormValues {
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
}

interface ContactFormErrors {
  name?: string;
  email?: string;
  category?: string;
  subject?: string;
  message?: string;
}

const INITIAL_VALUES: ContactFormValues = {
  name: '',
  email: '',
  category: 'general',
  subject: '',
  message: '',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateContactForm(values: ContactFormValues): ContactFormErrors {
  const errors: ContactFormErrors = {};

  if (!values.name.trim() || values.name.trim().length < 2) {
    errors.name = 'Please enter your full name (at least 2 characters).';
  }
  if (!values.email.trim()) {
    errors.email = 'Please enter your email address.';
  } else if (!EMAIL_RE.test(values.email.trim())) {
    errors.email = 'Please enter a valid email address (for example, name@domain.org).';
  }
  if (!values.category || !CONTACT_CATEGORIES.some((c) => c.id === values.category)) {
    errors.category = 'Please choose an enquiry category.';
  }
  if (!values.subject.trim() || values.subject.trim().length < 4) {
    errors.subject = 'Please add a short subject (at least 4 characters).';
  }
  if (!values.message.trim() || values.message.trim().length < 15) {
    errors.message = 'Please include a brief message (at least 15 characters).';
  }

  return errors;
}

export function ContactSection() {
  const formId = useId();
  const [values, setValues] = useState<ContactFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<ContactFormErrors>({});
  const [submittedDraft, setSubmittedDraft] = useState<ContactFormValues | null>(null);
  const [copied, setCopied] = useState(false);

  const nameId = `${formId}-name`;
  const emailId = `${formId}-email`;
  const categoryId = `${formId}-category`;
  const subjectId = `${formId}-subject`;
  const messageId = `${formId}-message`;

  function updateField<K extends keyof ContactFormValues>(key: K, value: ContactFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (submittedDraft) setSubmittedDraft(null);
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const nextErrors = validateContactForm(values);
    setErrors(nextErrors);

    const firstInvalidKey = Object.keys(nextErrors)[0] as keyof ContactFormValues | undefined;
    if (firstInvalidKey) {
      const idMap: Record<keyof ContactFormValues, string> = {
        name: nameId,
        email: emailId,
        category: categoryId,
        subject: subjectId,
        message: messageId,
      };
      document.getElementById(idMap[firstInvalidKey])?.focus();
      return;
    }

    setSubmittedDraft({
      name: values.name.trim(),
      email: values.email.trim(),
      category: values.category,
      subject: values.subject.trim(),
      message: values.message.trim(),
    });
    setCopied(false);
  }

  function handleReset() {
    setValues(INITIAL_VALUES);
    setErrors({});
    setSubmittedDraft(null);
    setCopied(false);
  }

  async function handleCopyDraft() {
    if (!submittedDraft) return;
    const categoryLabel =
      CONTACT_CATEGORIES.find((c) => c.id === submittedDraft.category)?.label ??
      submittedDraft.category;
    const text = [
      `Lifeline Grid Enquiry Draft`,
      `Name: ${submittedDraft.name}`,
      `Email: ${submittedDraft.email}`,
      `Category: ${categoryLabel}`,
      `Subject: ${submittedDraft.subject}`,
      ``,
      submittedDraft.message,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const activeCategory = CONTACT_CATEGORIES.find((c) => c.id === values.category);

  return (
    <section
      id="contact"
      aria-labelledby="contact-heading"
      className="lg-flow-seam lg-flow-band-footer-lead relative w-full overflow-x-clip py-16 pb-24 sm:py-20 lg:pb-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_18%_25%,rgba(39,232,242,0.08)_0%,transparent_46%),radial-gradient(ellipse_at_84%_70%,rgba(124,92,252,0.09)_0%,transparent_48%)]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* A. Section Introduction */}
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#27e8f2]/35 bg-[#09273e]/80 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#7ef2ff] uppercase">
            <Mail className="h-3.5 w-3.5 text-[#27e8f2]" aria-hidden="true" />
            Contact &amp; Enquiries
          </p>
          <DisplayHeading
            id="contact-heading"
            className="mt-3 text-2xl font-extrabold tracking-tight text-[#eef7fc] sm:text-4xl"
          >
            Connect With Lifeline Grid
          </DisplayHeading>
          <p className="mt-2.5 text-sm leading-relaxed text-[#a9c2d0] sm:text-[15px]">
            Reach out for supervised pilot evaluations, technical integration questions, workspace
            access support, or structured feedback on our emergency healthcare coordination prototype.
          </p>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* B & C. Left Column — Categories & Verified Contact Information */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            <div className="lg-pub-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#eef7fc]">
                  How can we help?
                </h3>
                <span className="font-mono text-[10px] font-semibold tracking-[0.08em] text-[#7ca0b5] uppercase">
                  Select a category
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Enquiry categories"
                className="mt-3.5 grid gap-2"
              >
                {CONTACT_CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const selected = values.category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => updateField('category', cat.id)}
                      className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2] ${
                        selected
                          ? 'border-[#27e8f2]/70 bg-[#0b2f48]/95 text-[#eef7fc]'
                          : 'border-[#17445b]/80 bg-[#061c2c]/70 text-[#b7cfdc] hover:border-[#27e8f2]/40 hover:bg-[#09273d]/80'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          selected
                            ? 'border-[#27e8f2]/50 bg-[#00d5e8]/15 text-[#7ef2ff]'
                            : 'border-[#1d4e68] bg-[#071f32] text-[#8db2c6]'
                        }`}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-bold tracking-tight text-[#eef7fc]">
                          {cat.label}
                        </span>
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-[#96b4c5]">
                          {cat.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* C. Verified Contact Details (Zero Fabricated Claims) */}
            <div className="lg-pub-card p-5 sm:p-6">
              <h3 className="font-display text-sm font-bold text-[#eef7fc]">
                Project Contact Information
              </h3>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5 rounded-lg border border-[#17445b]/75 bg-[#061c2c]/80 px-3 py-2.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="font-mono text-[10px] font-bold tracking-[0.08em] text-[#7ca0b5] uppercase">
                      Email
                    </dt>
                    <dd className="mt-0.5 text-[#c6dce8]">
                      {CONTACT_CONFIG.email ? (
                        <a
                          href={`mailto:${CONTACT_CONFIG.email}`}
                          className="font-mono text-xs text-[#7ef2ff] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                        >
                          {CONTACT_CONFIG.email}
                        </a>
                      ) : (
                        <span>Not yet configured in this prototype.</span>
                      )}
                    </dd>
                  </div>
                </div>

                {CONTACT_CONFIG.phone ? (
                  <div className="flex items-start gap-2.5 rounded-lg border border-[#17445b]/75 bg-[#061c2c]/80 px-3 py-2.5">
                    <PhoneCall className="mt-0.5 h-4 w-4 shrink-0 text-[#27e8f2]" aria-hidden="true" />
                    <div>
                      <dt className="font-mono text-[10px] font-bold tracking-[0.08em] text-[#7ca0b5] uppercase">
                        Phone
                      </dt>
                      <dd className="mt-0.5 text-[#c6dce8]">{CONTACT_CONFIG.phone}</dd>
                    </div>
                  </div>
                ) : null}
              </dl>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#17445b]/70 pt-3.5 text-xs">
                <span className="text-[#8fb0c4]">Looking for quick platform answers?</span>
                <Link
                  to="/trust"
                  className="inline-flex items-center gap-1 font-semibold text-[#7ef2ff] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                >
                  <span>Project FAQ &amp; Trust Portal</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          {/* D. Right Column — Validated Contact Form (Safe Prototype State) */}
          <div className="lg-pub-card lg-form-surface p-6 sm:p-8 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#17445b]/80 pb-4">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#eef7fc]">
                  Send an Enquiry
                </h3>
                <p className="mt-0.5 text-xs text-[#96b4c5]">
                  Fields marked with <span className="text-[#ff9aa6]">*</span> are required.
                  {activeCategory ? (
                    <>
                      {' '}
                      Selected:{' '}
                      <span className="font-semibold text-[#7ef2ff]">{activeCategory.label}</span>.
                    </>
                  ) : null}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ffb547]/40 bg-[#ffb547]/12 px-2.5 py-1 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#fde68a] uppercase">
                <AlertCircle className="h-3 w-3" aria-hidden="true" />
                Prototype Form
              </span>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={nameId} className="block font-semibold text-[#d3e6f0]">
                    Full name <span className="text-[#ff9aa6]" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={nameId}
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={values.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? `${nameId}-err` : undefined}
                    placeholder="Enter your full name"
                    className={`mt-1.5 w-full rounded-xl border bg-[#061c2c] px-3.5 py-2.5 text-sm text-[#eef7fc] placeholder-[#5f8297] transition focus:outline-none focus:ring-2 focus:ring-[#27e8f2] ${
                      errors.name ? 'border-[#ff6b7a]' : 'border-[#17445b] hover:border-[#246180]'
                    }`}
                  />
                  {errors.name ? (
                    <p id={`${nameId}-err`} role="alert" className="mt-1.5 text-[11px] text-[#ff9aa6]">
                      {errors.name}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={emailId} className="block font-semibold text-[#d3e6f0]">
                    Email address <span className="text-[#ff9aa6]" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={values.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? `${emailId}-err` : undefined}
                    placeholder="you@organisation.org"
                    className={`mt-1.5 w-full rounded-xl border bg-[#061c2c] px-3.5 py-2.5 text-sm text-[#eef7fc] placeholder-[#5f8297] transition focus:outline-none focus:ring-2 focus:ring-[#27e8f2] ${
                      errors.email ? 'border-[#ff6b7a]' : 'border-[#17445b] hover:border-[#246180]'
                    }`}
                  />
                  {errors.email ? (
                    <p id={`${emailId}-err`} role="alert" className="mt-1.5 text-[11px] text-[#ff9aa6]">
                      {errors.email}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={categoryId} className="block font-semibold text-[#d3e6f0]">
                    Enquiry category <span className="text-[#ff9aa6]" aria-hidden="true">*</span>
                  </label>
                  <select
                    id={categoryId}
                    name="category"
                    required
                    value={values.category}
                    onChange={(e) => updateField('category', e.target.value)}
                    aria-invalid={Boolean(errors.category)}
                    aria-describedby={errors.category ? `${categoryId}-err` : undefined}
                    className={`mt-1.5 w-full rounded-xl border bg-[#061c2c] px-3.5 py-2.5 text-sm text-[#eef7fc] transition focus:outline-none focus:ring-2 focus:ring-[#27e8f2] ${
                      errors.category
                        ? 'border-[#ff6b7a]'
                        : 'border-[#17445b] hover:border-[#246180]'
                    }`}
                  >
                    {CONTACT_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                  {errors.category ? (
                    <p
                      id={`${categoryId}-err`}
                      role="alert"
                      className="mt-1.5 text-[11px] text-[#ff9aa6]"
                    >
                      {errors.category}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={subjectId} className="block font-semibold text-[#d3e6f0]">
                    Subject <span className="text-[#ff9aa6]" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={subjectId}
                    name="subject"
                    type="text"
                    required
                    value={values.subject}
                    onChange={(e) => updateField('subject', e.target.value)}
                    aria-invalid={Boolean(errors.subject)}
                    aria-describedby={errors.subject ? `${subjectId}-err` : undefined}
                    placeholder="Brief summary of your enquiry"
                    className={`mt-1.5 w-full rounded-xl border bg-[#061c2c] px-3.5 py-2.5 text-sm text-[#eef7fc] placeholder-[#5f8297] transition focus:outline-none focus:ring-2 focus:ring-[#27e8f2] ${
                      errors.subject
                        ? 'border-[#ff6b7a]'
                        : 'border-[#17445b] hover:border-[#246180]'
                    }`}
                  />
                  {errors.subject ? (
                    <p
                      id={`${subjectId}-err`}
                      role="alert"
                      className="mt-1.5 text-[11px] text-[#ff9aa6]"
                    >
                      {errors.subject}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={messageId} className="block font-semibold text-[#d3e6f0]">
                    Message <span className="text-[#ff9aa6]" aria-hidden="true">*</span>
                  </label>
                  <span className="font-mono text-[10px] text-[#7ca0b5]">
                    {values.message.trim().length} / 2000
                  </span>
                </div>
                <textarea
                  id={messageId}
                  name="message"
                  rows={5}
                  maxLength={2000}
                  required
                  value={values.message}
                  onChange={(e) => updateField('message', e.target.value)}
                  aria-invalid={Boolean(errors.message)}
                  aria-describedby={errors.message ? `${messageId}-err` : `${messageId}-hint`}
                  placeholder="Share context about your enquiry, feedback, or pilot evaluation goals…"
                  className={`mt-1.5 w-full resize-y rounded-xl border bg-[#061c2c] px-3.5 py-2.5 text-sm leading-relaxed text-[#eef7fc] placeholder-[#5f8297] transition focus:outline-none focus:ring-2 focus:ring-[#27e8f2] ${
                    errors.message
                      ? 'border-[#ff6b7a]'
                      : 'border-[#17445b] hover:border-[#246180]'
                  }`}
                />
                {errors.message ? (
                  <p
                    id={`${messageId}-err`}
                    role="alert"
                    className="mt-1.5 text-[11px] text-[#ff9aa6]"
                  >
                    {errors.message}
                  </p>
                ) : (
                  <p id={`${messageId}-hint`} className="mt-1.5 text-[11px] text-[#7ca0b5]">
                    Minimum 15 characters. Please do not include real patient identifiers or
                    confidential medical records.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="lg-pub-cta-violet inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4b5fd]"
                >
                  <span>Validate Enquiry</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#1d4e68] bg-[#061c2c] px-4 py-2.5 text-xs font-semibold text-[#b7cfdc] transition hover:border-[#27e8f2]/50 hover:text-[#eef7fc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>

              <p className="text-[11px] leading-relaxed text-[#7ca0b5]">
                Prototype delivery notice: external email/SMTP transmission is not connected in
                this demo environment. Submitting validates your enquiry locally without sending it
                to a server.
              </p>
            </form>

            {submittedDraft ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-5 rounded-xl border border-[#27e8f2]/45 bg-[#082438]/95 p-4 text-xs text-[#d6edf7]"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#34d399]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#eef7fc]">
                      Enquiry validated locally — not transmitted (prototype mode)
                    </p>
                    <p className="mt-1 leading-relaxed text-[#b2cedc]">
                      Your enquiry for{' '}
                      <strong className="font-semibold text-[#7ef2ff]">
                        {CONTACT_CATEGORIES.find((c) => c.id === submittedDraft.category)?.label}
                      </strong>{' '}
                      (<span className="text-[#eef7fc]">{submittedDraft.subject}</span>) passed
                      validation. Because no email/SMTP backend endpoint is configured in this
                      prototype, no message was delivered.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyDraft}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#27e8f2]/45 bg-[#0a2f49] px-3 py-1.5 text-[11px] font-semibold text-[#7ef2ff] transition hover:bg-[#0e3c5c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                            <span>Draft copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy enquiry draft</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
