import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { casePath } from "./live";

type Evidence = { id: string; evidence_type: string };

export default function EvidencePhoto({ complaintId, mediaId, alt, admin = false }: {
  complaintId: string; mediaId?: string; alt: string; admin?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [attempt, retry] = useState(0);
  const [preview, setPreview] = useState<string>("loading");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    setPreview("loading");
    async function load() {
      try {
        const path = (admin ? "/admin" : "") + casePath(complaintId) + "/evidence";
        let id = mediaId;
        if (!id) {
          const files = await api<Evidence[]>(path, { signal });
          if (signal.aborted) return;
          id = (files.find(file => file.evidence_type === "initial_report") ?? files[0])?.id;
        }
        if (!id) return setPreview("empty");
        const blob = await api<Blob>(path + "/" + encodeURIComponent(id) + "/download", { signal, download: true });
        if (signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview(url);
      } catch {
        if (!signal.aborted) setPreview("error");
      }
    }
    const observer = new IntersectionObserver(entries => {
      if (!signal.aborted && entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    }, { rootMargin: "200px" });
    observer.observe(container.current!);
    return () => {
      observer.disconnect();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [complaintId, mediaId, attempt, admin]);

  return <div ref={container} className={mediaId ? "cp-evidence-preview" : "explore-photo"}>
    {preview === "loading" ? <span>Loading photo…</span> :
      preview === "empty" ? <span>No photo attached</span> :
      preview === "error" ? <button type="button" className="cp-secondary" onClick={() => retry(n => n + 1)}>Retry photo</button> :
      <img src={preview} alt={alt} onError={() => setPreview("error")} />}
  </div>;
}
