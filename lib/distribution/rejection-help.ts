// Turns a provider rejection note into plain steps the artist can act on.
// Matched on the note text Tunearo returns; anything unrecognised falls back to
// the raw note plus a support prompt, so nothing is silently hidden.
export type RejectionGuide = {
  title: string;
  steps: string[];
};

const RULES: { match: RegExp; guide: RejectionGuide }[] = [
  {
    match: /artwork|cover/i,
    guide: {
      title: "Cover art needs fixing",
      steps: [
        "Upload a square image (1:1) of at least 3000 × 3000 px, as JPG or PNG, under 10MB.",
        "No text, website links, social handles or logos on the image.",
        "Save the drop, then press Retry distribution.",
      ],
    },
  },
  {
    match: /version|bracket|title must not/i,
    guide: {
      title: "Title has brackets or version info",
      steps: [
        "Remove brackets ( ) [ ] from the release or track title.",
        "Put remix, live or edit details in the description, or use the Version field on the release.",
        "Save the drop, then press Retry distribution.",
      ],
    },
  },
  {
    match: /copyright|holder|c line|p line|single word/i,
    guide: {
      title: "Rights holder name needs fixing",
      steps: [
        "Enter your full legal name (first and last name) in the Streaming distribution panel.",
        "Use the name as it appears on your ID, or your registered label name.",
        "Press Retry distribution.",
      ],
    },
  },
  {
    match: /metadata/i,
    guide: {
      title: "Track details are incomplete",
      steps: [
        "Open each track and check it has a title, a track number and an artist name.",
        "Make sure the release type matches the track count: Single 1–3, EP 4–6, Album 7+.",
        "Save the drop, then press Retry distribution.",
      ],
    },
  },
  {
    match: /derivative|remix|sample|cover version|original/i,
    guide: {
      title: "Release flagged as not original",
      steps: [
        "Tunearo needs to see that you own the recording and composition.",
        "If this is a remix, cover or uses a sample, it needs written clearance before it can go to stores.",
        "If it's your original work, contact Preem support with proof of ownership.",
      ],
    },
  },
];

export function rejectionGuide(reason: string | null | undefined): RejectionGuide {
  const note = (reason ?? "").trim();
  if (note) {
    for (const rule of RULES) {
      if (rule.match.test(note)) return rule.guide;
    }
  }
  return {
    title: "Streaming provider rejected this release",
    steps: [
      note
        ? `Provider note: "${note}"`
        : "The provider didn't give a reason. Contact Preem support.",
      "Fix what the note describes, then press Retry distribution.",
      "If you're not sure what to change, contact Preem support.",
    ],
  };
}
