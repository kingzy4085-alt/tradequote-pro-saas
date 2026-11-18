// PreToolUse hook for Bash, PowerShell, Edit and Write (wired in .claude/settings.json).
//   - git commit / vercel --prod: blocked unless `npm run verify:gate` passed on this exact tree
//   - Edit/Write: blocked on .env files (except .env.example) and on migrations already in HEAD
// Reads the hook payload on stdin and answers with a permissionDecision. Fails open on its own
// bugs (prints a warning) so a broken guard never wedges a session; the decisions are unit tested.
import { editDecision, fileInHead, readStamp, changedPaths, shellDecision, worktreeFingerprint } from './guard-lib.mjs';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);

function respond(reason) {
  if (!reason) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }),
  );
}

try {
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  const input = payload.tool_input ?? {};
  const tool = payload.tool_name ?? '';

  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = String(input.command ?? '');
    // Only touch git when the command could need it; most shell calls exit here.
    if (/\bgit\b[\s\S]*\bcommit\b|\bvercel\b/.test(command)) {
      respond(shellDecision(command, { fingerprint: worktreeFingerprint(root), stamp: readStamp(root), paths: changedPaths(root) }));
    }
  } else if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    respond(editDecision(input.file_path ?? input.notebook_path, root, { inHead: (rel) => fileInHead(root, rel) }));
  }
} catch (error) {
  process.stderr.write(`agent guard skipped: ${error instanceof Error ? error.message : String(error)}\n`);
}
