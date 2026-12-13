/** A connection failure that never carries the URL or the credentials of the server. */
export const refused = () => new Error('Redis client connection failed');
