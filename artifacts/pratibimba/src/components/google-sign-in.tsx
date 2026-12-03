import { useEffect, useRef, useState } from "react";

type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(element: HTMLElement, options: { theme: string; size: string }): void;
};

export default function GoogleSignIn({ clientId, endpoint }: { clientId: string; endpoint: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const button = container.current;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    let current = true;
    let signingIn = false;

    script.onload = () => {
      const identity = (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google?.accounts.id;
      if (!current || !button) return;
      if (!identity) {
        setMessage("Google sign-in could not load. Reload the page and try again.");
        return;
      }
      identity.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          if (!current || signingIn) return;
          signingIn = true;
          setMessage("");
          try {
            const response = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ credential }),
            });
            const payload = await response.json();
            if (!current) return;
            if (!response.ok || typeof payload.data?.token !== "string") {
              setMessage(payload.message || "Google sign-in failed. Please try again.");
              return;
            }
            localStorage.setItem("token", payload.data.token);
            window.location.href = "/dashboard";
          } catch {
            if (current) setMessage("Unable to complete sign-in. Please try again.");
          } finally {
            signingIn = false;
          }
        },
      });
      identity.renderButton(button, { theme: "outline", size: "large" });
    };
    script.onerror = () => setMessage("Google sign-in could not load. Reload the page and try again.");
    document.head.appendChild(script);
    return () => {
      current = false;
      script.remove();
      button?.replaceChildren();
    };
  }, [clientId, endpoint]);

  return (
    <div className="space-y-3 text-center">
      <p className="text-sm text-on-surface-variant">Use your approved official Google account.</p>
      <div className="flex justify-center" ref={container} />
      {message && <p className="text-sm text-error" role="alert">{message}</p>}
    </div>
  );
}
