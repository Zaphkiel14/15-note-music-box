// PreToolUse hook for the Agent tool. While coder, designer or tester sessions
// are open in this project, the orchestrator must message them, not spawn agents.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROLES = 'coder|designer|tester';

function decide(permissionDecision, permissionDecisionReason) {
  console.log(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
  }));
}

function commandLine(pid) {
  if (!Number.isInteger(pid)) return '';
  try {
    return process.platform === 'win32'
      ? execFileSync('powershell.exe', ['-NoProfile', '-Command',
          `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], { encoding: 'utf8', timeout: 8000 })
      : execFileSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8', timeout: 8000 });
  } catch {
    return '';
  }
}

// A session's role: its name ("coder", "coder-2") or its --agent launch flag.
function roleOf(session) {
  const byName = new RegExp(`^(${ROLES})(?:[-_ ]?\\d+)?$`, 'i').exec(session.name ?? '');
  const match = byName ?? new RegExp(`--agent[= ]"?(${ROLES})\\b`, 'i').exec(commandLine(session.pid));
  return match?.[1].toLowerCase();
}

const input = JSON.parse(readFileSync(0, 'utf8'));
if (input.agent_type === 'orchestrator') {
  try {
    const root = (process.env.CLAUDE_PROJECT_DIR || input.cwd);
    const inProject = (dir) => {
      const rel = path.relative(path.resolve(root), path.resolve(dir ?? ''));
      return !rel.startsWith('..') && !path.isAbsolute(rel);
    };
    const active = JSON.parse(execSync('claude agents --json', { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] }))
      .filter((s) => s.sessionId !== input.session_id && inProject(s.cwd))
      .map((s) => ({ role: roleOf(s), name: s.name }))
      .filter((s) => s.role);
    if (active.length) {
      const list = active.map((s) => `${s.role} (session "${s.name ?? 'unnamed'}")`).join(', ');
      decide('deny', `Active teammate sessions: ${list}. Do not spawn agents. Find them with ListAgents and assign the work with SendMessage. If the role you need is not active, ask the user to open it with: claude --agent <role> --name <role>`);
    }
  } catch (error) {
    decide('ask', `Could not check for active teammate sessions (${error.message}). Spawn an agent anyway?`);
  }
}
