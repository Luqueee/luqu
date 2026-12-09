'use client';

import { useState } from 'react';

export function Greeting() {
  const [name, setName] = useState('');
  const [greeting, setGreeting] = useState('Hello, stranger!');

  return (
    <section aria-label="Greeting">
      <label htmlFor="name">Your name</label>
      <input id="name" value={name} onChange={(event) => setName(event.target.value)} />
      <button type="button" onClick={() => setGreeting(`Hello, ${name.trim() || 'stranger'}!`)}>
        Greet
      </button>
      <p aria-live="polite" data-testid="greeting">
        {greeting}
      </p>
    </section>
  );
}
