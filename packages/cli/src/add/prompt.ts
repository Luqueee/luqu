import { createInterface } from 'node:readline/promises';

/** Asks on the terminal; refuses when there is none, so a script never hangs on a question. */
export async function terminal(question: string): Promise<string> {
  if (!process.stdin.isTTY)
    throw new Error('luqu add has a question to ask: run it in a terminal or pass --yes');
  const lines = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return await lines.question(question);
  } finally {
    lines.close();
  }
}

/** A yes/no question; an empty answer is the default. */
export async function confirm(
  ask: (question: string) => Promise<string>,
  question: string,
  fallback: boolean,
): Promise<boolean> {
  const answer = (await ask(`${question} ${fallback ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase();
  return answer === '' ? fallback : answer.startsWith('y');
}
