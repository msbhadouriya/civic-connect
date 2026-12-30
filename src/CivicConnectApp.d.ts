type LedgerDraft = {
  title: string;
  category: string;
  description: string;
  severity: string;
  location: string;
  lat: string;
  lng: string;
  notes: string;
  file: File;
  reference: string;
};

type RequestOptions = { signal: AbortSignal };
type LedgerAdvice = {
  existingComplaintId?: string;
  existingComplaintUrl?: string;
  photoHash?: string;
  unavailable?: boolean;
  message?: string;
  retryAfterSeconds?: number;
  issueDetected?: boolean | null;
  titleSuggestion?: string | null;
  descriptionSuggestion?: string | null;
  categorySuggestion?: { name: string } | null;
  severitySuggestion?: string;
  issueSummary?: string;
  observations?: string[];
};

export default function CivicConnectApp(props: {
  categories?: { id: string; name: string }[];
  lookupLocation?: () => Promise<{ lat: number; lng: number }>;
  analyzeImage?: (file: File, options: RequestOptions) => Promise<LedgerAdvice>;
  requireAiConsent?: boolean;
  submitReport?: (report: LedgerDraft, options: RequestOptions) => Promise<{
    reference: string;
    createdAt: string;
    trackingUrl: string;
  }>;
}): import("react").ReactElement;
