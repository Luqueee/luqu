import { randomUUID } from 'node:crypto';
import { useEffect, useState } from 'react';
import { useLoaderData } from 'react-router';

export function loader() {
  return { renderId: randomUUID() };
}

export default function Home() {
  const { renderId } = useLoaderData<typeof loader>();
  const [name, setName] = useState('');
  const [greeting, setGreeting] = useState('Hello, stranger!');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => setHydrated(true), []);

  return (
    <main>
      <h1>Server-rendered React Router</h1>
      <p data-testid="render-id">{renderId}</p>
      <section aria-label="Greeting">
        <label htmlFor="name">Your name</label>
        <input
          id="name"
          value={name}
          disabled={!hydrated}
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="button"
          disabled={!hydrated}
          onClick={() => setGreeting(`Hello, ${name.trim() || 'stranger'}!`)}
        >
          Greet
        </button>
        <p aria-live="polite" data-testid="greeting">
          {greeting}
        </p>
      </section>
    </main>
  );
}
