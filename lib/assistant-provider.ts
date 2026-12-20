// DEAD DUPLICATE — DO NOT IMPORT. Quarantined 2026-12-20 (lane/allday-ai-maxdepth).
//
// This was an earlier Gemini/Groq tool-loop implementation. Production imports
// lib/assistant-providers.ts (plural) from app/api/assistant/route.ts; nothing
// in production imported this file (only its own test did, which is how the
// duplicate survived). Two provider loops meant fixes landed in one and not
// the other — this copy even wired google_search grounding the live loop
// does not have, so reading it gave a false picture of what ships.
//
// It is emptied rather than deleted only because the snapshot push used for
// this lane cannot delete files. Delete this file in a normal cleanup PR.
export {};
