/** A short, single-line piece of project text for `Untrusted`. */
export function excerpt(text: string, max = 160): string {
  return text.replaceAll(/\s+/g, ' ').trim().slice(0, max);
}

/** Whether an environment variable name looks like a listening port (`PORT`, `BASE_PORT`, `HTTP_PORT_2`). */
export function portLike(name: string): boolean {
  return /(?:^|_)PORT(?:_|$)/i.test(name);
}

const infrastructure: readonly (readonly [RegExp, string])[] = [
  [/postgres|pgsql|(?:^|[^a-z])pg(?:[^a-z]|$)|pgx|psycopg/i, 'postgres'],
  [/mongo/i, 'mongo'],
  [/redis/i, 'redis'],
  [/mysql|mariadb/i, 'mysql'],
  [/rabbit|amqp|lapin|pika/i, 'rabbitmq'],
  [/kafka|sarama/i, 'kafka'],
  [/elastic|opensearch/i, 'elasticsearch'],
  [/minio|(?:^|[^a-z])s3(?:[^a-z]|$)/i, 'object-storage'],
  [/nats/i, 'nats'],
  [/memcache/i, 'memcached'],
];

/** The infrastructure that image names, dependency names or variable names point to, sorted. */
export function needsOf(names: Iterable<string>): string[] {
  const found = new Set<string>();
  for (const name of names)
    for (const [pattern, need] of infrastructure) if (pattern.test(name)) found.add(need);
  return [...found].toSorted();
}
