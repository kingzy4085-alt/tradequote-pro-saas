// DEAD DUPLICATE — DO NOT IMPORT. Quarantined 2026-12-20 (lane/allday-ai-maxdepth).
//
// Nothing imported assistantSystemPrompt(): the live prompt is SYSTEM_PROMPT +
// contextPrompt() in lib/assistant.ts. This copy also told the model to "use
// web search to confirm the edition" — no web search is wired in production,
// so reviving it would make the assistant claim checks it never ran.
//
// It is emptied rather than deleted only because the snapshot push used for
// this lane cannot delete files. Delete this file in a normal cleanup PR.
export {};
