"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TourControls } from "@/components/onboarding/TourControls";
import { BG2, BORDER, DIM, MONO, TEXT } from "@/lib/constants";
import { announce } from "@/lib/a11y/announce";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";

const SEEN_KEY = "synapse:guided-tour-seen";

const STEPS = [
  {
    title: "Check the origin badge",
    body: "The badge in the header compares this page's real origin against the published allowlist. GENUINE means an exact match; anything else — LOCAL DEV, UNVERIFIED or EMBEDDED — is not the real dashboard.",
  },
  {
    title: "Trust your wallet's domain check",
    body: "The badge is a hint, not a guarantee. Your wallet extension's own domain confirmation is the check that actually binds a signature to a site. If it names a different domain, reject the request.",
  },
  {
    title: "Know how clones get you",
    body: "Look-alike sites arrive through search ads, DMs and urgent \"verify your wallet\" links. Open the dashboard from your own bookmark and never sign something you didn't start.",
  },
];

function readSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

const subscribe = () => () => {};

export function GuidedTour({ reopenSignal = 0 }: { reopenSignal?: number }) {
  const seen = useSyncExternalStore(subscribe, readSeen, () => true);
  const reducedMotion = useReducedMotion();
  const [dismissed, setDismissed] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [step, setStep] = useState(0);
  const [lastSignal, setLastSignal] = useState(reopenSignal);

  // Ref to the dialog so we can return focus on close, and move focus to the
  // heading on each step change.
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Adjust state when the reopen signal changes (no effect, first render no-op).
  if (reopenSignal !== lastSignal) {
    setLastSignal(reopenSignal);
    setReopened(true);
    setDismissed(false);
    setStep(0);
  }

  const isVisible = !dismissed && (reopened || !seen);

  // Announce the current step to screen readers whenever step or visibility changes.
  useEffect(() => {
    if (!isVisible) return;
    const current = STEPS[step];
    if (!current) return;
    announce(`Step ${step + 1} of ${STEPS.length}: ${current.title}`, "assertive");
    // Move focus to the heading so keyboard users are oriented after each step.
    headingRef.current?.focus();
  }, [step, isVisible]);

  // Escape key dismisses the tour from anywhere within it.
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible]);

  if (!isVisible) return null;

  const close = () => {
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // storage blocked: tour will show again next visit
    }
    setDismissed(true);
    setReopened(false);
    setStep(0);
  };

  const current = STEPS[step]!;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-tour-title"
      aria-describedby="guided-tour-body"
      ref={dialogRef}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.6)",
        transition: reducedMotion ? "none" : "background 200ms ease",
      }}
    >
      {/* Visually hidden live region — assertive announcements from announce()
          are picked up by screen readers even when focus has moved. */}
      <div
        role="status"
        aria-live="assertive"
        aria-atomic="true"
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          overflow: "hidden",
          clip: "rect(0 0 0 0)",
          whiteSpace: "nowrap",
        }}
      />

      <div
        style={{
          background: BG2,
          border: `1px solid ${BORDER}`,
          padding: 24,
          width: "min(440px, calc(100vw - 32px))",
          display: "flex",
          flexDirection: "column",
          gap: 16,
          fontFamily: MONO,
          transition: reducedMotion ? "none" : "transform 200ms ease, opacity 200ms ease",
        }}
      >
        <div style={{ color: DIM, fontSize: 11 }}>
          Step {step + 1} of {STEPS.length}
        </div>

        <h2
          id="guided-tour-title"
          ref={headingRef}
          tabIndex={-1}
          style={{
            color: TEXT,
            fontSize: 14,
            margin: 0,
            outline: "none",
          }}
        >
          {current.title}
        </h2>

        <p
          id="guided-tour-body"
          style={{ color: TEXT, fontSize: 12, lineHeight: 1.6, margin: 0 }}
        >
          {current.body}
        </p>

        <TourControls
          step={step}
          totalSteps={STEPS.length}
          onSkip={close}
          onBack={() => setStep((s) => Math.max(0, s - 1))}
          onNext={() => (step === STEPS.length - 1 ? close() : setStep((s) => s + 1))}
        />
      </div>
    </div>
  );
}
