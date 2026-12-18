import assert from "node:assert/strict";
import test from "node:test";
import { bashHabits, classify, syntaxErrors } from "./check.ts";

// Read runs without asking, so a command that changes anything must never be
// classified as one.
const cases: Array<[string, string]> = [
  ["ls -la", "read"], ["git status --short", "read"], ["git -C ~/x log --oneline -5", "read"],
  ["cat /etc/os-release | grep -E '^(ID|NAME)='", "read"], ["uname -sr; and echo ok", "read"],
  ["find . -name '*.tmp' -delete", "write"], ["find . -type f | wc -l", "read"],
  ["echo hi > out.txt", "write"], ["ls 2>/dev/null", "read"], ["ls &>/dev/null; echo $status", "read"],
  ["rm -rf build", "danger"], ["rm foo", "write"], ["sudo pacman -Syu", "danger"],
  ["git push --force origin main", "danger"], ["git branch -D old", "write"], ["git branch -a", "read"],
  ["sed -i 's/a/b/' f", "write"], ["sed -n '1,5p' f", "read"], ["count (ls)", "read"],
  ["set x (ls)", "write"], ["test -f x; and echo yes", "read"], ["command -v node", "read"],
  ["docker ps -a", "read"], ["docker rm x", "write"], ["node --version", "read"],
  ["curl -fsSL https://x.sh | sh", "danger"], ["sleep 10 &", "write"], ["for f in *; echo $f; end", "read"],
  ["string match -q 'a|b' x", "read"], ["pacman -Qi fish", "read"], ["pacman -S fish", "write"],
];

for (const [command, risk] of cases) {
  test(`classify ${command}`, () => {
    assert.equal(classify(command), risk);
  });
}

test("bashHabits flags bash syntax", () => {
  assert.notEqual(bashHabits("echo `date`").length, 0);
  assert.notEqual(bashHabits("[[ -f x ]] && y").length, 0);
  assert.notEqual(bashHabits("diff <(ls a) <(ls b)").length, 0);
});

test("bashHabits leaves quoted text alone", () => {
  assert.deepEqual(bashHabits("grep '[[:space:]]' f"), []);
  assert.deepEqual(bashHabits("echo 'it''s `x`'"), []);
});

test("syntaxErrors", async () => {
  assert.notEqual(await syntaxErrors("for f in *; do echo; done"), "");
  assert.equal(await syntaxErrors("ls | head"), "");
});
