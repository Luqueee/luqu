import { randomUUID } from 'node:crypto';
import { Greeting } from './greeting';

export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <main>
      <h1>Server-rendered Next.js</h1>
      <p data-testid="render-id">{randomUUID()}</p>
      <Greeting />
    </main>
  );
}
