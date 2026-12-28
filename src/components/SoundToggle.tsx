import { useEffect, useState } from "react";
import { isSoundOn, press, select, setSound, spinModel, startSound, storedPreference, subscribeSound } from "@/utils/sfx";
import { WORK_EVENT } from "@/journey/workScroll";
import { EXP_EVENT, ROTATE_MODEL_EVENT } from "@/journey/expScroll";

export default function SoundToggle() {
  const [on, setOn] = useState(() => isSoundOn() || storedPreference());

  useEffect(() => {
    const unsub = subscribeSound(() => setOn(isSoundOn()));
    const events = new AbortController();
    const { signal } = events;
    const isToggle = (e: Event) => e.target instanceof Element && !!e.target.closest(".sound-toggle");
    if (storedPreference() && !isSoundOn()) {
      const unlock = (e: Event) => {
        if (e.type === "pointerdown" && (e as PointerEvent).pointerType !== "mouse") return;
        if (!isToggle(e) && storedPreference()) startSound();
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("pointerup", unlock);
        window.removeEventListener("keydown", unlock);
      };
      window.addEventListener("pointerdown", unlock, { signal });
      window.addEventListener("pointerup", unlock, { signal });
      window.addEventListener("keydown", unlock, { signal });
    }
    function cue(kind: "work" | "role" | "model") {
      return (e: Event) => select(kind, (e as CustomEvent<number>).detail);
    }
    window.addEventListener(WORK_EVENT, cue("work"), { signal });
    window.addEventListener(EXP_EVENT, cue("role"), { signal });
    window.addEventListener(ROTATE_MODEL_EVENT, cue("model"), { signal });
    window.addEventListener("career-drag", e => {
      spinModel((e as CustomEvent<{ radians: number }>).detail.radians);
    }, { signal });
    window.addEventListener("click", e => {
      if (!isToggle(e) && e.target instanceof Element && e.target.closest("a, button, [role='button']")) press();
    }, { signal });
    return () => { unsub(); events.abort(); };
  }, []);

  return (
    <button
      type="button"
      className={`sound-toggle${on ? " is-on" : ""}`}
      aria-pressed={on}
      aria-label={on ? "Mute sound" : "Unmute sound"}
      title={on ? "Sound on - click to mute" : "Sound off - click to enable interactive sound"}
      onClick={() => setSound(!on)}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        {on ? (
          <>
            <path d="M15.5 9a4 4 0 0 1 0 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </>
        ) : (
          <path d="m16 9.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}
