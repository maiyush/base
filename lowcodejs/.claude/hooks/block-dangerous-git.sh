#!/bin/bash
# Agent guard (_standards/tooling.md §6): blocks destructive git commands.
# A plain `git push` and `git push --force-with-lease` pass: the house flow
# pushes branches.

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command')

DANGEROUS_PATTERNS=(
  "git reset --hard"
  "git clean -[a-z]*f"
  "git branch -D"
  "git checkout \."
  "git checkout -- \."
  "git restore \."
)

for pattern in "${DANGEROUS_PATTERNS[@]}"; do
  if echo "$COMMAND" | grep -qE "$pattern"; then
    echo "BLOCKED: '$COMMAND' matches dangerous pattern '$pattern'." >&2
    exit 2
  fi
done

# Force push only with lease.
if echo "$COMMAND" | grep -qE "git push.*(--force([^-]|$)|-f( |$))"; then
  if ! echo "$COMMAND" | grep -q -- "--force-with-lease"; then
    echo "BLOCKED: '$COMMAND' force-pushes without --force-with-lease." >&2
    exit 2
  fi
fi

exit 0
